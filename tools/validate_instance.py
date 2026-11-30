#!/usr/bin/env python3
"""validate_instance.py — 用固定校验器校验 spec/v1 schema 实例。

纪律（spec/v1/tests/L0.md §0.1）：
- Python jsonschema 4.10.3，Draft202012Validator + 强制 FormatChecker；
- 跨文件 $ref 按 $id 解析（注册 spec/v1/schemas/ 全部 schema）；
- 不换校验器碰运气；输出逐条 keyword + instancePath。

用法：
  python3 tools/validate_instance.py <schema文件名或$id> <实例.json> [更多实例...]
例：
  python3 tools/validate_instance.py research.schema.json experiments/exp1/research-spec.json
  python3 tools/validate_instance.py scope.schema.json /tmp/scope.json
退出码：0=全部 valid；1=存在 invalid；2=环境/用法错误。
"""
import json
import sys
from pathlib import Path

import jsonschema
from jsonschema import Draft202012Validator, FormatChecker, RefResolver

ROOT = Path(__file__).resolve().parent.parent
SCHEMA_DIR = ROOT / "spec" / "v1" / "schemas"


def build_store():
    store = {}
    for f in sorted(SCHEMA_DIR.glob("*.schema.json")):
        doc = json.loads(f.read_text(encoding="utf-8"))
        store[doc["$id"]] = doc
    return store


def resolve_schema(name_or_id, store):
    if name_or_id.startswith("https://"):
        return store[name_or_id]
    p = SCHEMA_DIR / name_or_id
    if not p.exists():
        raise SystemExit(f"schema 文件不存在: {p}")
    return json.loads(p.read_text(encoding="utf-8"))


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    store = build_store()
    schema_doc = resolve_schema(sys.argv[1], store)
    resolver = RefResolver(base_uri=schema_doc["$id"], referrer=schema_doc, store=store)
    validator = Draft202012Validator(
        schema_doc, resolver=resolver, format_checker=FormatChecker()
    )
    # 元校验：schema 自身必须合法
    Draft202012Validator.check_schema(schema_doc)
    failed = 0
    for inst_path in sys.argv[2:]:
        inst = json.loads(Path(inst_path).read_text(encoding="utf-8"))
        errors = sorted(validator.iter_errors(inst), key=lambda e: list(e.absolute_path))
        if not errors:
            print(f"VALID   {inst_path}")
        else:
            failed += 1
            print(f"INVALID {inst_path} — {len(errors)} error(s)")
            for e in errors:
                path = "/".join(str(x) for x in e.absolute_path) or "(root)"
                print(f"  [{e.validator}] {path}: {e.message[:220]}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
