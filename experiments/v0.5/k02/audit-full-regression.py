"""Compare the two sealed evaluations of the same frozen K02 sample."""
import argparse
from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation
import hashlib
import json
from pathlib import Path
import re


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def page_key(file, page):
    return file, int(page)


def label_page(row):
    return page_key(row['file'], row['canonical']['ref'].split(':')[1])


def evidence_format(row):
    location = row['canonical']['location']
    if re.search(r'(?<!表)图[，、\s]|堆叠|chart', location, re.I):
        return 'chart'
    if row.get('human_normalization', {}).get('review_id') == 'R04' or re.search(r'表|(?:^|\W)(table|column|row)(?:$|\W)', location, re.I):
        return 'table'
    return 'other'


def parse_numeric(text):
    try:
        value = Decimal(text.replace(',', '').strip().rstrip('%'))
        return value if value.is_finite() else None
    except InvalidOperation:
        return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for filename in ('baseline', 'regression', 'sealed', 'gold'):
        parser.add_argument(filename, type=Path)
    args = parser.parse_args()
    baseline = json.loads(args.baseline.read_bytes())
    regression = json.loads(args.regression.read_bytes())
    sealed = json.loads(args.sealed.read_bytes())
    if digest(args.sealed) != regression['sealedOutputSha256']:
        raise ValueError('回归封存输出与审计哈希不一致')
    if not (baseline['goldCandidateSha256'] == regression['goldCandidateSha256'] == digest(args.gold)):
        raise ValueError('基准事实版本不同')
    if baseline['blindPagesSha256'] != regression['blindPagesSha256']:
        raise ValueError('页输入版本不同')

    rows = [entry for entry in json.loads(args.gold.read_bytes())['entries'] if entry['outcome'] == 'include']
    label_counts = defaultdict(Counter)
    for entry in rows:
        label_counts[label_page(entry)][evidence_format(entry)] += 1

    def summarize(audit):
        totals = Counter()
        for row in audit['audit']:
            key = page_key(row['file'], row['page'])
            if sum(label_counts[key].values()) != row['target']:
                raise ValueError('评分页分母不一致')
            if not row['target']:
                totals['candidates_on_pages_without_target_labels'] += row['candidates']
            if row['error']:
                totals['labeled_facts_on_error_pages'] += row['target']
            elif not row['candidates']:
                totals['labeled_facts_on_success_pages_without_candidates'] += row['target']
        return {key: audit[key] for key in (
            'completedPages', 'errorPages', 'candidates', 'deferred', 'maxPossibleMatches',
            'maxPossibleRecall', 'modelCalls', 'modelCallsWithKnownTokenCount', 'knownTokenTotal',
        )} | dict(totals)

    stages = [item['result'] for item in sealed['sealedPages']]
    stats = [candidate for stage in stages for candidate in stage.get('candidates', [])
             if candidate.get('claimType') == 'statistical']
    focus = []
    for row in sorted(regression['audit'], key=lambda x: x['target'] - x['maxPossibleMatches'], reverse=True):
        if not row['target']:
            continue
        focus.append({'file': row['file'], 'page': row['page'], 'target': row['target'],
                      'candidates': row['candidates'], 'error': row['error'],
                      'target_by_format': dict(label_counts[page_key(row['file'], row['page'])]),
                      'minimum_misses_by_count': row['target'] - row['maxPossibleMatches']})
    print(json.dumps({
        'mode': 'same_input_development_regression',
        'labels': len(rows),
        'labels_by_format': dict(Counter(map(evidence_format, rows))),
        'labels_with_decimal_or_percent_object': sum(
            parse_numeric(entry['canonical']['object']) is not None for entry in rows),
        'baseline': summarize(baseline),
        'regression': summarize(regression),
        'statistical_candidates': len(stats),
        'statistical_candidates_with_value_and_basis_anchors': sum(
            any(anchor.get('valueQuote') and anchor.get('basisQuote') for anchor in candidate.get('anchors', []))
            for candidate in stats),
        'highest_count_shortfalls': focus,
        'precision_status': 'not_semantically_scored',
    }, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
