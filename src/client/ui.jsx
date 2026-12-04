import { useRef } from 'react'
import { describeError } from './format.js'

const ICON_PATHS = {
  refresh: ['M20 12a8 8 0 1 1-2.34-5.66', 'M20 4v6h-6'],
  back: ['M15 6l-6 6 6 6'],
  next: ['M9 6l6 6-6 6'],
  external: ['M14 4h6v6', 'M20 4l-8 8', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
  search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z', 'M16.5 16.5 20 20'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  warning: ['M12 4 3 20h18L12 4Z', 'M12 10v4', 'M12 17h.01'],
}

export function Icon({ name, size = 16 }) {
  const paths = ICON_PATHS[name] ?? []
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths.map(path => <path key={path} d={path} />)}
    </svg>
  )
}

export function Btn({ children, icon, ghost = false, iconOnly = false, className, ...rest }) {
  const classes = ['ik-btn', ghost ? 'ik-btn-ghost' : '', iconOnly ? 'ik-btn-icon' : '', className ?? '']
    .filter(Boolean)
    .join(' ')
  return (
    <button type="button" className={classes} {...rest}>
      {icon ? <Icon name={icon} /> : null}
      {iconOnly ? null : children}
    </button>
  )
}

export function Chip({ tone, children }) {
  return <span className={['ik-chip', tone ? `ik-chip-${tone}` : ''].filter(Boolean).join(' ')}>{children}</span>
}

export function Empty({ title, detail, action }) {
  return (
    <div className="ik-empty">
      {title ? <strong className="ik-error-title">{title}</strong> : null}
      {detail ? <span>{detail}</span> : null}
      {action ?? null}
    </div>
  )
}

export function Skeleton({ rows = 3 }) {
  return (
    <div className="ik-skeleton-row" aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="ik-skeleton" style={{ width: `${92 - i * 12}%` }} />
      ))}
    </div>
  )
}

export function ErrorBox({ error, onRetry, t }) {
  const view = describeError(error)
  return (
    <div className="ik-empty ik-error" role="alert">
      <strong className="ik-error-title">{view.title}</strong>
      <span>{view.detail}</span>
      {view.hint ? <span className="ik-error-hint">{view.hint}</span> : null}
      {onRetry ? <Btn icon="refresh" onClick={onRetry}>{t('common.retry')}</Btn> : null}
    </div>
  )
}

export function Tabs({ tabs, value, onChange, trailing }) {
  const refs = useRef({})
  const onKeyDown = (event, index) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End']
    if (!keys.includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? tabs.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    const id = tabs[next].id
    onChange(id)
    refs.current[id]?.focus()
  }
  return (
    <div className="ik-tabs" role="tablist">
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          ref={element => { refs.current[tab.id] = element }}
          type="button"
          role="tab"
          id={`ik-tab-${tab.id}`}
          className="ik-tab"
          aria-selected={value === tab.id}
          tabIndex={value === tab.id ? 0 : -1}
          onClick={() => onChange(tab.id)}
          onKeyDown={event => onKeyDown(event, index)}
        >
          {tab.label}
          {typeof tab.count === 'number' ? <span className="ik-tab-count">{tab.count}</span> : null}
        </button>
      ))}
      {trailing ?? null}
    </div>
  )
}