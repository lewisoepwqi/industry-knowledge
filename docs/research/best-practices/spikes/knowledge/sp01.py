"""Offline mapping probe. Run from repository root with RDFLib 7.1.4."""
import json
from pathlib import Path
from urllib.parse import quote, unquote
from rdflib import BNode, Graph, Literal, Namespace, RDF, URIRef

OA = Namespace("http://www.w3.org/ns/oa#")
IK = Namespace("urn:ike:field:")
ID = "urn:ike:id:"
rows = [json.loads(line) for path in sorted(Path("experiments/exp1/run-001").glob("s04*/evidence.jsonl"))
        for line in path.read_text().splitlines()]
graph = Graph()
for row in rows:
    subject = URIRef(ID + quote(row["evidence_id"], safe=""))
    target = BNode()
    body = BNode()
    graph.add((subject, RDF.type, OA.Annotation))
    graph.add((subject, OA.hasTarget, target))
    graph.add((target, RDF.type, OA.SpecificResource))
    graph.add((target, OA.hasSource, URIRef(ID + quote(row["snapshot_id"], safe=""))))
    graph.add((subject, OA.hasBody, body))
    graph.add((body, RDF.type, OA.TextualBody))
    graph.add((body, RDF.value, Literal(row["original_text"])))
    for field, value in row.items():
        if field not in {"evidence_id", "snapshot_id", "original_text"}:
            graph.add((subject, IK[field], Literal(json.dumps(value, ensure_ascii=False), datatype=RDF.JSON)))

def decode(data):
    decoded = {}
    for subject in data.subjects(RDF.type, OA.Annotation):
        target = data.value(subject, OA.hasTarget)
        body = data.value(subject, OA.hasBody)
        key = unquote(str(subject).removeprefix(ID))
        row = {"evidence_id": key, "snapshot_id": unquote(str(data.value(target, OA.hasSource)).removeprefix(ID)),
               "original_text": str(data.value(body, RDF.value))}
        for pred, value in data.predicate_objects(subject):
            if str(pred).startswith(str(IK)):
                row[str(pred).removeprefix(str(IK))] = json.loads(str(value))
        decoded[key] = row
    return [decoded[row["evidence_id"]] for row in rows]

readback = Graph().parse(data=graph.serialize(format="turtle"), format="turtle")
assert decode(readback) == rows
print("SP01 evidence records, Turtle triples, profile round-trips:", len(rows), len(graph), len(rows))
print("edited excerpts with quote_note:", sum("quote_note" in row for row in rows))
for t in list(readback):
    if str(t[1]).startswith(str(IK)):
        readback.remove(t)
bare = decode(readback)
print("bare OA full records retained:", sum(a == b for a, b in zip(rows, bare, strict=True)))
print("fields requiring extension in this profile:", sorted(set.union(*(set(a)-set(b) for a,b in zip(rows,bare,strict=True)))))
