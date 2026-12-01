"""Run from repository root. No network or model."""
from pathlib import Path
import subprocess
import json
import re

pdf, = Path("experiments/exp2/run-001/sources").glob("*.pdf")
print(subprocess.run(["pdftotext", "-v"], capture_output=True, text=True).stderr.splitlines()[0])
for mode in ([], ["-layout"], ["-raw"]):
    page = subprocess.check_output(["pdftotext", *mode, "-f", "5", "-l", "5", str(pdf), "-"]).decode()
    for label, first, second in [("存储芯片封测产能提升项目", "88,837.47", "80,000.00"),
                                 ("晶圆级封测产能提升项目", "74,330.26", "69,500.00")]:
        print(mode or ["default"], label, "same_line_ordered", bool(re.search(label+r"\s*"+re.escape(first)+r" *"+re.escape(second),page.replace("\n","|"))))
