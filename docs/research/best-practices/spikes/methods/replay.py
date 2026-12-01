"""Replay pinned STORM stopping control flow and the repository's progress gate."""
import argparse
import ast
import hashlib
import json
import subprocess
from collections import Counter
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[5]
UNIT = ROOT / 'experiments/exp1/run-001/s04-unit01'
MODULE = 'knowledge_storm/storm_wiki/modules/knowledge_curation.py'
SHA256 = 'c3f037dc808287631825e6e9bb4dd0b51b9ca43f1c790a713d41513b7ae2c7e0'


def read_rows(name):
    return [json.loads(line) for line in (UNIT / name).read_text().splitlines()]


def load_simulator(checkout):
    source = (checkout / MODULE).read_bytes()
    if hashlib.sha256(source).hexdigest() != SHA256:
        raise ValueError('STORM source does not match v1.1.0')
    simulator = next(n for n in ast.parse(source).body if getattr(n, 'name', '') == 'ConvSimulator')
    method = next(n for n in simulator.body if getattr(n, 'name', '') == 'forward')
    namespace = dict(BaseCallbackHandler=object, DialogueTurn=SimpleNamespace,
                     dspy=SimpleNamespace(Prediction=SimpleNamespace))
    exec(compile(ast.Module(body=[method], type_ignores=[]), MODULE, 'exec'), namespace)
    return namespace['forward']


def compare(method, queries, independent_groups):
    # One question per turn. Both arms see the same scripted evidence counts.
    # No result text or provider API is needed to test termination.
    rounds = [dict(independenceGroups=0)]
    observations = []
    for query, groups in zip(queries, independent_groups, strict=True):
        rounds.append(dict(independenceGroups=groups))
        observations.append(dict(question=query, groups=groups))
    state = SimpleNamespace(max_turn=len(observations),
        wiki_writer=lambda dialogue_turns, **kw: SimpleNamespace(question=queries[len(dialogue_turns)]),
        topic_expert=lambda question, **kw: SimpleNamespace(answer='fixture', queries=[question],
            searched_results=[o['groups'] for o in observations if o['question'] == question][:1]))
    history = method(state, '封测企业计划职能', '', '', SimpleNamespace(on_dialogue_turn_end=lambda **kw: None)).dlg_history
    js = """import {mayStop,stalled} from './src/core/coverage.mjs';
    const rounds = JSON.parse(process.argv[1]);
    const results = rounds.slice(1).map((r, i) => mayStop({stalled:stalled(rounds.slice(0,i+2)),strategiesAttempted:true}));
    console.log(JSON.stringify(results));"""
    gates = json.loads(subprocess.check_output(['node','--input-type=module','-e',js,json.dumps(rounds)],cwd=ROOT))
    return dict(storm_completed_turns=len(history), ike_first_stop=next(((i+1,v) for i,v in enumerate(gates) if v), None))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('storm_checkout', type=Path)
    args = parser.parse_args()
    logs = read_rows('search-log.jsonl')
    screens = read_rows('screening-decisions.jsonl')
    queries = [entry['query'] for entry in logs]
    method = load_simulator(args.storm_checkout)
    print(json.dumps(dict(trace=dict(logged_queries=len(logs), unit_report_search_calls=json.loads((UNIT/'unit-report.json').read_text())['budget_used']['search_calls'], screened_by_round=Counter(r['round'] for r in screens), queries_with_counterevidence_tag=sum('counterevidence' in r for r in logs)), scenarios={
        'no_novel_evidence': compare(method, queries, [0]*len(queries)),
        'new_independent_source_each_turn': compare(method, queries, list(range(1,len(queries)+1))),
        'writer_ends_after_first_turn': compare(method,[queries[0],'Thank you so much for your help!'], [1,2])}), ensure_ascii=False, indent=2))
