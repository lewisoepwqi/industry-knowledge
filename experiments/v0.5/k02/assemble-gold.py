"""Assemble document-level adjudications without dropping or double-counting labels."""
import argparse
import collections
import hashlib
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path, help='Folder of per-PDF JSONL and adjudications')
    parser.add_argument('adjudications', type=Path, nargs='+')
    parser.add_argument('--without-focused', action='store_true', help='Use when no focused adjudication has been applied')
    args = parser.parse_args()
    documents = sorted(args.directory.glob('*.pdf.jsonl'))
    if not documents:
        raise ValueError('没有待汇总的原件标注')
    inputs = {}
    for path in documents:
        file = path.name.removesuffix('.jsonl')
        for line in path.read_text().splitlines():
            row = json.loads(line)
            ref = (file, row['ref'])
            if ref in inputs:
                raise ValueError(f'重复初标引用 {ref}')
            inputs[ref] = row

    focused = {'merged_groups': [], 'applied': []} if args.without_focused else json.loads(
        Path(__file__).with_name('adjudication-applied.json').read_text())
    fixed = {
        ref for ref, row in inputs.items() if row.get('fixed', {}).get('state') in
        {'same_fact', 'background', 'withheld_visual_review'}
    }

    def lookup(ref):
        agent, file, page, label = ref
        return file, f'{agent}:{page}:{label}'

    entries = []
    # Human review established equivalence for these groups. Apply the
    # agreed inclusion boundary independently of equivalence.
    scope = {
        'R03': ('background', '企业高管群体薪酬，原页未分拆到封测运营'),
        'R06': ('include', '封装环节键合设备的产品收入'),
        'R07': ('include', '明确适用于 Carsem SZ 的供应商伦理审计'),
        'R08': ('include', '企业层职业安全管理认证。第 49 页承接生产环境管理，第 88 页确认主营封装测试。范围保留为企业级'),
        'R09': ('include', '客户主要来自半导体测试分部，分母仍为公司应收账款'),
    }
    for group in focused['merged_groups']:
        review = group['review_id']
        refs = [lookup(ref) for ref in group['refs']]
        file = refs[0][0]
        if any(ref[0] != file for ref in refs):
            raise ValueError('当前人审归并必须属于同一原件')
        outcome, reason = scope[review]
        entries.append({'file': file, 'refs': [ref[1] for ref in refs], 'canonicalRef': refs[-1][1],
                        'outcome': outcome, 'reason': reason, 'human': group})
    for row in focused['applied']:
        ref = lookup(row['ref'])
        if ref not in inputs:
            continue  # A visual-review row is not an initial fact.
        state = row['state']
        if state in {'background', 'withheld_visual_review'}:
            entries.append({
                'file': ref[0], 'refs': [ref[1]], 'canonicalRef': ref[1],
                'outcome': 'background' if state == 'background' else 'unresolved',
                'reason': '人工裁决已记录', 'human': row,
            })

    seen = set()

    def validate(entry, human):
        file = entry['file']
        refs = {(file, ref) for ref in entry['refs']}
        if (not refs or len(refs) != len(entry['refs']) or not refs <= inputs.keys()
                or seen & refs or (bool(refs & fixed) if not human else not refs <= fixed)):
            raise ValueError(f'重复、未知或错误覆盖人工裁决的引用 {entry}')
        if entry['outcome'] not in {'include', 'background', 'invalid', 'unresolved'}:
            raise ValueError(f'未知裁决 {entry}')
        canonical = (file, entry.get('canonicalRef'))
        if entry['outcome'] == 'include' and canonical not in refs:
            raise ValueError(f'纳入事实缺少规范原始引用 {entry}')
        normalized = [inputs[ref]['fixed'] for ref in refs
                      if inputs[ref].get('fixed', {}).get('state') == 'normalized']
        if len({(row['unit'], row['period'], row['year']) for row in normalized}) > 1:
            raise ValueError(f'跨单位或时点的错误归并 {entry}')
        if normalized:
            entry['human_normalization'] = normalized[0]
        if canonical in refs:
            entry['canonical'] = inputs[canonical]
        seen.update(refs)

    for entry in entries:
        validate(entry, True)
    if seen != fixed:
        raise ValueError(f'人工裁决漏项 {fixed - seen}')
    for path in args.adjudications:
        for entry in json.loads(path.read_text()):
            validate(entry, False)
            entries.append(entry)
    if seen != inputs.keys():
        raise ValueError(f'尚有 {len(inputs.keys() - seen)} 条初标未裁决')

    membership = collections.Counter(row['outcome'] for row in entries)
    by_file = collections.defaultdict(collections.Counter)
    for row in entries:
        by_file[row['file']][row['outcome']] += 1
    print(json.dumps({
        'status': 'adjudicated_candidate_needs_signoff',
        'initial_fact_rows': len(seen), 'groups': len(entries), 'outcomes': membership,
        'by_file': by_file,
        'inputs': {path.name: hashlib.sha256(path.read_bytes()).hexdigest()
                   for path in [*documents, *args.adjudications]},
        'entries': entries,
    }, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
