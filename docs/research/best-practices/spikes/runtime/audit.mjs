// Run from any directory with Node 24.19+.
import { openStore } from '../../../../../src/core/store.mjs'
import { computeReuseMetrics } from '../../../../../src/core/eval-metrics.mjs'
import { readdirSync, readFileSync } from 'node:fs'

const { db, close } = openStore(':memory:')
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()
const files = readdirSync(new URL('../../../../../src/', import.meta.url), { recursive: true })
  .filter(path => path.endsWith('.mjs'))
const source = files.map(path => readFileSync(new URL('../../../../../src/' + path, import.meta.url), 'utf8')).join('\n')
const unmentioned = tables.filter(({name}) => !new RegExp('\\b' + name + '\\b').test(source)).map(row => row.name)
console.log(JSON.stringify({
  schemaVersion: db.prepare('PRAGMA user_version').get().user_version,
  tableCount: tables.length,
  tablesWithoutLiteralNameInSrc: unmentioned,
  zeroReuse: computeReuseMetrics({baseline:{searchCalls:2,factualAccuracy:1},treatment:{searchCalls:1,factualAccuracy:1,attemptedKClaims:0}}),
  dilution: computeReuseMetrics({baseline:{searchCalls:2,factualAccuracy:1},treatment:{searchCalls:1,factualAccuracy:1,attemptedKClaims:100,adoptedKClaims:1,falseReusedKClaims:1}})
}, null, 2))
close()
