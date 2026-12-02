"""Check the known Powertech table and indie scope failures."""
import argparse
from collections import Counter
from decimal import Decimal
import hashlib
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('compiled', type=Path)
    parser.add_argument('gold', type=Path)
    args = parser.parse_args()
    run = json.loads(args.compiled.read_bytes())
    gold = json.loads(args.gold.read_bytes())
    results = {(row['file'], row['page']): row for row in run['results']}
    powertech = results['powertech.pdf', 91]
    indie = results['indie.pdf', 91]
    if any('error' in row for row in (powertech, indie)):
        raise ValueError('回归页有执行失败')

    labels = [row for row in gold['entries'] if row['outcome'] == 'include' and
              row['file'] == 'powertech.pdf' and ':91:' in row['canonicalRef'] and 'human_normalization' in row]

    def number(value):
        return str(Decimal(value.replace(',', '').rstrip('%')).normalize())

    expected = Counter()
    for row in labels:
        normalized = row['human_normalization']
        subject = row['canonical']['fact'].split('：', 1)[0].lower()
        unit = 'NT$ billions' if normalized['unit'] == '十亿新台币' else normalized['unit']
        expected[subject, str(normalized['year']), normalized['period'], unit, number(row['canonical']['object'])] += 1
    # This audit applies only to the two lanes of the known Powertech table.
    # Normalize the publisher's English lane labels and header year notation;
    # period kind is compared separately and is never derived from that suffix.
    aliases = {'taiwan ic packaging industry': 'ic packaging', 'taiwan ic testing industry': 'ic testing'}
    emitted = Counter()
    for row in powertech['candidates']:
        if row.get('claimType') != 'statistical':
            continue
        subject = row['subject']['name'].rsplit(' / ', 1)[-1].lower()
        literal = row['object']['literal']
        year = row['scope']['reportedTime'].removesuffix('(e)').strip()
        unit = 'NT$ billions' if literal['unit'] == 'NT$ billion' else literal['unit']
        emitted[aliases.get(subject, subject), year, row['periodKind'], unit, number(literal['value'])] += 1

    report = {
        'mode': 'known_failure_regression', 'compiledSha256': hashlib.sha256(args.compiled.read_bytes()).hexdigest(),
        'goldCandidateSha256': hashlib.sha256(args.gold.read_bytes()).hexdigest(),
        'tableFacts': sum(expected.values()), 'matchedTableFacts': sum((expected & emitted).values()),
        'missingTableFacts': list((expected - emitted).elements()), 'unexpectedStatistics': list((emitted - expected).elements()),
        'nonStatisticalPowertechCandidates': sum(row.get('claimType') != 'statistical' for row in powertech['candidates']),
        'indieOutOfScopeCandidates': len(indie['candidates']),
        'modelCalls': len(run['receipts']),
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
