"""Validate independent initial reviews and prepare document-level adjudication inputs."""
import argparse
import collections
import csv
import hashlib
import json
from pathlib import Path

FIELDS = {
    "原子事实": "fact", "原文短引": "quote", "段落或表格坐标": "location",
    "主体原文": "subject", "关系": "relationship", "客体原文或数值": "object",
    "客体类型或单位": "unit", "有效时点": "time", "适用范围": "scope", "备注": "notes",
    "上下文页": "contextPages", "登记谓词": "registeredPredicate",
}
STATUSES = {"事实", "无目标事实", "需视觉复核"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sample", type=Path)
    parser.add_argument("review_a", type=Path)
    parser.add_argument("review_b", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    files = json.loads(args.sample.read_text())
    pages = {(item["file"], str(page["physicalPage"])): (item["sha256"], page["stratum"])
             for item in files for page in item["pages"]}
    records = collections.defaultdict(list)
    reviews = []
    for agent, path in zip("ab", (args.review_a, args.review_b)):
        found = set()
        references = set()
        counts = collections.Counter()
        non_fact_pages = []
        with path.open(encoding="utf-8-sig", newline="") as stream:
            for row in csv.DictReader(stream):
                file, page = row["文件"], row["物理页"].strip()
                key = file, page
                status = row["记录状态"].strip()
                if key not in pages or pages[key] != (row["原件SHA256"], row["预分层"]) or status not in STATUSES:
                    raise ValueError(f"Invalid reviewed page or status: {agent} {key}")
                found.add(key)
                counts[status] += 1
                if status != "事实":
                    non_fact_pages.append({"file": file, "page": int(page), "status": status})
                    continue
                label = row["记录编号"].strip()
                ref = f"{agent}:{page}:{label}"
                if not label or (file, ref) in references:
                    raise ValueError(f"Missing or duplicate fact reference: {file} {ref}")
                references.add((file, ref))
                entry = {name: row[column].strip() for column, name in FIELDS.items()}
                if not all(entry[key] for key in ("fact", "quote", "location", "subject", "relationship", "scope")):
                    raise ValueError(f"Incomplete fact annotation: {file} {ref}")
                records[file].append({"ref": ref, **entry})
        if found != pages.keys():
            raise ValueError(f"Missing reviewed pages: {agent} {pages.keys() - found}")
        reviews.append({"agent": agent, "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                        "pages": len(found), "statuses": counts, "nonFactPages": non_fact_pages})
    args.out.mkdir()
    for file, rows in records.items():
        payload = "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows)
        (args.out / (file + ".jsonl")).write_text(payload)
    print(json.dumps({"pages": len(pages), "reviewers": reviews, "factRows": sum(map(len, records.values()))},
                     ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
