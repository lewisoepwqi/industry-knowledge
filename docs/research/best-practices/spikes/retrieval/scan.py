"""Synthetic control. Generate an image-only org chart and inspect text-layer capability."""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import check_output
from shutil import which
from PIL import Image, ImageDraw, ImageFont

with TemporaryDirectory() as temp:
    image = Image.new("RGB", (1050, 680), "white")
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype("/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc", 38, index=2)
    for x, y, label in [(525,110,"运营部"), (265,450,"计划科"), (785,450,"采购科")]:
        draw.rectangle((x-110,y-45,x+110,y+45), outline="black",width=4)
        draw.text((x,y), label, anchor="mm", font=font, fill="black")
    draw.line([(525,155),(525,290),(265,290),(265,405)], fill="black",width=4)
    draw.line([(525,290),(785,290),(785,405)],fill="black",width=4)
    pdf = Path(temp) / "synthetic-org.pdf"
    image.save(pdf, resolution=150)
    text = check_output(["pdftotext", str(pdf), "-"]).decode().strip()
    print("synthetic page=1 nodes=3 edges=2 text_chars=",len(text),sep="")
    print("tesseract_cli=", bool(which("tesseract")), sep="")
    print("review_required=", not text, sep="")
    print("accepted_edges_from_text=0")
