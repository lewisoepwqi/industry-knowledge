import test from 'node:test'
import assert from 'node:assert/strict'
import { retrievalFor, validateSubmission } from './retrieval.mjs'

test('both document paths return ordered physical locators inside the permitted corpus', () => {
  const docs = [{ id: 'A', pages: [{ page: 4, text: '制定生产计划 协同计划部' }] },
    { id: 'B', pages: [{ page: 9, text: '制定生产计划' }] }]
  for (const strategy of ['chunks','pages']) {
    const hits = retrievalFor(strategy, docs, { docs: ['A'], terms: '制定生产计划' }, 4)
    assert.equal(hits.length, 1)
    assert.equal(hits[0].id, 'A')
    assert.equal(hits[0].page, 4)
  }
})

test('submitted citations must resolve to material shown to that question', () => {
  const contexts = { H1: [{ id: 'A', page: 4 }], H2: [{ id: 'B', page: 9 }], decision: [{ id: 'A', page: 4 }] }
  const item = (id, sources) => ({ id, disposition: 'conditional', answer: 'bounded answer', sources })
  const output = { answers: [item('H1', [{ document: 'A', page: 4 }]), item('H2', [])],
    decision: { ...item('decision', [{ document: 'A', page: 4 }]) } }
  assert.equal(validateSubmission(output, contexts, ['H1', 'H2']), true)
  output.answers[1].sources = [{ document: 'A', page: 4 }]
  assert.equal(validateSubmission(output, contexts, ['H1', 'H2']), false)
})
