const port = process.env.CDP_PORT || 9222
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
const page = targets.find(t => t.type === 'page' && t.url.includes('3081'))
if (!page) { console.error('no page target', targets.map(t => [t.type, t.url])); process.exit(2) }
const ws = new WebSocket(page.webSocketDebuggerUrl)
let id = 0
const pending = new Map()
ws.addEventListener('message', ev => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id) }
})
await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject) })
function send(method, params = {}) {
  const mid = ++id
  return new Promise(resolve => { pending.set(mid, resolve); ws.send(JSON.stringify({ id: mid, method, params })) })
}
async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (res.result?.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails))
  return res.result?.result?.value
}
const cmd = process.argv[2]
if (cmd === 'text') {
  console.log(await evaluate('document.body.innerText.slice(0, 4000)'))
} else if (cmd === 'labels') {
  console.log(JSON.stringify(await evaluate(`[...document.querySelectorAll('[aria-label],[title]')].slice(0,80).map(e=>({tag:e.tagName,aria:e.getAttribute('aria-label'),title:e.getAttribute('title'),text:(e.innerText||'').slice(0,30)}))`), null, 1))
} else if (cmd === 'eval') {
  console.log(JSON.stringify(await evaluate(process.argv[3]), null, 1))
} else if (cmd === 'click') {
  const sel = JSON.stringify(process.argv[3])
  console.log(JSON.stringify(await evaluate(`(()=>{const el=document.querySelector(${sel}); if(!el) return {ok:false, reason:'not found'}; el.click(); return {ok:true, text:(el.innerText||'').slice(0,40)}})()`), null, 1))
} else if (cmd === 'type') {
  const sel = JSON.stringify(process.argv[3]); const text = process.argv[4]
  console.log(JSON.stringify(await evaluate(`(()=>{const el=document.querySelector(${sel}); if(!el) return {ok:false}; el.focus(); return {ok:true}})()`)))
  await send('Input.insertText', { text })
} else if (cmd === 'shot') {
  const fs = await import('node:fs')
  const out = process.argv[3]
  const res = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(out, Buffer.from(res.result.data, 'base64'))
  console.log(JSON.stringify({ ok: true, out }))
} else if (cmd === 'wait') {
  const needle = JSON.stringify(process.argv[3])
  const timeout = Number(process.argv[4] || 15000)
  const started = Date.now()
  let found = false
  while (Date.now() - started < timeout) {
    found = await evaluate(`document.body.innerText.includes(${needle})`)
    if (found) break
    await new Promise(r => setTimeout(r, 400))
  }
  console.log(JSON.stringify({ found, ms: Date.now() - started }))
}
ws.close()
