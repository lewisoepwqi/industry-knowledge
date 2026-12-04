// src/core/html-renderer.mjs — W10 单文件高可读咨询研报 HTML 渲染器
//
// 借鉴中大咨询 4 份内部交付物的信息架构：
//   * 顶部色条 + 标题与元信息区；
//   * sticky 章节锚点目录（.toc）；
//   * 每章首句引用自动渲染为结论条（.takeaway）；
//   * 纠错修订警示卡（staleRefs 非空时显式置顶）；
//   * 响应式表格容器（.table-wrap）与打印友好样式；
//   * 全量 HTML 转义，防止 XSS。

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatInline(text) {
  let out = escapeHtml(text)
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>')
  return out
}

function renderMarkdownBlocks(markdown) {
  const lines = String(markdown ?? '').replace(/\r\n/g, '\n').split('\n')
  const sections = []
  let current = { id: 'sec0', title: null, html: [] }
  let inList = false
  let inCode = false
  let codeLang = ''
  let codeLines = []
  let tableRows = []

  const flushList = () => {
    if (inList) {
      current.html.push('</ul>')
      inList = false
    }
  }
  const flushTable = () => {
    if (tableRows.length === 0) return
    const [head, ...rest] = tableRows
    const body = rest.filter(r => !r.every(cell => /^:?-{2,}:?$/.test(cell.trim())))
    const ths = head.map(c => `<th>${formatInline(c.trim())}</th>`).join('')
    const trs = body.map(r => `<tr>${r.map(c => `<td>${formatInline(c.trim())}</td>`).join('')}</tr>`).join('')
    current.html.push(`<div class="table-wrap"><table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`)
    tableRows = []
  }

  for (const rawLine of lines) {
    if (rawLine.startsWith('```')) {
      flushList()
      flushTable()
      if (!inCode) {
        inCode = true
        codeLang = rawLine.slice(3).trim()
        codeLines = []
      } else {
        current.html.push(`<pre class="code-block" data-lang="${escapeHtml(codeLang)}"><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`)
        inCode = false
        codeLang = ''
        codeLines = []
      }
      continue
    }
    if (inCode) {
      codeLines.push(rawLine)
      continue
    }

    const line = rawLine.trim()
    if (!line) {
      flushList()
      flushTable()
      continue
    }

    if (line.startsWith('|') && line.endsWith('|')) {
      flushList()
      const cells = line.slice(1, -1).split('|')
      tableRows.push(cells)
      continue
    }
    flushTable()

    if (line.startsWith('# ')) {
      flushList()
      continue // 顶部 report-head 已渲染主标题
    }
    if (line.startsWith('## ')) {
      flushList()
      if (current.title || current.html.length > 0) sections.push(current)
      const idx = sections.length + 1
      current = { id: `sec${idx}`, title: line.slice(3).trim(), html: [] }
      continue
    }
    if (line.startsWith('### ')) {
      flushList()
      current.html.push(`<h3>${formatInline(line.slice(4).trim())}</h3>`)
      continue
    }
    if (line.startsWith('> ')) {
      flushList()
      current.html.push(`<div class="takeaway">${formatInline(line.slice(2).trim())}</div>`)
      continue
    }
    if (/^[-*]\s+/.test(line)) {
      if (!inList) {
        current.html.push('<ul>')
        inList = true
      }
      current.html.push(`<li>${formatInline(line.replace(/^[-*]\s+/, ''))}</li>`)
      continue
    }
    flushList()
    current.html.push(`<p>${formatInline(line)}</p>`)
  }
  flushList()
  flushTable()
  if (current.title || current.html.length > 0) sections.push(current)
  return sections
}

export function renderDeliverableHtml({
  title,
  subtitle = '',
  meta = '',
  markdown = '',
  audience = 'internal_draft',
  staleRefs = [],
  preflight = null,
}) {
  const sections = renderMarkdownBlocks(markdown)
  const tocHtml = sections
    .filter(s => s.title)
    .map(s => `<a href="#${s.id}">${escapeHtml(s.title)}</a>`)
    .join('')

  const staleCard = Array.isArray(staleRefs) && staleRefs.length > 0
    ? `<div class="revision-alert"><h3>修订警示｜部分引用主张或外部规则已变更，请核对更新</h3><ul>${staleRefs
      .map(r => `<li><code>${escapeHtml(r.claimId)}</code> — ${escapeHtml(r.reason)}</li>`)
      .join('')}</ul></div>`
    : ''

  const audienceLabel = audience === 'client_ready' ? '对外放行版（Client-Ready）' : '内部底稿（Internal Draft）'
  const preflightBadge = preflight
    ? (preflight.ok ? '对外预检通过' : `预检阻断（${preflight.blockingIssues?.length ?? 0} 项）`)
    : ''
  const metaLine = [audienceLabel, preflightBadge, meta].filter(Boolean).join(' ｜ ')

  const bodyHtml = sections.map((s, idx) => {
    const no = String(idx + 1).padStart(2, '0')
    const head = s.title ? `<div class="sec-head"><span class="no">${no}</span><h2>${formatInline(s.title)}</h2></div>` : ''
    return `<section class="report-section" id="${s.id}">${head}${s.html.join('\n')}</section>`
  }).join('\n')

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(title)}</title>
<style>
:root{--red:#b5141d;--red-bar:#CC0000;--navy:#0d2e68;--blue-pale:#e8eff8;--ink:#1D1B1B;--muted:#6f6864;--rule:#d8d0ca;--soft:#f7f8fa}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:"PingFang SC","Microsoft YaHei",system-ui,sans-serif;font-size:16px;line-height:1.75;color:var(--ink);background:var(--soft)}
.page{max-width:1120px;margin:0 auto;background:#fff;min-height:100vh}
.report-head{border-top:6px solid var(--red-bar);padding:36px 44px 22px;border-bottom:1px solid var(--rule)}
.report-head .kicker{font-size:13px;letter-spacing:.12em;color:var(--red);font-weight:700}
.report-head h1{font-size:30px;line-height:1.3;color:var(--navy);margin:8px 0}
.report-head .sub{font-size:16px;color:var(--muted)}
.report-head .meta{font-size:13px;color:var(--muted);margin-top:12px}
.toc{display:flex;flex-wrap:wrap;gap:8px 18px;padding:12px 44px;background:var(--blue-pale);font-size:14px;position:sticky;top:0;z-index:9}
.toc a{color:var(--navy);text-decoration:none;font-weight:700}
.toc a:hover{color:var(--red)}
.body{padding:12px 44px 52px}
.report-section{margin-top:34px;scroll-margin-top:80px}
.sec-head{display:flex;align-items:baseline;gap:12px;border-bottom:2px solid var(--navy);padding-bottom:8px;margin-bottom:16px}
.sec-head .no{font-size:24px;font-weight:900;color:var(--red)}
.sec-head h2{font-size:22px;color:var(--navy)}
.takeaway{border-left:5px solid var(--red-bar);background:#fdf6f6;padding:14px 18px;margin:0 0 16px;font-weight:700}
.revision-alert{border:1px solid var(--red);background:#fdf2f2;border-radius:8px;padding:16px 20px;margin:18px 0}
.revision-alert h3{color:var(--red);margin-bottom:8px;font-size:16px}
p,ul{margin:0 0 12px}
ul{padding-left:1.5em}
li{margin-bottom:5px}
strong{color:var(--red)}
code{background:var(--soft);padding:1px 5px;border-radius:4px;font-size:0.9em}
.code-block{background:var(--soft);padding:14px;border-radius:6px;overflow-x:auto;margin:0 0 16px}
.table-wrap{width:100%;overflow-x:auto;margin:0 0 18px}
table{width:100%;border-collapse:collapse;font-size:15px}
th{background:var(--navy);color:#fff;text-align:left;padding:10px 12px}
td{padding:9px 12px;border-bottom:1px solid var(--rule);vertical-align:top}
tr:nth-child(even) td{background:var(--soft)}
.foot{padding:18px 44px 32px;border-top:1px solid var(--rule);font-size:13px;color:var(--muted)}
@media(max-width:768px){.report-head,.toc,.body,.foot{padding-left:18px;padding-right:18px}.toc{position:static}}
</style>
</head>
<body>
<div class="page">
  <header class="report-head">
    <div class="kicker">行业知识引擎 · 可溯源研究交付物</div>
    <h1>${escapeHtml(title)}</h1>
    ${subtitle ? `<div class="sub">${escapeHtml(subtitle)}</div>` : ''}
    <div class="meta">${escapeHtml(metaLine)}</div>
  </header>
  ${tocHtml ? `<nav class="toc">${tocHtml}</nav>` : ''}
  <main class="body">
    ${staleCard}
    ${bodyHtml}
  </main>
  <footer class="foot">由 dsh-industry-knowledge 渲染生成；所有主张须按引用 ID 回溯原文与人工审核状态，不替代法律、审计、税务或专业监管意见。</footer>
</div>
</body>
</html>`
}
