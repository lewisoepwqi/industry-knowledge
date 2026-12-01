"""Execute the verified upstream pure aggregation function on local EXP1 bindings."""
import ast
import hashlib
import json
from pathlib import Path
import sys
import pandas as pd

source = Path(sys.argv[1]).read_bytes()
expected = "5ccfb0fe91171623b7973d498dd4c744037d8eca79c1d0b276eafd04bc09e6ee"
assert hashlib.sha256(source).hexdigest() == expected
tree = ast.parse(source)
tree.body = [fn for fn in tree.body if isinstance(fn, ast.FunctionDef) and fn.name == "_merge_relationships"]
namespace = {"pd": pd}
exec(compile(tree, sys.argv[1], "exec"), namespace)
claims = [json.loads(line) for path in sorted(Path("experiments/exp1/run-001").glob("s04*/candidate-claims.jsonl"))
          for line in path.read_text().splitlines()]
rows = [{"source": c["local_id"], "target": b["evidence_id"], "source_id": b["evidence_id"],
         "description": c["statement"], "weight": 1, "relationship": b["relationship"]}
        for c in claims for b in c.get("evidence_bindings", [])]
assert rows[0]["relationship"] == "supports"
changed = [dict(row) for row in rows]
changed[0]["relationship"] = "contradicts"
def merge(bindings):
    return namespace["_merge_relationships"]([pd.DataFrame(bindings)])

out = merge(rows)
print("SP02 EXP1 candidates, input bindings, GraphRAG output edges:", len(claims), len(rows), len(out))
print("GraphRAG columns:", list(out))
print("relationship-only flip produces identical aggregation:", out.equals(merge(changed)))
print("encoding relation in description preserves lexical difference:",
      not merge([dict(row, description=row["description"] + row["relationship"]) for row in rows]).equals(merge([dict(row, description=row["description"] + row["relationship"]) for row in changed])))

# KAG's actual aggregation body, with two in-memory records and a minimal
# scalar-string schema standing in for its remote SchemaClient.
from types import SimpleNamespace
from typing import List
kag = Path(sys.argv[2]).read_bytes()
assert hashlib.sha256(kag).hexdigest() == "ac8bfc715f82d7b48c0349d66cf8af57fd5097c2cf3b89ce21f84bd32b470642"
kag_tree = ast.parse(kag)
aligner = next(node for node in kag_tree.body if isinstance(node, ast.ClassDef) and node.name == "SPGAligner")
kag_tree.body = [node for node in aligner.body if isinstance(node, ast.FunctionDef) and node.name == "merge"]
class Record:
    spg_type_name = "EvidenceBinding"
    def __init__(self, row):
        self.properties = {"name": row["source"] + "/" + row["target"], "relationship": row["relationship"]}
    def get_property(self, key, default):
        return self.properties.get(key, default)
scalar = SimpleNamespace(object_type_name_en="Text", object_type_name="Text", constraint={})
ctx = SimpleNamespace(spg_types={"EvidenceBinding": SimpleNamespace(properties={"name": scalar, "relationship": scalar})})
ns = {"List": List, "SPGRecord": Record, "BASIC_TYPES": {"Text"}, "ConstraintTypeEnum": SimpleNamespace(MultiValue="MultiValue")}
exec(compile(kag_tree, sys.argv[2], "exec"), ns)
for order in ((rows[0], changed[0]), (changed[0], rows[0])):
    merged = ns["merge"](ctx, [Record(row) for row in order])
    print("KAG same binding name + two conflicting scalar values, resulting count/value:", len(merged), merged[0].properties["relationship"])
