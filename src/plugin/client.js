window.__ModuleLoader__.load({
  id: 'dsh-industry-knowledge',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    const React = require('react')
    const ReactDOM = require('react-dom')

    function KnowledgeExplorerButton() {
      const [open, setOpen] = React.useState(false)

      React.useEffect(() => {
        if (!open) return undefined
        const onKey = (e) => {
          if (e.key === 'Escape') setOpen(false)
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [open])

      const button = React.createElement(
        'button',
        {
          type: 'button',
          title: '行业管理知识浏览器',
          onClick: () => setOpen(v => !v),
          style: {
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '6px 10px',
            borderRadius: '8px',
            border: '1px solid rgba(127, 127, 127, 0.25)',
            background: open ? 'rgba(37, 99, 235, 0.14)' : 'transparent',
            color: 'inherit',
            fontSize: '12.5px',
            fontWeight: 500,
            cursor: 'pointer',
            width: '100%',
            justifyContent: 'center',
          },
        },
        React.createElement('span', {
          style: {
            display: 'inline-flex',
            width: '18px',
            height: '18px',
            borderRadius: '4px',
            background: '#2563eb',
            color: '#fff',
            fontSize: '10px',
            fontWeight: 700,
            alignItems: 'center',
            justifyContent: 'center',
          },
        }, 'IK'),
        React.createElement('span', null, '行业知识'),
      )

      if (!open || typeof document === 'undefined') return button

      const modal = React.createElement(
        'div',
        {
          style: {
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.48)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          },
          onClick: (e) => {
            if (e.target === e.currentTarget) setOpen(false)
          },
        },
        React.createElement(
          'div',
          {
            style: {
              width: 'min(1380px, 96vw)',
              height: 'min(880px, 92vh)',
              background: '#fff',
              borderRadius: '12px',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 24px 60px rgba(0,0,0,0.28)',
            },
          },
          React.createElement(
            'div',
            {
              style: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 14px',
                borderBottom: '1px solid #e2e6ed',
                background: '#f8fafc',
                color: '#171a1f',
                fontSize: '13px',
                fontWeight: 600,
              },
            },
            React.createElement('span', null, '行业管理知识引擎 · 知识与过程浏览器'),
            React.createElement(
              'div',
              { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
              React.createElement(
                'a',
                {
                  href: '/ik',
                  target: '_blank',
                  rel: 'noopener noreferrer',
                  style: {
                    padding: '4px 10px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    background: '#fff',
                    color: '#2563eb',
                    textDecoration: 'none',
                    fontSize: '12px',
                    fontWeight: 500,
                  },
                },
                '新标签页打开',
              ),
              React.createElement(
                'button',
                {
                  type: 'button',
                  onClick: () => setOpen(false),
                  style: {
                    padding: '4px 10px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    background: '#fff',
                    color: '#334155',
                    fontSize: '12px',
                    cursor: 'pointer',
                  },
                },
                '关闭 (ESC)',
              ),
            ),
          ),
          React.createElement('iframe', {
            src: '/ik',
            title: '行业管理知识浏览器',
            style: {
              border: 'none',
              width: '100%',
              flex: 1,
              background: '#f6f7f9',
            },
          }),
        ),
      )

      return React.createElement(
        React.Fragment,
        null,
        button,
        ReactDOM.createPortal(modal, document.body),
      )
    }

    exports.inject = ['slots']
    exports.apply = function apply(ctx) {
      ctx.slots.inject('sidebar.footer.action', () =>
        ctx.slots.register(
          {
            name: 'sidebar.footer.action',
            id: 'ik-knowledge-explorer',
          },
          KnowledgeExplorerButton,
        ),
      )
    }

    return module.exports
  },
})
