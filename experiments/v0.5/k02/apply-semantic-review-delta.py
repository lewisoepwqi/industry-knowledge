"""Reuse a prior decision only when the entire candidate payload is unchanged."""
import argparse
import hashlib
import json
from pathlib import Path


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read(path):
    return json.loads(path.read_bytes())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ('old_sealed', 'old_review', 'replayed', 'gold', 'output_root'):
        parser.add_argument(arg, type=Path)
    parser.add_argument('--new-review', action='append', type=Path, default=[])
    parser.add_argument('--visual', type=Path)
    args = parser.parse_args()
    old_sealed = read(args.old_sealed)
    old_review = read(args.old_review)
    if old_review['sealedOutputSha256'] != sha(args.old_sealed) or old_review['goldSha256'] != sha(args.gold):
        raise ValueError('Prior decisions not bound to the provided sources')

    def by_ref(results):
        found = {}
        for row in results:
            for candidate in row['candidates']:
                ref = (row['file'], row['page'], candidate['id'])
                if ref in found:
                    raise ValueError(f'Duplicate candidate ref {ref}')
                found[ref] = candidate
        return found

    old_candidates = by_ref([page['result'] for page in old_sealed['sealedPages']])
    replay = read(args.replayed)
    rows = replay['results']
    if args.visual:
        visual = read(args.visual)
        page = next(row for row in rows if row['file'] == visual['file'] and row['page'] == visual['page'])
        page['candidates'].extend(visual['candidates'])
    new_candidates = by_ref(rows)
    carry = {ref for ref, candidate in new_candidates.items() if old_candidates.get(ref) == candidate}
    decisions = {tuple(row['candidateRef']): row for row in old_review['decisions'] if tuple(row['candidateRef']) in carry}
    if len(decisions) != len(carry):
        raise ValueError('A carried candidate has no exact independent decision')
    for path in args.new_review:
        for row in read(path):
            ref = tuple(row['candidateRef'])
            if ref not in new_candidates or ref in decisions:
                raise ValueError(f'Unrecognized or duplicate delta decision: {ref}')
            decisions[ref] = row
    if decisions.keys() != new_candidates.keys():
        raise ValueError(f'Missing decisions: {len(new_candidates.keys() - decisions.keys())}')
    args.output_root.mkdir(exist_ok=False)
    sealed = args.output_root / 'sealed.json'
    sealed.write_text(json.dumps({'mode': 'mixed_development_review' if args.visual else 'text_development_review',
        'replaySha256': sha(args.replayed), 'visualSha256': sha(args.visual) if args.visual else None,
        'sealedPages': [{'result': row} for row in rows]}, ensure_ascii=False, indent=2) + '\n')
    review = {'sealedOutputSha256': sha(sealed), 'goldSha256': sha(args.gold),
        'carriedDecisions': len(carry), 'newDecisions': len(decisions) - len(carry),
        'droppedDecisions': len(old_candidates.keys() - new_candidates.keys()),
        'sourceDecisionsSha256': [sha(args.old_review), *map(sha,args.new_review)], 'decisions': list(decisions.values())}
    (args.output_root / 'reviewed.json').write_text(json.dumps(review, ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    main()
