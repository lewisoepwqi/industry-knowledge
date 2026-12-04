import { ArtifactTab, ArtifactTabTitle } from './artifactTab.jsx'
import { ClaimTab, ClaimTabTitle } from './claimTab.jsx'
import { createConfigAccessStore } from './configAccess.js'
import { CONFIG_NAMESPACE, CONFIG_ROW_KEY, createHttpConfigFallback, createRemoteNamespaceFacade } from './configForm.js'
import { PluginBundleConfigPage, PluginRowConfigPage } from './config.jsx'
import { Panel } from './Panel.jsx'
import { HeaderStatus, PluginDetailSection } from './integrations.jsx'
import { SettingsPage } from './settings.jsx'
import { setPendingClaim, writeArtifactBinding } from './surface.js'
import { ToolView } from './toolViews.jsx'
import { IK_REMOTE } from '../shared/ik-remote.js'
import { createReviewAccessStore } from './reviewAccess.js'
import { en, NS, zh } from './locales.js'
import css from './styles.css'

const PANEL_ID = 'dsh-ik'
const TAB_ID = 'dsh-ik-claim'
const ARTIFACT_TAB_ID = 'dsh-ik-artifact'
const PACKAGE_NAME = 'dsh-industry-knowledge'
const TOOL_VIEW_KEYS = ['knowledge_search', 'knowledge_get', 'industry_knowledge', 'ik_search', 'ik_iso_status', 'render_judgment_card', 'render_comparison_matrix', 'knowledge_diff', 'render_deliverable_card', 'knowledge_research']

function createTranslate(ctx) {
  const bound = ctx.locale.bind(NS)
  return (key, params) => {
    let text
    try {
      text = bound(key)
    } catch {
      text = key
    }
    if (typeof text !== 'string') return text
    if (text === key && params?.fallback) text = String(params.fallback)
    if (params) {
      for (const [name, value] of Object.entries(params)) {
        if (name === 'fallback') continue
        text = text.split(`{${name}}`).join(String(value))
      }
    }
    return text
  }
}

function Glyph({ size = 18 }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3 3 8l9 5 9-5-9-5Z" />
        <path d="M3 12l9 5 9-5" />
        <path d="M3 16l9 5 9-5" />
      </svg>
    </span>
  )
}

export const inject = ['slots', 'locale']

export function apply(ctx) {
  const t = createTranslate(ctx)
  const httpConfigFallback = createHttpConfigFallback()
  const configAccess = createConfigAccessStore()
  configAccess.set({
    remote: null,
    industryConfig: httpConfigFallback,
    configForms: null,
    settingsRemote: null,
    remoteError: null,
  })
  const reviewAccess = createReviewAccessStore()

  const openClaim = (claimId, releaseId) => {
    const right = ctx.get('sidebarRight')
    if (!right || typeof right.openTab !== 'function') return { ok: false, error: 'sidebarRight unavailable' }
    try {
      right.openTab(TAB_ID, { params: releaseId ? { claimId, releaseId } : { claimId } })
      return { ok: true }
    } catch (error) {
      return { ok: false, error: String(error?.message ?? error) }
    }
  }
  const openArtifact = ({ kind, title, payload, value, callId } = {}) => {
    try {
      const right = ctx.get('sidebarRight')
      if (!right || typeof right.openTab !== 'function' || !kind) return { ok: false }
      const artifact = { kind, title: title || t('artifactTab.title'), payload: payload ?? value ?? null, callId: callId ?? null }
      writeArtifactBinding(ARTIFACT_TAB_ID, artifact)
      right.openTab(ARTIFACT_TAB_ID, { params: artifact })
      return { ok: true }
    } catch {
      return { ok: false }
    }
  }
  const openPanel = claimId => {
    if (typeof claimId === 'string' && claimId.length > 0) setPendingClaim(claimId)
    const layout = ctx.get('layout')
    if (layout && typeof layout.selectPanel === 'function') layout.selectPanel(PANEL_ID)
  }
  const backToChat = () => {
    const layout = ctx.get('layout')
    if (layout && typeof layout.selectPanel === 'function') layout.selectPanel(null)
  }
  const openConfiguration = () => {
    try {
      const navigation = ctx.get('pluginNavigation')
      if (navigation && typeof navigation.openBundle === 'function') {
        navigation.openBundle(PACKAGE_NAME)
        return
      }
    } catch { /* optional navigation service */ }
    openPanel()
  }
  const onReview = async request => {
    const remote = await reviewAccess.waitForReview()
    const response = await remote.decide(request)
    if (response?.ok === false) {
      const error = new Error(response.error?.message ?? '审核失败')
      error.code = response.error?.code
      throw error
    }
    return response?.value ?? response
  }

  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-ik: locale dictionaries')
  ctx.effect(() => {
    if (typeof document === 'undefined') return () => undefined
    const element = document.createElement('style')
    element.setAttribute('data-dsh-ik', 'styles')
    element.textContent = css
    document.head.appendChild(element)
    return () => { element.remove() }
  }, 'dsh-ik: stylesheet')

  // 侧栏图标：id 与 main 的 key 必须逐字相同，否则宿主 selectPanel 会抛。
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 120,
    label: () => t('panel.title'),
  }, props => <Glyph size={props?.size} />))

  // 主面板：无条件注册（布局里可能持久化着 activePanelId）。
  ctx.slots.register({ name: 'main', key: PANEL_ID }, () => <Panel t={t} backToChat={backToChat} onOpenConfiguration={openConfiguration} onReview={onReview} />)

  // 右栏：类型 + 正文 + 标题；类型注册挂在 sidebarRightTabs 服务上。
  ctx.inject(['sidebarRightTabs'], scope => {
    scope.effect(() => scope.sidebarRightTabs.register({
      id: TAB_ID,
      kind: TAB_ID,
      multiple: true,
      priority: 'extension',
      title: () => t('claimTab.title'),
      guide: [{
        id: 'claim',
        order: 120,
        title: () => t('claimTab.title'),
        description: () => t('claimTab.emptyHint'),
      }],
    }), 'dsh-ik: claim tab type')
    scope.effect(() => scope.sidebarRightTabs.register({
      id: ARTIFACT_TAB_ID,
      kind: ARTIFACT_TAB_ID,
      multiple: false,
      priority: 'extension',
      title: () => t('artifactTab.title'),
      guide: [{
        id: 'artifact',
        order: 110,
        title: () => t('artifactTab.title'),
        description: () => t('artifactTab.emptyHint'),
      }],
    }), 'dsh-ik: artifact tab type')
    scope.slots.inject('sidebar.right.pane.tab', () => scope.slots.register({
      name: 'sidebar.right.pane.tab',
      key: TAB_ID,
      inject: () => ({ openPanel, onReview }),
    }, props => <ClaimTab {...props} t={t} />))
    scope.slots.inject('sidebar.right.pane.tab.title', () => scope.slots.register({
      name: 'sidebar.right.pane.tab.title',
      key: TAB_ID,
    }, props => <ClaimTabTitle {...props} t={t} />))
    scope.slots.inject('sidebar.right.pane.tab', () => scope.slots.register({
      name: 'sidebar.right.pane.tab',
      key: ARTIFACT_TAB_ID,
      inject: () => ({ openPanel, openClaim, onReview }),
    }, props => <ArtifactTab {...props} t={t} />))
    scope.slots.inject('sidebar.right.pane.tab.title', () => scope.slots.register({
      name: 'sidebar.right.pane.tab.title',
      key: ARTIFACT_TAB_ID,
    }, props => <ArtifactTabTitle {...props} t={t} />))
  })

  // 设置页状态与图标始终注册；配置能力按服务可用性挂载，不能拖垮侧栏等 UI。
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: PANEL_ID,
    order: 120,
    label: () => t('settings.heading'),
  }, () => <SettingsPage t={t} openPanel={() => openPanel()} openConfiguration={openConfiguration} configAccessStore={configAccess} />))
  ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
    name: 'settings.section.icon',
    id: PANEL_ID,
    order: 120,
  }, props => <Glyph size={props?.size} />))

  ctx.inject(['remote', 'remote.settings', 'configForms'], child => {
    child.effect(() => {
      let active = true
      let unmount
      let namespaceInjection
      const canMount = typeof child.remote?.$mount === 'function'
      const settingsRemote = child.remote.settings
      let industryNamespace = null
      let industryConfig = null
      const namespaceFacade = () => industryConfig ??= createRemoteNamespaceFacade(
        () => industryNamespace,
        undefined,
        { fallback: httpConfigFallback },
      )
      const publish = (remote, remoteError = null, nextIndustryConfig = industryNamespace) => {
        industryNamespace = nextIndustryConfig
        configAccess.set({
          remote,
          industryConfig: namespaceFacade(),
          configForms: child.configForms,
          settingsRemote,
          remoteError,
        })
      }
      const publishReview = next => reviewAccess.set({ review: next })
      publish(canMount ? null : child.remote)
      publishReview(null)
      let mounted
      try {
        mounted = child.remote?.$mount?.(IK_REMOTE)
      } catch (error) {
        publish(child.remote, String(error?.message ?? error))
      }
      if (typeof mounted === 'function') unmount = mounted
      else if (mounted && typeof mounted.then === 'function') {
        mounted.then(dispose => {
          if (!active) {
            if (typeof dispose === 'function') dispose()
            return
          }
          unmount = dispose
          namespaceInjection = child.inject(['remote.industryConfig', 'remote.industryReview'], namespaceChild => {
            publish(child.remote, null, namespaceChild.remote.industryConfig)
            publishReview(namespaceChild.remote.industryReview)
          })
        }, error => {
          if (active) publish(child.remote, String(error?.message ?? error))
        })
      }
      return () => {
        active = false
        configAccess.set(null)
        reviewAccess.set(null)
        const release = injection => {
          if (typeof injection === 'function') injection()
          else if (injection && typeof injection.dispose === 'function') injection.dispose()
        }
        release(namespaceInjection)
        release(unmount)
      }
    }, 'dsh-ik: configuration and review Remote')

    child.effect(() => {
      if (typeof child.configForms?.whileServed !== 'function') return () => undefined
      return child.configForms.whileServed([CONFIG_NAMESPACE], () => child.slots.inject('plugins.row.config', () => child.slots.register({
        name: 'plugins.row.config',
        key: CONFIG_ROW_KEY,
        inject: () => ({ openConfiguration }),
      }, props => <PluginRowConfigPage {...props} t={t} />)))
    }, 'dsh-ik: plugin row configuration')
  })

  // 会话头状态 chip：只在已配置时出现，点击打开主面板。
  ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
    name: 'conversation.session.header.utilities',
    id: 'dsh-ik:status',
    order: 120,
    inject: () => ({ openPanel }),
  }, props => <HeaderStatus {...props} t={t} />))

  // Bundle 详情配置：安装后直接进入知识库状态与高级设置。
  ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
    name: 'plugins.bundle.config',
    key: PACKAGE_NAME,
  }, () => <PluginBundleConfigPage t={t} configAccessStore={configAccess} />))

  // 插件详情页状态块：仅当 subject 是本插件时渲染。
  ctx.slots.inject('plugins.detail.section', () => ctx.slots.register({
    name: 'plugins.detail.section',
    id: 'dsh-ik:status',
    order: 120,
    inject: () => ({ openPanel }),
  }, props => <PluginDetailSection {...props} t={t} />))

  // 工具结果卡：key 必须等于工具 wire name。等 Tool 包声明 slot 后再注册，
  // 避免客户端加载顺序变化时在根作用域抢先注册。
  ctx.slots.inject('tool.call.toolview', () => {
    for (const key of TOOL_VIEW_KEYS) {
      ctx.slots.register({
        name: 'tool.call.toolview',
        key,
        inject: () => ({ openClaim, openPanel, openArtifact }),
      }, props => <ToolView {...props} t={t} />)
    }
  })
}