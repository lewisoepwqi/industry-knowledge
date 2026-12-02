"""Apply the focused review to the two immutable blind-label CSVs."""
import argparse
import csv
import hashlib
import json
from pathlib import Path


def read_csv(path):
    with path.open(encoding='utf-8-sig', newline='') as stream:
        return list(csv.DictReader(stream))


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('review', type=Path)
    parser.add_argument('agent_a', type=Path)
    parser.add_argument('agent_b', type=Path)
    args = parser.parse_args()
    review = read_csv(args.review)
    expected = [f'R{index:02d}' for index in range(1, 10)]
    if [row['复核编号'] for row in review] != expected or any(
        not row['人工裁决'].strip() or not row['理由'].strip() for row in review
    ):
        raise ValueError('需要完整、顺序一致的 R01–R09 人工裁决和理由')
    hashes = {
        name: sha for sha, name in (line.split() for line in
            Path(__file__).with_name('SHA256SUMS').read_text().splitlines())
    }
    rows = {}
    for agent, path in (('a', args.agent_a), ('b', args.agent_b)):
        for row in read_csv(path):
            if row['原件SHA256'] != hashes[row['文件']]:
                raise ValueError('标注原件哈希与冻结集不符')
            key = (agent, row['文件'], row['物理页'], row['记录编号'])
            if key in rows:
                raise ValueError(f'重复标注 ID {key}')
            rows[key] = row
    decisions = {}
    for row in review:
        if row['原件SHA256'] != hashes[row['文件']]:
            raise ValueError('人工复核原件哈希与冻结集不符')
        decisions[row['复核编号']] = row

    if [row['人工裁决'] for row in review] != [
        '仅背景', '仅背景', '按群体合计', '单位确认；区分历史与估计/预测',
        '证据不足；需视觉复核', *(['同一事实'] * 4)
    ]:
        raise ValueError('此应用脚本绑定本次裁决，更新后需重新映射')

    applied = {}
    groups = []

    def tag(key, code, state, **fields):
        if key in applied:
            raise ValueError(f'重复应用裁决 {key}')
        applied[key] = {'ref': key, 'review_id': code, 'state': state, **fields}

    for code in ('R01', 'R02'):
        target = decisions[code]
        for key, row in rows.items():
            if key[1:3] == (target['文件'], target['物理页']) and row['原子事实'].strip():
                tag(key, code, 'background', k02_recall_eligible=False)

    chipmos = ('chipmos.pdf', '28')
    for index in range(11, 17):
        refs = [(agent, *chipmos, f'A{index:02d}') for agent in ('a', 'b')]
        if rows[refs[0]]['客体原文或数值'] != rows[refs[1]]['客体原文或数值']:
            raise ValueError(f'薪酬值不一致 {refs}')
        unit = '%' if index == 16 else '千新台币'
        fields = {'unit': unit, 'scope': '2025 年表列 9 名主管合计', 'company_and_consolidated_columns_additive': False}
        groups.append({'review_id': 'R03', 'refs': refs, **fields})
        for key in refs:
            tag(key, 'R03', 'same_fact', **fields)

    footnote = [('a', *chipmos, 'A21'), ('b', *chipmos, 'A22')]
    if any('actual distribution ratio of the preceding year' not in rows[key]['原文短引'] for key in footnote):
        raise ValueError('主管酬劳脚注与盲标不一致')
    footnote_fields = {'scope': '2025 年表列员工酬劳分配额', 'context': '脚注 3，依前一年度实际分配比例计算'}
    groups.append({'review_id': 'R03', 'refs': footnote, **footnote_fields})
    for key in footnote:
        tag(key, 'R03', 'same_fact', **footnote_fields)

    powertech = ('powertech.pdf', '91')
    for agent, maximum in (('a', 30), ('b', 20)):
        for index in range(1, maximum + 1):
            key = (agent, *powertech, f'A{index:02d}')
            if not rows[key]['原子事实'].strip():
                raise ValueError(f'金额表事实不存在 {key}')
            year = 2022 + ((index - 1) // 2 % 5)
            if not rows[key]['有效时点'].startswith(str(year)):
                raise ValueError(f'金额表时点不一致 {key}')
            unit = '%' if index % 2 == 0 else '十亿新台币'
            period = 'historical' if year <= 2024 else 'estimate' if year == 2025 else 'forecast'
            tag(key, 'R04', 'normalized', unit=unit, period=period, year=year,
                unit_evidence_pages=[90, 91], actual_result=period == 'historical')
    for key in [('a', *powertech, 'A38'), ('b', *powertech, 'A31')]:
        row = rows[key]
        if not row['有效时点'].startswith('2018'):
            raise ValueError('历史图时点不一致')
        tag(key, 'R05', 'withheld_visual_review', admissible_value=None, unit='亿新台币')

    for code in ('R06', 'R07', 'R08', 'R09'):
        target = decisions[code]
        refs = []
        for agent, column in [('a', 'Agent A 事实'), ('b', 'Agent B 事实')]:
            found = [key for key, row in rows.items()
                     if key[:3] == (agent, target['文件'], target['物理页'])
                     and row['原子事实'] == target[column]]
            if len(found) != 1:
                raise ValueError(f'人工配对未唯一对应盲标 {code}: {found}')
            refs.extend(found)
        groups.append({'review_id': code, 'refs': refs, 'merge_constraints': target['理由']})
        for key in refs:
            tag(key, code, 'same_fact', merge_constraints=target['理由'])

    facts = {key for key, row in rows.items() if row['原子事实'].strip()}
    report = {
        'status': 'focused_review_applied', 'scoring_status': 'gold_not_final',
        'input_sha256': {name: digest(path) for name, path in
                         [('review', args.review), ('agent_a', args.agent_a), ('agent_b', args.agent_b)]},
        'reviewed_items': len(review),
        'reviewer_minutes': None if any(not row['耗时分钟'].strip() for row in review)
            else sum(float(row['耗时分钟']) for row in review),
        'total_agent_fact_rows': len(facts),
        'affected_agent_fact_rows': len(facts & applied.keys()),
        'untouched_agent_fact_rows': len(facts - applied.keys()),
        'applied': list(applied.values()),
        'merged_groups': groups,
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
