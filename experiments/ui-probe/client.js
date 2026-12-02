window.__ModuleLoader__.load({
  id: '@local/dsh-ik-ui-probe',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const h = React.createElement

    const NS = 'dsh-ik-probe'
    const PANEL_ID = 'dsh-ik-probe'
    const TAB_ID = 'dsh-ik-probe-claim'
    const TOOL_NAME = 'ik_probe_echo'

    const zh = {
      'panel.title': 'IK 探针',
      'panel.heading': 'IK 探针 · P0',
      'panel.sub': '验证 panellist / main / rightbar / toolview / settings 五个座位',
      'panel.openTab': '打开右栏 tab',
      'panel.openTabOk': '已请求打开右栏 tab。',
      'panel.openTabErr': '打开失败：',
      'panel.seats': '座位自检',
      'panel.seat.panel': 'sidebar.panellist + main',
      'panel.seat.claim': 'sidebar.right.pane.tab（类型已注册）',
      'panel.seat.tool': 'tool.call.toolview（key = ik_probe_echo）',
      'panel.seat.settings': 'settings.section',
      'panel.seat.locale': 'locale / 主题 token',
      'panel.tokenBg': '背景',
      'panel.tokenText': '文本',
      'panel.tokenAccent': '强调',
      'panel.tokenBorder': '描边',
      'claim.tab': '主张探针',
      'claim.heading': '主张详情探针',
      'claim.note': '这是右栏页签的占位正文；P0 只验证座位与参数通道。',
      'claim.tool': '工具结果卡',
      'claim.open': '在右栏打开',
      'tool.heading': '工具结果卡 · ik_probe_echo',
      'tool.phase': '阶段：',
      'tool.result': '结果：',
      'settings.title': 'IK 探针',
      'settings.heading': 'IK 探针设置页',
      'settings.note': 'P0 只读占位；P1 换成数据源状态与未配置引导。',
      'header.open': '知识探针',
    }
    const en = {
      'panel.title': 'IK probe',
      'panel.heading': 'IK probe · P0',
      'panel.sub': 'Verifying panellist / main / rightbar / toolview / settings seats',
      'panel.openTab': 'Open right tab',
      'panel.openTabOk': 'Right tab requested.',
      'panel.openTabErr': 'Open failed: ',
      'panel.seats': 'Seat checklist',
      'panel.seat.panel': 'sidebar.panellist + main',
      'panel.seat.claim': 'sidebar.right.pane.tab (type registered)',
      'panel.seat.tool': 'tool.call.toolview (key = ik_probe_echo)',
      'panel.seat.settings': 'settings.section',
      'panel.seat.locale': 'locale / theme tokens',
      'panel.tokenBg': 'Background',
      'panel.tokenText': 'Text',
      'panel.tokenAccent': 'Accent',
      'panel.tokenBorder': 'Border',
      'claim.tab': 'Claim probe',
      'claim.heading': 'Claim detail probe',
      'claim.note': 'Placeholder right-tab body; P0 verifies the seat and params channel only.',
      'claim.tool': 'Tool result card',
      'claim.open': 'Open in right tab',
      'tool.heading': 'Tool result card · ik_probe_echo',
      'tool.phase': 'Phase: ',
      'tool.result': 'Result: ',
      'settings.title': 'IK probe',
      'settings.heading': 'IK probe settings',
      'settings.note': 'Read-only placeholder; P1 replaces it with source status and setup CTA.',
      'header.open': 'Knowledge probe',
    }

    // 只消费语义 token；描边 0.5px，高层表面用 elevation，不写颜色字面量。
    const CSS = `
.dshikp-panel{box-sizing:border-box;width:100%;height:100%;min-height:0;display:flex;flex-direction:column;gap:16px;overflow:auto;padding:24px 28px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.dshikp-head{display:flex;flex-direction:column;gap:4px}
.dshikp-title{margin:0;font-size:18px;line-height:26px;font-weight:600}
.dshikp-sub{margin:0;font-size:12.5px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.dshikp-card{display:flex;flex-direction:column;gap:10px;padding:14px 16px;border:0.5px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-base)}
.dshikp-row{display:flex;align-items:center;gap:8px;font-size:12.5px;line-height:18px}
.dshikp-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-success-primary);flex:none}
.dshikp-muted{color:var(--dsw-alias-label-secondary)}
.dshikp-btn{appearance:none;display:inline-flex;align-items:center;gap:6px;align-self:flex-start;height:28px;padding:0 12px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;cursor:pointer}
.dshikp-btn:hover{background:var(--dsw-alias-bg-layer-1)}
.dshikp-err{font-size:12px;line-height:17px;color:var(--dsw-alias-state-error-primary)}
.dshikp-ok{font-size:12px;line-height:17px;color:var(--dsw-alias-state-success-primary)}
.dshikp-tokens{display:flex;gap:10px;flex-wrap:wrap}
.dshikp-token{display:flex;flex-direction:column;gap:4px;font-size:11.5px;line-height:16px;color:var(--dsw-alias-label-secondary)}
.dshikp-swatch{width:64px;height:22px;border-radius:6px;border:0.5px solid var(--dsw-alias-border-l1)}
.dshikp-pre{margin:0;padding:10px 12px;max-height:180px;overflow:auto;border-radius:8px;background:var(--dsw-alias-bg-layer-2);font-size:11.5px;line-height:16px;white-space:pre-wrap;word-break:break-word}
.dshikp-claim{box-sizing:border-box;width:100%;height:100%;display:flex;flex-direction:column;gap:12px;overflow:auto;padding:14px 16px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.dshikp-chip{display:inline-flex;align-items:center;gap:4px;align-self:flex-start;padding:2px 8px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);font-size:11.5px;line-height:16px;color:var(--dsw-alias-label-secondary)}
.dshikp-tool{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border:0.5px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-base)}
.dshikp-toolhead{display:flex;align-items:center;gap:6px;font-size:12.5px;line-height:18px;font-weight:600}
`

    function Glyph(props) {
      const size = props && props.size ? props.size : 18
      return h('span', { 'data-ik-probe': 'glyph', style: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center' } },
        h('svg', {
          width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
          stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
          h('path', { d: 'M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z' }),
          h('path', { d: 'M11 4h7.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H11' }),
          h('path', { d: 'M14.5 9h2M14.5 12.5h2' }),
        ),
      )
    }

    function Row({ label }) {
      return h('div', { className: 'dshikp-row' },
        h('span', { className: 'dshikp-dot', 'aria-hidden': 'true' }),
        h('span', null, label),
      )
    }

    function TokenSwatches() {
      return h('div', { className: 'dshikp-tokens' },
        h('div', { className: 'dshikp-token' },
          h('span', { className: 'dshikp-swatch', 'data-probe-token': 'bg', style: { background: 'var(--dsw-alias-bg-base)' } }),
          'background'),
        h('div', { className: 'dshikp-token' },
          h('span', { className: 'dshikp-swatch', 'data-probe-token': 'text', style: { background: 'var(--dsw-alias-label-primary)' } }),
          'text'),
        h('div', { className: 'dshikp-token' },
          h('span', { className: 'dshikp-swatch', 'data-probe-token': 'accent', style: { background: 'var(--dsw-alias-brand-primary)' } }),
          'accent'),
        h('div', { className: 'dshikp-token' },
          h('span', { className: 'dshikp-swatch', 'data-probe-token': 'border', style: { background: 'var(--dsw-alias-border-l2)' } }),
          'border'),
      )
    }

    function ProbePanel({ t, openClaim }) {
      const [notice, setNotice] = React.useState(null)
      const onClick = () => {
        const result = openClaim('claim:probe:panel')
        setNotice(result)
      }
      return h('section', { className: 'dshikp-panel', 'data-ik-probe': 'panel' },
        h('header', { className: 'dshikp-head' },
          h('h1', { className: 'dshikp-title' }, t('panel.heading')),
          h('p', { className: 'dshikp-sub' }, t('panel.sub')),
        ),
        h('div', { className: 'dshikp-card' },
          h('div', { className: 'dshikp-row', style: { fontWeight: 600 } }, t('panel.seats')),
          h(Row, { label: t('panel.seat.panel') }),
          h(Row, { label: t('panel.seat.claim') }),
          h(Row, { label: t('panel.seat.tool') }),
          h(Row, { label: t('panel.seat.settings') }),
          h(Row, { label: t('panel.seat.locale') }),
        ),
        h('div', { className: 'dshikp-card' },
          h('div', { className: 'dshikp-row', style: { fontWeight: 600 } }, 'Theme tokens'),
          h(TokenSwatches),
        ),
        h('div', { className: 'dshikp-card' },
          h('button', { type: 'button', className: 'dshikp-btn', 'data-ik-probe': 'open-tab', onClick }, t('panel.openTab')),
          notice
            ? h('div', { className: notice.ok ? 'dshikp-ok' : 'dshikp-err' },
                notice.ok ? t('panel.openTabOk') : t('panel.openTabErr') + String(notice.error ?? ''))
            : null,
        ),
      )
    }

    function ClaimTab({ t, useTabInfo, ...props }) {
      const info = typeof useTabInfo === 'function' ? useTabInfo() : null
      const tabInfo = info && info.tab ? info.tab : null
      const navigation = tabInfo && tabInfo.navigation ? tabInfo.navigation : null
      const params = (navigation && navigation.params) || {}
      const claimId = params.claimId ?? '(no claimId)'
      const debug = {
        claimId,
        propKeys: Object.keys(props).sort(),
        infoKeys: info ? Object.keys(info).sort() : null,
        tabKeys: tabInfo ? Object.keys(tabInfo).sort() : null,
        navigationKeys: navigation ? Object.keys(navigation).sort() : null,
        params,
      }
      return h('section', { className: 'dshikp-claim', 'data-ik-probe': 'claim-tab' },
        h('div', { className: 'dshikp-chip' }, t('claim.tab')),
        h('h2', { className: 'dshikp-title', style: { fontSize: '15px', lineHeight: '22px' } }, t('claim.heading')),
        h('p', { className: 'dshikp-sub' }, t('claim.note')),
        h('pre', { className: 'dshikp-pre', 'data-ik-probe': 'claim-debug' }, JSON.stringify(debug, null, 2)),
      )
    }

    function ClaimTabTitle({ t }) {
      return t('claim.tab')
    }

    function ToolCard({ t, openClaim, ...props }) {
      const phase = props.phase ?? 'unknown'
      const block = props.block ?? {}
      const content = Array.isArray(block.content) ? block.content : []
      const text = content.map((part) => {
        if (part && typeof part.text === 'string') return part.text
        try { return JSON.stringify(part) } catch { return String(part) }
      }).join('\n')
      const payload = {
        phase,
        isError: block.isError ?? null,
        args: block.args ?? null,
        contentText: text,
        meta: block.meta ?? null,
      }
      let preview = ''
      try { preview = JSON.stringify(payload, null, 2) } catch { preview = String(text) }
      return h('div', { className: 'dshikp-tool', 'data-ik-probe': 'tool-card' },
        h('div', { className: 'dshikp-toolhead' }, t('tool.heading')),
        h('div', { className: 'dshikp-sub' }, t('tool.phase') + phase),
        h('pre', { className: 'dshikp-pre', 'data-ik-probe': 'tool-debug' }, preview.slice(0, 1200)),
        h('button', {
          type: 'button', className: 'dshikp-btn', 'data-ik-probe': 'tool-open',
          onClick: () => openClaim('claim:probe:tool'),
        }, t('claim.open')),
      )
    }

    function SettingsPage({ t }) {
      return h('section', { className: 'dshikp-panel', 'data-ik-probe': 'settings' },
        h('header', { className: 'dshikp-head' },
          h('h1', { className: 'dshikp-title' }, t('settings.heading')),
          h('p', { className: 'dshikp-sub' }, t('settings.note')),
        ),
        h('div', { className: 'dshikp-card' },
          h(Row, { label: 'settings.section id = ' + PANEL_ID }),
          h(Row, { label: 'tool.call.toolview key = ' + TOOL_NAME }),
        ),
      )
    }

    function HeaderAction({ t, openClaim }) {
      const [err, setErr] = React.useState(null)
      return h('span', null,
        h('button', {
          type: 'button', className: 'dshikp-btn', 'data-ik-probe': 'header-open',
          onClick: () => {
            const result = openClaim('claim:probe:header')
            setErr(result.ok ? null : String(result.error ?? 'unknown'))
          },
        }, t('header.open')),
        err ? h('span', { className: 'dshikp-err' }, err) : null,
      )
    }

    function apply(ctx) {
      const t = ctx.locale.bind(NS)
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ik-ui-probe: locale')
      ctx.effect(() => {
        if (typeof document === 'undefined') return () => undefined
        const el = document.createElement('style')
        el.setAttribute('data-ik-probe', 'styles')
        el.textContent = CSS
        document.head.appendChild(el)
        return () => { el.remove() }
      }, 'ik-ui-probe: styles')

      const openClaim = (claimId) => {
        const right = ctx.get('sidebarRight')
        if (!right || typeof right.openTab !== 'function') {
          return { ok: false, error: 'sidebarRight service unavailable' }
        }
        try {
          right.openTab(TAB_ID, { params: { claimId } })
          return { ok: true }
        } catch (error) {
          return { ok: false, error: String(error && error.message ? error.message : error) }
        }
      }

      // 1) 侧栏图标（唯一常驻入口）
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist', id: PANEL_ID, order: 120, label: () => t('panel.title'),
      }, (props) => h(Glyph, { size: props && props.size })))

      // 2) 主面板：无条件注册，key 与侧栏 id 逐字相同
      ctx.slots.register({
        name: 'main', key: PANEL_ID,
        inject: () => ({ openClaim }),
      }, (props) => h(ProbePanel, { t, openClaim: props.openClaim }))

      // 3) 右栏 tab：类型 + 正文 + 标题
      ctx.inject(['sidebarRightTabs'], (scope) => {
        scope.effect(() => scope.sidebarRightTabs.register({
          id: TAB_ID, kind: TAB_ID, multiple: true, priority: 'extension',
          title: () => t('claim.tab'),
        }), 'ik-ui-probe: tab type')
        scope.slots.inject('sidebar.right.pane.tab', () => scope.slots.register({
          name: 'sidebar.right.pane.tab', key: TAB_ID,
          inject: (sessionId) => ({ sessionId }),
        }, (props) => h(ClaimTab, { ...props, t })))
        scope.slots.inject('sidebar.right.pane.tab.title', () => scope.slots.register({
          name: 'sidebar.right.pane.tab.title', key: TAB_ID,
        }, () => h(ClaimTabTitle, { t })))
      })

      // 4) 工具结果卡：key 必须等于工具 wire name
      ctx.slots.register({
        name: 'tool.call.toolview', key: TOOL_NAME,
        inject: () => ({ openClaim }),
      }, (props) => h(ToolCard, { ...props, t, openClaim: props.openClaim }))

      // 5) 设置页 + 图标
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section', id: PANEL_ID, order: 120, label: () => t('settings.title'),
      }, (props) => h(SettingsPage, { t })))
      ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
        name: 'settings.section.icon', id: PANEL_ID, order: 120,
      }, (props) => h(Glyph, { size: props && props.size })))

      // 6) 会话头入口（探针专用）：给右栏一个在会话内可点的打开通道
      ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
        name: 'conversation.session.header.actions', id: 'dsh-ik-probe:open', order: 120,
        inject: (sessionId) => ({ sessionId }),
      }, (props) => h(HeaderAction, { t, openClaim })))
    }

    exports.inject = ['slots', 'locale']
    exports.apply = apply
    return module.exports
  },
})