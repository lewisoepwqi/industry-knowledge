// CC-10（F8）：gates 与 scope-match 共用同一包含语义；条件/有效时间放宽必须判扩张。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isExpansion, valueSubset as gateValuesSubset } from '../../../../src/core/gates.mjs'
import { valuesSubset as matchValuesSubset } from '../../../../src/core/scope-match.mjs'

const closure = (v) => ({ 'ind:child': ['ind:parent'], 'ind:parent': [] }[v] ?? [])
const dim = (v) => ({ industry: { status: 'specified', values: [v] } })

test('CC-10a 父类结论不得判为「被单子类前提覆盖」（方向修正）', () => {
  const C = { dimensions: dim('ind:parent') }
  const P = [{ dimensions: dim('ind:child') }]
  assert.equal(isExpansion(C, P, closure).expansion, true)
  assert.equal(isExpansion({ dimensions: dim('ind:child') }, [{ dimensions: dim('ind:parent') }], closure).expansion, false)
})

test('CC-10b 两处 valuesSubset 对同一输入返回一致结果', () => {
  const cases = [
    [['ind:child'], ['ind:parent'], true],
    [['ind:parent'], ['ind:child'], false],
    [['ind:parent'], ['ind:parent'], true],
    [['ind:x'], ['ind:parent'], false],
  ]
  for (const [a, b, expected] of cases) {
    assert.equal(gateValuesSubset(a, b, closure), expected, `${a} ⊆ ${b}`)
    assert.equal(matchValuesSubset(a, b, closure), expected, `${a} ⊆ ${b}`)
  }
})

test('CC-10c 条件：结论增加条件 = 收窄；结论删除前提条件 = 扩张', () => {
  const base = { dimensions: dim('ind:child') }
  const p = (conditions) => [{ ...base, conditions }]
  const c1 = { ...base, conditions: [{ field: 'company_size', op: 'eq', value: 'large' }] }
  assert.equal(isExpansion(c1, p([{ field: 'company_size', op: 'eq', value: 'large' }]), closure).expansion, false)
  assert.equal(isExpansion({ ...base, conditions: [] }, p([{ field: 'company_size', op: 'eq', value: 'large' }]), closure).expansion, true)
})

test('CC-10d 有效时间：超出前提窗口 / 未声明窗口 = 扩张', () => {
  const base = { dimensions: dim('ind:child') }
  const P = [{ ...base, valid_time: { status: 'specified', valid_from: '2023-01-01', valid_to: '2025-12-31' } }]
  assert.equal(isExpansion({ ...base, valid_time: { status: 'specified', valid_from: '2024-01-01', valid_to: '2025-01-01' } }, P, closure).expansion, false)
  assert.equal(isExpansion({ ...base, valid_time: { status: 'specified', valid_from: '2020-01-01', valid_to: '2025-01-01' } }, P, closure).expansion, true)
  assert.equal(isExpansion({ ...base }, P, closure).expansion, true)
})

test('CC-10e 既有 C07/X1 行为不变：跨前提拼接才判扩张', () => {
  const P = [
    { dimensions: { industry: { status: 'specified', values: ['ind:a'] }, archetype: { status: 'specified', values: ['arch:x'] } } },
    { dimensions: { industry: { status: 'specified', values: ['ind:b'] }, archetype: { status: 'specified', values: ['arch:y'] } } },
  ]
  // C07：enterprise 维无法被任一单前提覆盖 → 逐维缺口，不判拼接
  const c07 = { dimensions: { industry: { status: 'specified', values: ['ind:a'] }, archetype: { status: 'specified', values: ['arch:y'] } } }
  assert.equal(isExpansion(c07, P, closure).expansion, true) // 该组合本身跨前提（X1 语义）
})
