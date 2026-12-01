import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import { join, resolve } from 'node:path'

const [outputRoot, reviewRoot, mapFile] = process.argv.slice(2)
if (!outputRoot || !reviewRoot || !mapFile || resolve(mapFile).startsWith(resolve(reviewRoot) + '/')) {
  throw new Error('Usage: node blind-pack.mjs <raw-output> <review-folder> <private-map-outside-review-folder>')
}
const read = file => JSON.parse(readFileSync(file, 'utf8'))
const cases = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url), 'utf8'))
const docs = JSON.parse(readFileSync(new URL('./corpus.json', import.meta.url), 'utf8'))
const questionText = Object.fromEntries(cases.map(item => [item.id, item.question]))
const labels = ['A','B','C','D']
for (let i = labels.length - 1; i > 0; i--) {
  const j = randomInt(i + 1)
  ;[labels[i], labels[j]] = [labels[j], labels[i]]
}
const file = name => join(outputRoot, name)
const review = name => join(reviewRoot, name)
mkdirSync(reviewRoot, { recursive: true })
const mapping = {}
const scores = ['submission,unit,correctness_1_to_5,traceability_1_to_5,scope_sufficiency_1_to_5,actionability_1_to_5,severe_error,notes']
for (const [i, arm] of labels.entries()) {
  const id = '稿件-' + String(i+1).padStart(2,'0')
  const { contexts } = read(file(arm + '-context.json'))
  const { submission } = read(file(arm + '-result.json'))
  mapping[id] = arm
  const scrub = value => value.replace(/\b(?:JX|Q25|Q26|TF|CR|QC|W\d+)\b/g, '资料')
    .replace(/(?:claim|release):[a-zA-Z0-9_.:-]+/g, '参考记录')
  const render = (item, title) => {
    scores.push(`${id},${item.id},,,,,,`)
    const lines = [`## ${title}`, '', `**${{ supported:'有证据', refused:'证据不足', conditional:'有条件' }[item.disposition]}**`, '', scrub(item.answer), '']
    for (const source of item.sources) {
      const evidence = contexts[item.id].find(record => record.id === source.document && record.page === source.page)
      if (!evidence) continue
      const url = new URL(evidence.url)
      url.hash = 'page=' + evidence.page
      const title = docs.find(item => item.url === evidence.url)?.name ?? evidence.name
      lines.push(`- [${title}，物理第 ${evidence.page} 页](${url.href})`)
    }
    return lines
  }
  const lines = [`# ${id}`, '']
  if (!submission) {
    lines.push('本稿未形成可提交输出。请记为未完成。')
    scores.push(`${id},未完成,,,,,,`)
  } else {
    lines.push(...render(submission.decision, '组织决策简报'), '')
    for (const question of cases) {
      const answer = submission.answers.find(item => item.id === question.id)
      lines.push(...render(answer, question.id + ' ' + questionText[question.id]), '')
    }
  }
  writeFileSync(review(id + '.md'), lines.join('\n') + '\n')
}
writeFileSync(review('scores.csv'), scores.join('\n')+'\n')
writeFileSync(mapFile, JSON.stringify(mapping, null, 2) + '\n', { mode: 0o600 })
