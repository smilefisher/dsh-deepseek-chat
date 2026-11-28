/**
 * DeepSeek Chat panel (Client half).
 *
 * One entry point in the left Sidebar foot above Settings opens
 * chat.deepseek.com in the shipped right-Sidebar Browser tab and switches that
 * panel to its fullscreen presentation, so DeepSeek's own conversation list and
 * chat box get the whole window instead of a narrow column. Clicking again
 * reopens the same tab rather than stacking webviews.
 */
window.__ModuleLoader__.load({
  id: 'dsh-deepseek-chat-panel',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'deepseekChat'
    const CHAT_URL = 'https://chat.deepseek.com/'

    const COPY = {
      en: {
        label: 'DeepSeek Chat',
        open: 'Open DeepSeek Chat',
        failed: 'The right Sidebar browser is unavailable here.',
        unavailable: 'DeepSeek Chat needs the Desktop Sidebar browser.',
        needSession: 'Open a session first, then DeepSeek Chat can open.',
      },
      zh: {
        label: 'DeepSeek Chat',
        open: '打开 DeepSeek Chat 网页版',
        failed: '当前环境没有可用的侧栏浏览器。',
        unavailable: 'DeepSeek 网页版需要桌面版的内置侧栏浏览器。',
        needSession: '先打开一个会话,DeepSeek 网页版才能展开。',
      },
      ja: {
        label: 'DeepSeek Chat',
        open: 'DeepSeek Chat を開く',
        failed: 'この環境ではサイドバーのブラウザーを利用できません。',
        unavailable: 'DeepSeek Chat はデスクトップ版のサイドバーブラウザーが必要です。',
        needSession: '先にセッションを開いてください。',
      },
      es: {
        label: 'DeepSeek Chat',
        open: 'Abrir DeepSeek Chat',
        failed: 'El navegador de la barra lateral no está disponible aquí.',
        unavailable: 'DeepSeek Chat requiere el navegador de la barra lateral de escritorio.',
        needSession: 'Abre primero una sesión.',
      },
      fr: {
        label: 'DeepSeek Chat',
        open: 'Ouvrir DeepSeek Chat',
        failed: 'Le navigateur de la barre latérale est indisponible ici.',
        unavailable: 'DeepSeek Chat nécessite le navigateur de la barre latérale du bureau.',
        needSession: 'Ouvrez d’abord une session.',
      },
      de: {
        label: 'DeepSeek Chat',
        open: 'DeepSeek Chat öffnen',
        failed: 'Der Seitenleisten-Browser ist hier nicht verfügbar.',
        unavailable: 'DeepSeek Chat benötigt den Seitenleisten-Browser der Desktop-App.',
        needSession: 'Öffne zuerst eine Sitzung.',
      },
      ru: {
        label: 'DeepSeek Chat',
        open: 'Открыть DeepSeek Chat',
        failed: 'Браузер боковой панели здесь недоступен.',
        unavailable: 'Для DeepSeek Chat нужен браузер боковой панели настольной версии.',
        needSession: 'Сначала откройте сессию.',
      },
      pt: {
        label: 'DeepSeek Chat',
        open: 'Abrir DeepSeek Chat',
        failed: 'O navegador da barra lateral não está disponível aqui.',
        unavailable: 'O DeepSeek Chat precisa do navegador da barra lateral da versão desktop.',
        needSession: 'Abra uma sessão primeiro.',
      },
    }

    const CSS = [
      '.dsc-foot{display:inline-flex;align-items:center;gap:8px;width:calc(100% + 4px);height:42px;',
      'margin:8px 1px 0;padding:0 10px 0 8px;border:0;border-radius:12px;background:transparent;',
      'color:var(--dsw-alias-label-primary);font-family:inherit;font-size:14px;line-height:20px;',
      'cursor:pointer;overflow:hidden;text-align:left}',
      '@media (hover:hover){.dsc-foot:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}}',
      '.dsc-foot:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}',
      '.dsc-foot:disabled{opacity:.45;cursor:default}',
      '.dsc-foot[data-failed]{box-shadow:inset 0 0 0 1.5px var(--dsw-alias-state-error-primary)}',
      '.dsc-foot-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dsc-rail{justify-content:center;gap:0;width:36px;height:36px;margin:0;padding:0;border-radius:50%}',
    ].join('')

    /** Speech bubble with a wave: chat plus the DeepSeek blue mark. */
    function ChatGlyph({ size }) {
      return h('svg', {
        viewBox: '0 0 36 36',
        width: size,
        height: size,
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block', flex: 'none' },
      },
      h('rect', { x: 6, y: 8, width: 24, height: 17, rx: 6.5, fill: '#4D6BFE' }),
      h('path', { d: 'M12 24h6.5L12 30z', fill: '#4D6BFE' }),
      h('path', {
        d: 'M11.4 17.2c2-2.2 4.2-2.2 6.2 0s4.2 2.2 6.2 0',
        fill: 'none',
        stroke: '#fff',
        strokeWidth: 2.1,
        strokeLinecap: 'round',
      }))
    }

    /** Sidebar-foot launcher; visible without a Session, disabled until one exists. */
    function FooterLauncher({ wide, t, open, available, useMounted }) {
      const sessionId = useMounted()
      const [failed, setFailed] = React.useState(false)
      const ready = available && sessionId !== undefined
      const hint = !available ? t('unavailable')
        : sessionId === undefined ? t('needSession')
          : failed ? t('failed')
            : t('open')
      const onClick = () => {
        try {
          open()
          setFailed(false)
        } catch (error) {
          console.error('[deepseek-chat] opening the right Sidebar browser failed:', error)
          setFailed(true)
        }
      }
      return h(React.Fragment, null,
        h('style', null, CSS),
        h('button', {
          type: 'button',
          className: wide === false ? 'dsc-foot dsc-rail' : 'dsc-foot',
          title: hint,
          'aria-label': t('open'),
          disabled: !ready,
          'data-failed': failed ? '' : undefined,
          onClick,
        },
        h(ChatGlyph, { size: 18 }),
        wide === false ? null : h('span', { className: 'dsc-foot-label' }, t('label'))))
    }

    return {
      inject: ['slots', 'locale', 'sidebarRight', 'layout'],
      apply(ctx) {
        // The shipped Browser is a real webview only in the Desktop app; on the
        // Web profile a frame would be refused by the site's WAF.
        const bridge = globalThis.dshDesktop
        const available = typeof bridge === 'object' && bridge !== null
          && bridge.protocolVersion === 1 && bridge.browser !== undefined

        const fullscreen = () => {
          try {
            ctx.layout.openRightbar(false, true)
          } catch (error) {
            console.error('[deepseek-chat] switching the panel to fullscreen failed:', error)
          }
        }

        // Chat mode: put the DSH sidebar away so the chat panel owns the window.
        // The frame only carries the marker while the column is collapsed, so an
        // absent marker means it is expanded.
        const collapseSidebar = () => {
          try {
            if (document.querySelector('[data-sidebar-collapsed]') !== null) return
            ctx.layout.toggleSidebar()
          } catch (error) {
            console.error('[deepseek-chat] collapsing the DSH sidebar failed:', error)
          }
        }

        // One remembered Browser tab per Session: a repeat click reveals it
        // instead of stacking another live webview.
        const owned = new Map()
        const openIn = (sessionId) => {
          const inventory = ctx.sidebarRight.openTabs
          const rows = inventory.getSnapshot()
          const remembered = owned.get(sessionId)
          if (remembered !== undefined && rows.some(row => row.sessionId === sessionId && row.tabId === remembered)) {
            if (!ctx.sidebarRight.isExpanded()) ctx.sidebarRight.toggleExpanded()
            ctx.sidebarRight.focus(remembered)
            collapseSidebar()
            fullscreen()
            return
          }
          const before = new Set(rows.filter(row => row.sessionId === sessionId).map(row => row.tabId))
          ctx.sidebarRight.openTab('browser', { params: { url: CHAT_URL } })
          const opened = inventory.getSnapshot().find(row => row.sessionId === sessionId && !before.has(row.tabId))
          if (opened !== undefined) owned.set(sessionId, opened.tabId)
          collapseSidebar()
          fullscreen()
        }
        const openCurrent = () => {
          const sessionId = ctx.sidebarRight.mounted.getSnapshot()
          if (sessionId === undefined) throw new Error('no Session is on screen')
          openIn(sessionId)
        }
        const mounted = ctx.sidebarRight.mounted
        const useMounted = () => React.useSyncExternalStore(
          (notify) => mounted.subscribe(notify),
          () => mounted.getSnapshot(),
        )

        ctx.effect(() => ctx.locale.register(NS, COPY), 'deepseek-chat: copy')
        ctx.effect(() => ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'deepseek-chat',
          order: 10,
          locale: NS,
          inject: () => ({ open: openCurrent, available, useMounted }),
        }, FooterLauncher)), 'deepseek-chat: sidebar foot')
      },
    }
  },
})
