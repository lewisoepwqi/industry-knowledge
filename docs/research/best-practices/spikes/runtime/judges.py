"""Inspect installed wheels without running a model or importing either framework."""
import ast
import hashlib
import importlib.metadata as md
import json
from types import SimpleNamespace

for package, path in [
    ("ragas", "ragas/metrics/_faithfulness.py"),
    ("deepeval", "deepeval/metrics/faithfulness/faithfulness.py"),
]:
    dist = md.distribution(package)
    source = dist.locate_file(path).read_bytes()
    functions = [n for n in ast.walk(ast.parse(source)) if isinstance(n, ast.FunctionDef)]
    method = next(n for n in functions if n.name in {"_calculate_score", "_compute_score"} and "faithful" in ast.unparse(n))
    record = dict(package=package, version=dist.version, path=path, line=method.lineno,
                  sha256=hashlib.sha256(source).hexdigest())
    if package == "deepeval":
        namespace = {}
        exec(compile(ast.Module(body=[method], type_ignores=[]), path, "exec"), namespace)
        record["empty_verdict_score"] = namespace["_calculate_score"](SimpleNamespace(verdicts=[]))
    print(json.dumps(record))
