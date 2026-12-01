"""FTS5 BM25 over Chinese bigrams on identical EXP1 evidence. No model."""
import json
import re
import sqlite3
from pathlib import Path

def tokens(text):
    return [part[i:i+2] for part in re.findall(r'[\u3400-\u9fff]+',text) for i in range(len(part)-1)]

def rows(name):
    return [json.loads(line) for path in sorted(Path('experiments/exp1/run-001').glob('s04-unit*/'+name+'.jsonl')) for line in path.read_text().splitlines()]

db = sqlite3.connect(':memory:')
db.execute('CREATE VIRTUAL TABLE passages USING fts5(eid UNINDEXED, body)')
db.execute('CREATE TABLE scopes(eid, enterprise)')
for item in rows('evidence'):
    db.execute('INSERT INTO passages VALUES(?,?)',(item['evidence_id'],' '.join(tokens(item['original_text']))))
for claim in rows('candidate-claims'):
    for binding in claim.get('evidence_bindings',[]):
        db.execute('INSERT INTO scopes VALUES(?,?)',(binding['evidence_id'],claim.get('scope',{}).get('enterprise')))
print('SQLite',sqlite3.sqlite_version)
for query, enterprise in [('谁负责物料采购计划','ent:juxin'),('哪些因素影响排产','ent:juxin'),('汽车工厂能否照搬资材部设置','ent:synthetic_auto')]:
    match = ' OR '.join(tokens(query))
    sql = 'SELECT eid FROM passages WHERE passages MATCH ?'
    for use_scope in [False,True]:
        cond = ' AND EXISTS (SELECT 1 FROM scopes s WHERE s.eid=passages.eid AND enterprise=?)' if use_scope else ''
        args = (match,enterprise) if use_scope else (match,)
        hit = db.execute(sql+cond+' ORDER BY rank,eid LIMIT 3',args)
        print(query,enterprise,'scope='+str(use_scope),[r[0] for r in hit])
