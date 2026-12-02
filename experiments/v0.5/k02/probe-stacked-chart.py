"""Development OCR probe for the RGB segments and data labels of a stacked bar chart."""
import argparse
import csv
import io
import json
import re
import subprocess
import tempfile
from pathlib import Path
from PIL import Image, ImageOps


def runs(mask, minimum):
    start = None
    out = []
    for i, value in enumerate([*mask, False]):
        if value and start is None:
            start = i
        elif not value and start is not None:
            if i - start >= minimum:
                out.append((start, i))
            start = None
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('image', type=Path)
    parser.add_argument('tesseract', type=Path)
    parser.add_argument('tessdata', type=Path)
    args = parser.parse_args()
    img = Image.open(args.image).convert('RGB')
    pix = img.load()
    width, height = img.size

    def blue(r, g, b):
        return b > r + 24 and b > g + 12 and b >= 100

    def green(r, g, b):
        return g > r + 24 and g > b + 18 and r < 140

    def yellow(r, g, b):
        return r > 155 and g > 145 and b < 130 and abs(r - g) < 95

    possibilities = [(y, runs([blue(*pix[x, y]) for x in range(width)], 16)) for y in range(height // 2, height * 9 // 10)]
    baseline_y, bars = max(possibilities, key=lambda item: (len(item[1]), item[0]))
    if len(bars) < 4:
        raise ValueError('Cannot determine a common bar baseline')

    def bands(x0, x1, color):
        span = max(1, x1 - x0)
        return runs([sum(color(*pix[x, y]) for x in range(x0, x1)) >= span * 0.30
                     for y in range(baseline_y)], 5)

    with tempfile.TemporaryDirectory() as temp:
        def read_crop(box, cutoff):
            crop = ImageOps.grayscale(img.crop(box))
            crop = crop.resize((crop.width * 5, crop.height * 5), Image.Resampling.BICUBIC)
            crop = ImageOps.expand(crop.point(lambda value: 0 if value < cutoff else 255), border=10, fill=255)
            name = str(Path(temp) / 'crop.png')
            crop.save(name)
            result = subprocess.run([str(args.tesseract), name, 'stdout', '--tessdata-dir', str(args.tessdata),
                                     '--psm', '7', '-c', 'tessedit_char_whitelist=0123456789,', 'tsv'],
                                    text=True, capture_output=True, check=True)
            tokens = [row for row in csv.DictReader(io.StringIO(result.stdout), delimiter='\t') if row['text'].strip()]
            return {'value': ''.join(row['text'] for row in tokens), 'confidence': min(
                (float(row['conf']) for row in tokens), default=-1)}

        def scan(box, pattern, thresholds=(112, 145)):
            readings = [read_crop(box, cutoff) for cutoff in thresholds]
            normalized = [reading['value'].replace(',', '') for reading in readings]
            agree = normalized[0] == normalized[1] and bool(re.fullmatch(pattern, normalized[0]))
            return {'box': box, 'readings': readings,
                    'value': normalized[0] if agree and min(r['confidence'] for r in readings) >= 65 else None}

        rows = []
        for start, end in bars:
            center = (start + end) // 2
            year = scan((center - 24, baseline_y + 4, center + 24, baseline_y + 28), r'20\d{2}')
            gs = bands(start, end, green)
            ys = bands(start, end, yellow)
            if not gs or not ys:
                continue
            g = gs[-1]
            nearest = min(ys, key=lambda region: abs(region[0] - g[1]))
            if abs(nearest[0] - g[1]) > 4:
                continue
            colors = {}
            for color, (top, bottom) in [('green', g), ('yellow', nearest)]:
                thresholds = (48, 75) if color == 'green' else (135, 165)
                colors[color] = scan((start - 2, top - 1, end + 2, bottom + 3), r'\d{4,5}', thresholds)
            rows.append({'year': year, **colors})
        print(json.dumps({'imagePixels': [width, height], 'baselineY': baseline_y, 'rows': rows}, indent=2))


if __name__ == '__main__':
    main()
