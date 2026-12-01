import fs from 'node:fs'
import { tokenize, scoreText } from '../../../../../src/core/search-match.mjs'
const jsonl = path => fs.readFileSync(path,'utf8').trim().split('\n').map(JSON.parse)
const dir = 'experiments/exp1/run-001'
const units = ['s04-unit01','s04-unit02']
const evidence = units.flatMap(unit => jsonl(dir+'/'+unit+'/evidence.jsonl'))
const claims = units.flatMap(unit => jsonl(dir+'/'+unit+'/candidate-claims.jsonl'))
for (const query of ['谁负责物料采购计划','哪些因素影响排产','汽车工厂能否照搬资材部设置']) {
  for (const mode of ['passage','claim+passage']) {
    const ranked = evidence.map(e => {
      const bound = claims.filter(c => c.evidence_bindings?.some(b=>b.evidence_id===e.evidence_id))
      const body = [e.original_text, ...(mode==='passage' ? [] : bound.map(c=>c.statement))].join(' ')
      return [e.evidence_id,scoreText(tokenize(query),body).score]
    }).filter(r=>r[1]>0).sort((a,b)=>b[1]-a[1])
    console.log(query,mode,JSON.stringify(ranked.slice(0,3)))
  }
}
