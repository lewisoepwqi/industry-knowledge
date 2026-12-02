"""Known-page audit. The table region and columns are supplied by a reviewer."""

import hashlib
import json
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

from PIL import Image

PAGE = 43
SHA256 = "05a5efce897dcf9fe71bc5463cd2bb527370760be09ea662af8574130b125be0"
DPI = 144
XML = {"x": "http://www.w3.org/1999/xhtml"}
COLUMNS = [(145, 462), (475, 745), (757, 840), (856, 928), (941, 1037)]
BODY = (1033, 1449)


def ruling_rows(image, column):
    left, right = column
    pixels = image.load()
    return [
        y for y in range(BODY[0], BODY[1] + 1)
        if sum(
            1 for x in range(left, right)
            if pixels[x, y][1] - pixels[x, y][0] > 40 and pixels[x, y][2] - pixels[x, y][0] > 35
        ) > 0.6 * (right - left)
    ]


def extract_words(xml_text):
    clean = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", xml_text)
    page = ET.fromstring(clean).find(".//x:page", XML)
    words = []
    for line_index, line in enumerate(page.findall(".//x:line", XML)):
        for word in line.findall("x:word", XML):
            box = [2 * float(word.attrib[k]) for k in ("xMin", "yMin", "xMax", "yMax")]
            words.append((box, line_index, "".join(word.itertext())))
    return words


def words_in_box(words, column, top, bottom):
    left, right = column
    return [
        (box, line, word) for box, line, word in words
        if left <= (box[0] + box[2]) / 2 <= right and top < (box[1] + box[3]) / 2 < bottom
    ]


def cell_text(words, column, top, bottom):
    selected = words_in_box(words, column, top, bottom)
    lines = {}
    for box, line, word in selected:
        lines.setdefault(line, []).append((box, word))
    ordered = sorted(lines.values(), key=lambda a: min(box[1] for box, _ in a))
    return " ".join(word for line in ordered for _, word in sorted(line))


def audit(pdf):
    digest = hashlib.sha256(pdf.read_bytes()).hexdigest()
    if digest != SHA256:
        raise ValueError("Original PDF differs from the registered fixture")
    with tempfile.TemporaryDirectory(prefix="ik-k02-merged-") as tmp:
        prefix = str(Path(tmp) / "page")
        pages = ["-f", str(PAGE), "-l", str(PAGE)]
        subprocess.run(["pdftoppm", *pages, "-r", str(DPI), "-singlefile", "-png", str(pdf), prefix], check=True)
        with Image.open(prefix + ".png") as original:
            image = original.convert("RGB")
        xml_text = subprocess.check_output(["pdftotext", *pages, "-bbox-layout", str(pdf), "-"], text=True)
        words = extract_words(xml_text)
    companies, status, capacity, generation, reduction = [ruling_rows(image, column) for column in COLUMNS]
    if capacity != generation or generation != reduction or len(capacity) != 7:
        raise ValueError("Metric columns do not share the expected row borders")
    if not set(capacity).issubset(companies) or not set(status).issubset(companies):
        raise ValueError("Borders fail to align with the organization column")
    headers = [cell_text(words, col, 950, BODY[0]) for col in COLUMNS[2:]]
    if not all(value in label for value, label in zip(["MW", "kWh/year", "equivalent/year"], headers)):
        raise ValueError("Printed units are not recoverable from the headers")
    groups = []
    for top, bottom in zip(capacity, capacity[1:]):
        members = [cell_text(words, COLUMNS[0], lo, hi) for lo, hi in zip(companies, companies[1:])
                   if top <= lo < hi <= bottom]
        if not members or not all(members):
            raise ValueError("Missing names within a metric band")
        project = next((cell_text(words, COLUMNS[1], lo, hi) for lo, hi in zip(status, status[1:])
                        if lo <= top < bottom <= hi), "")
        metrics = [cell_text(words, col, top, bottom) for col in COLUMNS[2:]]
        if any(not re.fullmatch(r"[\d,]+(?:\.\d+)?", value) for value in metrics):
            raise ValueError("A metric cell does not contain one complete number")
        is_total = members == ["Total"]
        groups.append({
            "metricBandPx": [top, bottom], "reportedLabels": members,
            "subjects": [] if is_total else members, "tableTotal": is_total,
            "sharedByMultipleSubjects": len(members) > 1,
            "projectStatus": project,
            "cells": [
                {"header": header, "value": value, "cellBoxPx": [col[0], top, col[1], bottom]}
                for header, value, col in zip(headers, metrics, COLUMNS[2:])
            ],
        })
    shared = [group for group in groups if len(group["subjects"]) > 1]
    assert [len(group["subjects"]) for group in shared] == [3, 2]
    assert groups[-1]["tableTotal"] and not groups[-1]["subjects"]
    assert [cell["value"] for cell in shared[0]["cells"]] == ["12", "1,175.6", "8,229"]
    assert [cell["value"] for cell in shared[1]["cells"]] == ["9.1", "1,231.7", "5,665"]
    return {
        "developmentOnly": True, "pageSelection": "reviewer supplied table region and columns",
        "pdfSha256": digest, "physicalPage": PAGE, "dpi": DPI, "pagePixels": list(image.size),
        "columnRulingRowsPx": [companies, status, capacity, generation, reduction],
        "numericCells": sum(len(group["cells"]) for group in groups),
        "sharedMetricGroups": len(shared), "productionCandidates": 0, "groups": groups,
    }


if __name__ == "__main__":
    print(json.dumps(audit(Path(sys.argv[1])), ensure_ascii=False, indent=2))
