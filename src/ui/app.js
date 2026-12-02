const state = {
  tab: 'knowledge',
  status: null,
  releases: [],
  selectedReleaseId: '',
  compareReleaseId: '',
  claimsData: null,
  selectedEntityId: '',
  searchQuery: '',
  diffOnly: false,
  selectedClaimId: null,
  evidencePage: null,
  runs: [],
  selectedRunId: '',
  gapsData: null,
}

const el = id => document.getElementById(id)
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

async function api(path) {
  const res = await fetch(path)
  const data = await res.json()
  if (!res.ok) throw new Error(data.message || data.error || `HTTP ${res.status}`)
  return data
}

function highlightQuote(pageText, quote) {
  if (!pageText) return '<span class="pill amber">未挂载本地原件（或仅文本摘录）</span>'
  if (!quote) return esc(pageText)
  const idx = pageText.indexOf(quote)
  if (idx >= 0) {
    return esc(pageText.slice(0, idx)) + '<mark>' + esc(quote) + '</mark>' + esc(pageText.slice(idx + quote.length))
  }
  const compact = quote.replace(/\s+/g, ' ').trim().slice(0, 36)
  const idx2 = compact ? pageText.indexOf(compact) : -1
  if (idx2 >= 0) {
    return esc(pageText.slice(0, idx2)) + '<mark>' + esc(pageText.slice(idx2, idx2 + compact.length)) + '</mark>' + esc(pageText.slice(idx2 + compact.length))
  }
  return esc(pageText)
}

async function loadClaims() {
  const params = new URLSearchParams()
  if (state.selectedReleaseId) params.set('releaseId', state.selectedReleaseId)
  if (state.compareReleaseId) params.set('compareReleaseId', state.compareReleaseId)
  if (state.selectedEntityId) params.set('entityId', state.selectedEntityId)
  if (state.searchQuery) params.set('q', state.searchQuery)
  state.claimsData = await api('/api/ik/claims?' + params.toString())
  const visible = visibleClaims()
  if (!visible.some(c => c.claimId === state.selectedClaimId)) {
    state.selectedClaimId = visible[0]?.claimId ?? null
    state.evidencePage = null
    if (state.selectedClaimId) await loadEvidenceForSelected()
  }
}

function visibleClaims() {
  const list = state.claimsData?.claims ?? []
  if (state.diffOnly && state.compareReleaseId) {
    return list.filter(c => c.diffStatus === 'added')
  }
  return list
}

async function loadEvidenceForSelected() {
  const claim = visibleClaims().find(c => c.claimId === state.selectedClaimId)
  const evId = claim?.evidences?.[0]?.evidenceId
  if (!evId) {
    state.evidencePage = null
    return
  }
  try {
    state.evidencePage = await api(`/api/ik/evidence/${encodeURIComponent(evId)}/page`)
  } catch {
    state.evidencePage = null
  }
}

async function loadRunsAndGaps() {
  const [runsRes, gapsRes] = await Promise.all([
    api('/api/ik/runs'),
    api('/api/ik/gaps' + (state.selectedReleaseId ? `?releaseId=${encodeURIComponent(state.selectedReleaseId)}` : '')),
  ])
  state.runs = runsRes.runs ?? []
  if (!state.selectedRunId || !state.runs.some(r => r.runId === state.selectedRunId)) {
    state.selectedRunId = state.runs[0]?.runId ?? ''
  }
  state.gapsData = gapsRes
}

function renderTopbar() {
  const st = state.status
  el('workspace-meta').textContent = st?.configured
    ? `${st.workspaceId} · ${st.dbPath}`
    : `${st?.workspaceId ?? 'workspace:default'} · 未配置 dbPath`

  const relSel = el('release-select')
  const cmpSel = el('compare-select')
  relSel.innerHTML = state.releases.map(r =>
    `<option value="${esc(r.releaseId)}" ${r.releaseId === state.selectedReleaseId ? 'selected' : ''}>${esc(r.releaseId)} (${r.claimCount}主张)</option>`
  ).join('')
  cmpSel.innerHTML = `<option value="">不对比</option>` + state.releases.map(r =>
    `<option value="${esc(r.releaseId)}" ${r.releaseId === state.compareReleaseId ? 'selected' : ''}>对比 ${esc(r.releaseId)} (${r.claimCount})</option>`
  ).join('')

  if (st?.configured) {
    el('stat-pills').innerHTML = `
      <span class="pill blue">主张 ${st.claimsCount}</span>
      <span class="pill">实体 ${st.entitiesCount}</span>
      <span class="pill">运行 ${st.runsCount}</span>
      <span class="pill">原件 ${st.snapshotsCount}</span>
    `
  } else {
    el('stat-pills').innerHTML = `<span class="pill amber">未配置工作区</span>`
  }
}

function renderUnconfigured() {
  return `
    <div class="empty-box">
      <h3>尚未配置行业知识库（dbPath）</h3>
      <p>插件已成功挂载到 DSH。请在当前 profile 的 <code>cordis.patch.yml</code> 中为 <code>dsh-ik-host</code> 指定已生成的 <code>study.sqlite</code> 路径并重启或热重载：</p>
      <pre class="code-snippet">- id: dsh-ik-host
  name: dsh-industry-knowledge
  config:
    mode: host
    workspaceId: workspace:k01
    dbPath: /path/to/study.sqlite
    research:
      workspaceDir: /path/to/workspace</pre>
    </div>
  `
}

function renderKnowledgeTab() {
  const entities = state.claimsData?.entities ?? []
  const claims = visibleClaims()
  const selected = claims.find(c => c.claimId === state.selectedClaimId) ?? null
  const addedCount = (state.claimsData?.claims ?? []).filter(c => c.diffStatus === 'added').length

  const railHtml = `
    <aside class="rail">
      <div>
        <div class="filter-title">检索主张 / 原文</div>
        <input id="search-input" class="search-input" type="search" placeholder="输入关键词..." value="${esc(state.searchQuery)}" />
      </div>
      ${state.compareReleaseId ? `
        <label class="toggle-row">
          <input type="checkbox" id="diff-only-check" ${state.diffOnly ? 'checked' : ''} />
          <span>仅看本版新增 (${addedCount})</span>
        </label>
      ` : ''}
      <div>
        <div class="filter-title">企业主体 (${entities.length})</div>
        <div class="chip-list">
          <button class="chip-btn ${state.selectedEntityId === '' ? 'active' : ''}" data-entity="">
            <span>全部企业</span><span>${(state.claimsData?.claims ?? []).length}</span>
          </button>
          ${entities.map(ent => `
            <button class="chip-btn ${state.selectedEntityId === ent.entityId ? 'active' : ''}" data-entity="${esc(ent.entityId)}">
              <span>${esc(ent.canonicalName)}</span>
            </button>
          `).join('')}
        </div>
      </div>
    </aside>
  `

  const cardsHtml = `
    <section class="center-pane">
      ${claims.length === 0 ? `<div class="empty-box">当前筛选条件下暂无已发布主张。</div>` : claims.map(c => {
        const ev = c.evidences?.[0]
        const loc = ev?.locator?.page ? `PDF p.${ev.locator.page}` : (ev?.locatorKind ?? 'evidence')
        return `
          <article class="claim-card ${c.claimId === state.selectedClaimId ? 'selected' : ''} ${c.diffStatus === 'added' ? 'diff-added' : ''}" data-claim="${esc(c.claimId)}">
            <div class="claim-meta">
              ${c.diffStatus === 'added' ? `<span class="pill green">本版新增</span>` : ''}
              <span class="pill blue">${esc(c.enterpriseName || '未指定主体')}</span>
              ${c.reportedTime ? `<span class="pill">${esc(c.reportedTime)}</span>` : `<span class="pill amber">时点未知</span>`}
              <span class="pill">${esc(c.modality)}</span>
            </div>
            <div class="claim-stmt">${esc(c.statement)}</div>
            <div class="claim-foot">
              <span>${esc(loc)}</span>
              <span>${esc(c.sinceRelease)}</span>
              <span>${esc(c.claimId.slice(0, 26))}...</span>
            </div>
          </article>
        `
      }).join('')}
    </section>
  `

  let inspectorHtml = `<aside class="inspector"><div class="empty-box">点击左侧任意主张查看原文溯源与 Scope 边界。</div></aside>`
  if (selected) {
    const ev = selected.evidences?.[0]
    const evPage = state.evidencePage
    const pdfHref = ev && evPage?.hasPdfBlob
      ? `/api/ik/evidence/${encodeURIComponent(ev.evidenceId)}/pdf${ev.locator?.page ? `#page=${ev.locator.page}` : ''}`
      : null
    inspectorHtml = `
      <aside class="inspector">
        <div class="section-card">
          <h4>主张与适用范围</h4>
          <table class="kv-table">
            <tr><td>claimId</td><td><code>${esc(selected.claimId)}</code></td></tr>
            <tr><td>企业主体</td><td>${esc(selected.enterpriseName || '-')}</td></tr>
            <tr><td>披露时点</td><td>${esc(selected.reportedTime || 'unknown')}</td></tr>
            <tr><td>发布版本</td><td><code>${esc(selected.sinceRelease)}</code> (rev ${selected.revision})</td></tr>
            <tr><td>类型 / 语气</td><td>${esc(selected.claimType)} / ${esc(selected.polarity)} / ${esc(selected.modality)}</td></tr>
          </table>
        </div>
        ${ev ? `
          <div class="section-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <h4 style="margin:0;">原文短引 (${ev.locator?.page ? `第 ${ev.locator.page} 页` : esc(ev.locatorKind)})</h4>
              ${evPage?.verified ? `<span class="pill green">物理复开已核验</span>` : ''}
            </div>
            <div class="quote-box">${esc(ev.quote)}</div>
            <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
              ${pdfHref ? `<a class="btn-link" href="${pdfHref}" target="_blank" rel="noopener">打开原件 PDF #p.${ev.locator?.page ?? 1}</a>` : ''}
              <span style="font-size:11.5px;color:var(--text-muted);font-family:var(--mono);">${esc(ev.snapshotId)}</span>
            </div>
          </div>
          <div class="section-card">
            <h4>原件物理页上下文</h4>
            <div class="page-box">${highlightQuote(evPage?.pageText, ev.quote)}</div>
          </div>
        ` : ''}
      </aside>
    `
  }

  return `<div class="split-layout">${railHtml}${cardsHtml}${inspectorHtml}</div>`
}

function renderPipelineTab() {
  if (!state.runs.length) {
    return `<div class="scroll-page"><div class="empty-box">当前工作区尚无生产 Run 记录。</div></div>`
  }
  const run = state.runs.find(r => r.runId === state.selectedRunId) ?? state.runs[0]
  const vs = run.verifySummary
  return `
    <div class="scroll-page">
      <div class="panel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px;">
          <h3 style="margin:0;">生产过程漏斗 · <code>${esc(run.runId)}</code></h3>
          <select id="run-select" style="padding:5px 8px;border:1px solid var(--border);border-radius:6px;">
            ${state.runs.map(r => `<option value="${esc(r.runId)}" ${r.runId === run.runId ? 'selected' : ''}>${esc(r.runId)} (${esc(r.baseReleaseId)} → ${esc(r.producedReleaseId || r.state)})</option>`).join('')}
          </select>
        </div>
        <p style="margin:0 0 12px;color:var(--text-muted);">${esc(run.request || '')}</p>
        <div class="funnel">
          <div class="funnel-step">
            <div class="funnel-label">1. 规划问题槽 (Plan)</div>
            <div class="funnel-num">${run.slotsCount}</div>
            <div class="funnel-sub">${esc((run.domains || []).slice(0, 3).join(' / ') || '研究规范')}</div>
          </div>
          <div class="funnel-step">
            <div class="funnel-label">2. 取证轮次 (Discover)</div>
            <div class="funnel-num">${run.discoveryRounds.length}</div>
            <div class="funnel-sub">命中证据 ${run.discoveryRounds.filter(x => x.evidenceId).length} 条</div>
          </div>
          <div class="funnel-step">
            <div class="funnel-label">3. 编译候选 (Compile)</div>
            <div class="funnel-num">${run.compileSummary.candidatesCount}</div>
            <div class="funnel-sub">延迟/延后 ${run.compileSummary.deferredCount} 条</div>
          </div>
          <div class="funnel-step">
            <div class="funnel-label">4. 独立核验 (Verify)</div>
            <div class="funnel-num">${vs.supported}</div>
            <div class="funnel-sub">矛盾 ${vs.contradicted} · 不足 ${vs.insufficient}</div>
          </div>
          <div class="funnel-step">
            <div class="funnel-label">5. 模型开销 (Ledger)</div>
            <div class="funnel-num">${run.usage.modelCalls} 次</div>
            <div class="funnel-sub">${run.usage.totalTokens.toLocaleString()} tokens</div>
          </div>
        </div>
      </div>

      <div class="panel">
        <h3>取证与筛选轨迹 (${run.discoveryRounds.length})</h3>
        <table class="data-table">
          <thead><tr><th>槽位</th><th>查询 / 来源</th><th>发行人</th><th>筛选结果</th><th>证据 ID</th></tr></thead>
          <tbody>
            ${run.discoveryRounds.length === 0 ? `<tr><td colspan="5">暂无取证轮次记录</td></tr>` : run.discoveryRounds.map(r => `
              <tr>
                <td><code>${esc(r.slotId || '-')}</code></td>
                <td><div>${esc(r.query || r.selected?.url || '-')}</div>${r.selected?.url ? `<div style="font-size:11px;color:var(--text-muted);">${esc(r.selected.url)}</div>` : ''}</td>
                <td>${esc(r.issuer || '-')}</td>
                <td><span class="pill ${r.evidenceId ? 'green' : 'amber'}">${esc(r.disposition || r.rejection || '-')}</span></td>
                <td><code>${esc(r.evidenceId || '-')}</code></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div class="panel">
        <h3>核验裁决明细 (${run.decisions.length})</h3>
        <table class="data-table">
          <thead><tr><th>主张 ID</th><th>裁决</th><th>需核时点</th><th>核验理由</th></tr></thead>
          <tbody>
            ${run.decisions.length === 0 ? `<tr><td colspan="4">暂无核验裁决记录</td></tr>` : run.decisions.map(d => `
              <tr>
                <td><code>${esc(d.id)}</code></td>
                <td><span class="pill ${d.outcome === 'supported' ? 'green' : d.outcome === 'contradicted' ? 'red' : 'amber'}">${esc(d.outcome)}</span></td>
                <td>${d.scopeReviewRequired ? '<span class="pill amber">待核时点</span>' : '明确'}</td>
                <td>${esc(d.reason || '-')}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `
}

function renderGapsTab() {
  const g = state.gapsData
  if (!g) return `<div class="scroll-page"><div class="loading-box">加载中...</div></div>`
  const covs = [
    ['证据覆盖 (Evidence)', g.coverages.evidenceCoverage],
    ['候选覆盖 (Candidate)', g.coverages.candidateCoverage],
    ['核验覆盖 (Verified)', g.coverages.verifiedCoverage],
    ['发布覆盖 (Published)', g.coverages.publishedCoverage],
  ]
  return `
    <div class="scroll-page">
      <div class="panel">
        <h3>四套覆盖率看板 · <code>${esc(g.releaseId)}</code></h3>
        <div class="progress-grid">
          ${covs.map(([label, item]) => {
            const pct = item.total ? Math.round((item.covered / item.total) * 100) : 0
            return `
              <div class="prog-card">
                <div style="font-size:12px;color:var(--text-muted);">${esc(label)}</div>
                <div style="font-size:18px;font-weight:700;margin-top:2px;">${item.covered} / ${item.total} (${pct}%)</div>
                <div class="prog-bar"><div class="prog-fill" style="width:${pct}%"></div></div>
              </div>
            `
          }).join('')}
        </div>
      </div>
      <div class="panel">
        <h3>研究问题与缺口账本 (${g.slots.length})</h3>
        <table class="data-table">
          <thead><tr><th>槽位</th><th>知识域</th><th>研究问题与反证条件</th><th>已采信证据</th><th>状态</th></tr></thead>
          <tbody>
            ${g.slots.length === 0 ? `<tr><td colspan="5">当前工作区尚无冻结问题槽</td></tr>` : g.slots.map(s => `
              <tr>
                <td><code>${esc(s.slotId)}</code></td>
                <td><span class="pill">${esc(s.domain)}</span></td>
                <td>
                  <div style="font-weight:500;">${esc(s.question)}</div>
                  ${s.counterQuestion ? `<div style="font-size:11.5px;color:var(--text-muted);margin-top:4px;">反证：${esc(s.counterQuestion)}</div>` : ''}
                </td>
                <td>${s.evidenceCount} 条</td>
                <td><span class="pill ${s.status === 'missing' ? 'red' : 'amber'}">${esc(s.status)}</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `
}

function bindTabEvents() {
  if (state.tab === 'knowledge') {
    const search = el('search-input')
    if (search) {
      search.addEventListener('keydown', async (e) => {
        if (e.key === 'Enter') {
          state.searchQuery = search.value
          await loadClaims()
          render()
        }
      })
    }
    const diffCheck = el('diff-only-check')
    if (diffCheck) {
      diffCheck.addEventListener('change', async () => {
        state.diffOnly = diffCheck.checked
        await loadEvidenceForSelected()
        render()
      })
    }
    document.querySelectorAll('[data-entity]').forEach(btn => {
      btn.addEventListener('click', async () => {
        state.selectedEntityId = btn.dataset.entity
        await loadClaims()
        render()
      })
    })
    document.querySelectorAll('[data-claim]').forEach(card => {
      card.addEventListener('click', async () => {
        state.selectedClaimId = card.dataset.claim
        await loadEvidenceForSelected()
        render()
      })
    })
  } else if (state.tab === 'pipeline') {
    const runSel = el('run-select')
    if (runSel) {
      runSel.addEventListener('change', () => {
        state.selectedRunId = runSel.value
        render()
      })
    }
  }
}

function render() {
  renderTopbar()
  const main = el('main-content')
  if (!state.status?.configured) {
    main.innerHTML = renderUnconfigured()
    return
  }
  if (state.tab === 'knowledge') main.innerHTML = renderKnowledgeTab()
  else if (state.tab === 'pipeline') main.innerHTML = renderPipelineTab()
  else main.innerHTML = renderGapsTab()
  bindTabEvents()
}

async function init() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      state.tab = btn.dataset.tab
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === btn))
      render()
    })
  })

  el('release-select').addEventListener('change', async (e) => {
    state.selectedReleaseId = e.target.value
    await Promise.all([loadClaims(), loadRunsAndGaps()])
    render()
  })
  el('compare-select').addEventListener('change', async (e) => {
    state.compareReleaseId = e.target.value
    await loadClaims()
    render()
  })

  try {
    state.status = await api('/api/ik/status')
    if (state.status.configured) {
      const relRes = await api('/api/ik/releases')
      state.releases = relRes.releases ?? []
      state.selectedReleaseId = state.status.activeReleaseId || state.releases[0]?.releaseId || ''
      if (state.releases.length > 1) {
        const idx = state.releases.findIndex(r => r.releaseId === state.selectedReleaseId)
        const parent = state.releases[idx + 1]
        if (parent && parent.releaseId !== 'release:genesis') state.compareReleaseId = parent.releaseId
      }
      await Promise.all([loadClaims(), loadRunsAndGaps()])
    }
    render()
  } catch (err) {
    el('main-content').innerHTML = `<div class="empty-box"><h3>加载失败</h3><p>${esc(err.message)}</p></div>`
  }
}

init()
