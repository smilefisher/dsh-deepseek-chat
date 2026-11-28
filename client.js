/**
 * DeepSeek Chat panel (Client half).
 *
 * A global panel, listed in the left Sidebar's panel list, that hosts
 * chat.deepseek.com in its own Electron webview. Selecting it replaces the
 * conversation column with DeepSeek's own layout — its conversation list on the
 * left (collapsible from the site's own UI) and the selected chat on the right —
 * while the DSH sidebar stays as it is.
 *
 * The webview is created here, not by the right-Sidebar Browser, because a
 * global panel has no tab to attach to. The Desktop preload's browser bridge
 * issues the guest lease and partition; the Desktop main process still owns the
 * isolation policy for the guest.
 */
window.__ModuleLoader__.load({
  id: 'dsh-deepseek-chat-panel',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'deepseekChat'
    const PANEL_ID = 'deepseek-chat'
    const CHAT_URL = 'https://chat.deepseek.com/'
    /** Storage identity for the guest partition: one bucket, one sign-in. */
    const STORAGE_KEY = 'deepseek-chat-panel'

    /**
     * The page this plugin hosts is its own guest, so its user agent can be set
     * here: rebuild an ordinary Chrome user agent from the real engine version
     * and platform token, which drops the Electron and app product markers.
     */
    function plainUserAgent() {
      const raw = typeof navigator === 'object' && navigator !== null && typeof navigator.userAgent === 'string'
        ? navigator.userAgent
        : ''
      const engine = (raw.match(/Chrome\/([\d.]+)/) ?? [])[1] ?? '130.0.0.0'
      const platform = (raw.match(/\(([^)]*)\)/) ?? [])[1] ?? ''
      const os = /Macintosh|Windows|X11|Linux/.test(platform) ? platform : 'Macintosh; Intel Mac OS X 10_15_7'
      return `Mozilla/5.0 (${os}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${engine} Safari/537.36`
    }

    /** Read-only summary of what the page exposes: key names only, never values. */
    const DIAGNOSTIC_SCRIPT = `(async () => {
      try {
        const cookieNames = document.cookie === ''
          ? []
          : document.cookie.split(';').map((pair) => pair.trim().split('=')[0]).filter((name) => name !== '')
        const keysOf = (store) => {
          const out = []
          try {
            for (let index = 0; index < store.length; index += 1) {
              const key = store.key(index)
              if (key !== null) out.push(key)
            }
          } catch (error) {}
          return out
        }
        let databases = []
        try { databases = (await indexedDB.databases()).map((entry) => entry.name || '') } catch (error) {}
        const keys = keysOf(localStorage)
        return JSON.stringify({
          url: location.href,
          userAgent: navigator.userAgent,
          uaBrands: navigator.userAgentData && navigator.userAgentData.brands ? navigator.userAgentData.brands : null,
          cookies: cookieNames,
          localStorage: keys,
          layoutKeys: keys.filter((key) => /sidebar|layout|panel|collapse|width|lastsession/i.test(key)),
          sessionStorage: keysOf(sessionStorage),
          databases,
        }, null, 2)
      } catch (error) {
        return JSON.stringify({ error: String(error) })
      }
    })()`

    /** Sign-in snapshot: the guest's cookies and localStorage, kept in the app window's storage. */
    const SESSION_KEY = 'dsh-deepseek-chat-panel.session.v2'
    const SITE = 'https://chat.deepseek.com'

    /** Runs inside the guest: read cookies and localStorage, and whether a user token is present. */
    const SNAPSHOT_SCRIPT = `(() => {
      try {
        const storage = {}
        for (let index = 0; index < localStorage.length; index += 1) {
          const key = localStorage.key(index)
          if (key !== null) storage[key] = localStorage.getItem(key)
        }
        return JSON.stringify({ cookies: document.cookie || '', storage, hasToken: typeof storage.userToken === 'string' && storage.userToken !== '' })
      } catch (error) {
        return ''
      }
    })()`

    /**
     * Runs inside the guest: write a stored snapshot back into this origin.
     * @param session - cookies and localStorage captured earlier.
     * @returns script text for the guest.
     */
    function restoreScript(session) {
      const literal = JSON.stringify(session ?? { cookies: '', storage: {} })
      return `(() => {
        try {
          const saved = ${literal}
          const storage = saved && typeof saved.storage === 'object' && saved.storage !== null ? saved.storage : {}
          let changed = false
          for (const key of Object.keys(storage)) {
            const value = storage[key]
            if (typeof value !== 'string') continue
            if (localStorage.getItem(key) === value) continue
            localStorage.setItem(key, value)
            changed = true
          }
          const cookies = saved && typeof saved.cookies === 'string' ? saved.cookies : ''
          for (const pair of cookies.split(';')) {
            const trimmed = pair.trim()
            if (trimmed === '' || trimmed.indexOf('=') === -1) continue
            document.cookie = trimmed + '; path=/; domain=.deepseek.com; secure'
          }
          return changed ? 'restored' : 'unchanged'
        } catch (error) {
          return 'failed'
        }
      })()`
    }

    /** @returns the stored snapshot, or undefined when none was written. */
    function readSession() {
      try {
        const raw = window.localStorage.getItem(SESSION_KEY)
        if (raw === null || raw === '') return undefined
        const parsed = JSON.parse(raw)
        return parsed !== null && typeof parsed === 'object' ? parsed : undefined
      } catch (error) {
        return undefined
      }
    }

    /** @param session - snapshot to keep for the next app run. */
    function writeSession(session) {
      try {
        window.localStorage.setItem(SESSION_KEY, JSON.stringify(session))
      } catch (error) {
        console.error('[deepseek-chat] saving the session snapshot failed:', error)
      }
    }

    const COPY = {
      en: {
        label: 'DeepSeek Chat',
        loading: 'Opening DeepSeek Chat…',
        restoring: 'Restoring your sign-in…',
        failed: 'DeepSeek Chat could not load.',
        retry: 'Try again',
        reload: 'Reload page',
        external: 'Open in system browser',
        diag: 'Diagnostics',
        copy: 'Copy',
        close: 'Close',
        unsupported: 'DeepSeek Chat needs the Desktop app; the Web profile has no embedded browser.',
      },
      zh: {
        label: 'DeepSeek Chat',
        loading: '正在打开 DeepSeek Chat…',
        restoring: '正在恢复登录状态…',
        failed: 'DeepSeek Chat 加载失败。',
        retry: '重试',
        reload: '重新加载页面',
        external: '在系统浏览器打开',
        diag: '诊断',
        copy: '复制',
        close: '关闭',
        unsupported: 'DeepSeek Chat 需要桌面版;Web 版没有内置浏览器。',
      },
      ja: {
        label: 'DeepSeek Chat',
        loading: 'DeepSeek Chat を開いています…',
        restoring: 'ログイン状態を復元しています…',
        failed: 'DeepSeek Chat を読み込めませんでした。',
        retry: '再試行',
        reload: '再読み込み',
        external: 'システムブラウザーで開く',
        diag: '診断',
        copy: 'コピー',
        close: '閉じる',
        unsupported: 'DeepSeek Chat はデスクトップ版が必要です。',
      },
      es: {
        label: 'DeepSeek Chat',
        loading: 'Abriendo DeepSeek Chat…',
        restoring: 'Restaurando tu sesión…',
        failed: 'No se pudo cargar DeepSeek Chat.',
        retry: 'Reintentar',
        reload: 'Recargar página',
        external: 'Abrir en el navegador del sistema',
        diag: 'Diagnóstico',
        copy: 'Copiar',
        close: 'Cerrar',
        unsupported: 'DeepSeek Chat necesita la versión de escritorio.',
      },
      fr: {
        label: 'DeepSeek Chat',
        loading: 'Ouverture de DeepSeek Chat…',
        restoring: 'Restauration de votre session…',
        failed: 'Impossible de charger DeepSeek Chat.',
        retry: 'Réessayer',
        reload: 'Recharger la page',
        external: 'Ouvrir dans le navigateur du système',
        diag: 'Diagnostic',
        copy: 'Copier',
        close: 'Fermer',
        unsupported: 'DeepSeek Chat nécessite l’application de bureau.',
      },
      de: {
        label: 'DeepSeek Chat',
        loading: 'DeepSeek Chat wird geöffnet…',
        restoring: 'Anmeldung wird wiederhergestellt…',
        failed: 'DeepSeek Chat konnte nicht geladen werden.',
        retry: 'Erneut versuchen',
        reload: 'Seite neu laden',
        external: 'Im Systembrowser öffnen',
        diag: 'Diagnose',
        copy: 'Kopieren',
        close: 'Schließen',
        unsupported: 'DeepSeek Chat benötigt die Desktop-App.',
      },
      ru: {
        label: 'DeepSeek Chat',
        loading: 'Открываем DeepSeek Chat…',
        restoring: 'Восстанавливаем вход…',
        failed: 'Не удалось загрузить DeepSeek Chat.',
        retry: 'Повторить',
        reload: 'Перезагрузить страницу',
        external: 'Открыть в системном браузере',
        diag: 'Диагностика',
        copy: 'Копировать',
        close: 'Закрыть',
        unsupported: 'Для DeepSeek Chat нужна настольная версия.',
      },
      pt: {
        label: 'DeepSeek Chat',
        loading: 'Abrindo o DeepSeek Chat…',
        restoring: 'Restaurando seu login…',
        failed: 'Não foi possível carregar o DeepSeek Chat.',
        retry: 'Tentar novamente',
        reload: 'Recarregar página',
        external: 'Abrir no navegador do sistema',
        diag: 'Diagnóstico',
        copy: 'Copiar',
        close: 'Fechar',
        unsupported: 'O DeepSeek Chat precisa da versão desktop.',
      },
    }

    const CSS = [
      '.dsc-panel{display:flex;flex-direction:column;width:100%;height:100%;min-width:0;min-height:0;',
      'background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:14px}',
      '.dsc-bar{flex:none;display:flex;align-items:center;gap:8px;height:36px;padding:0 8px 0 12px;',
      'border-bottom:0.5px solid var(--dsw-alias-border-l1);-webkit-app-region:drag;user-select:none}',
      '.dsc-bar-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;',
      'font-size:13px;color:var(--dsw-alias-label-secondary);pointer-events:none}',
      '.dsc-bar-actions{margin-left:auto;display:flex;align-items:center;gap:6px;-webkit-app-region:no-drag}',
      '.dsc-bar-btn{display:grid;place-items:center;width:26px;height:26px;padding:0;border:0;',
      'border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '@media (hover:hover){.dsc-bar-btn:hover{background:var(--dsw-alias-interactive-bg-hover);',
      'color:var(--dsw-alias-label-primary)}}',
      '.dsc-bar-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
      '.dsc-host{position:relative;flex:1;min-height:0;display:flex}',
      '.dsc-view{position:absolute;inset:0;width:100%;height:100%;border:0;background:#fff}',
      '.dsc-note{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;',
      'justify-content:center;gap:12px;padding:24px;text-align:center;font-size:13px;line-height:20px;',
      'color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-base)}',
      '.dsc-retry{height:30px;padding:0 14px;border:0;border-radius:8px;cursor:pointer;',
      'background:var(--dsw-alias-brand-primary);color:#fff;font:inherit;font-size:13px}',
      '.dsc-retry:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
      '.dsc-reason{max-width:640px;word-break:break-word;color:var(--dsw-alias-state-error-primary)}',
      '.dsc-spin{width:18px;height:18px;border-radius:50%;border:2px solid var(--dsw-alias-border-l2);border-top-color:var(--dsw-alias-brand-primary);animation:dsc-spin .9s linear infinite}',
      '@keyframes dsc-spin{to{transform:rotate(360deg)}}',
      '@media (prefers-reduced-motion: reduce){.dsc-spin{animation-duration:2.4s}}',
      '.dsc-panel{position:relative}',
      '.dsc-diag{position:absolute;top:36px;left:0;right:0;bottom:0;z-index:6;display:flex;flex-direction:column;gap:8px;padding:12px;background:var(--dsw-alias-bg-base)}',
      '.dsc-diag-head{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--dsw-alias-label-secondary)}',
      '.dsc-diag-close{margin-left:auto}',
      '.dsc-diag pre{flex:1;min-height:0;overflow:auto;margin:0;padding:10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);white-space:pre-wrap;word-break:break-word;font-size:12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dsw-alias-label-primary);user-select:text}',
    ].join('')

    /** Speech bubble with a wave: chat plus the DeepSeek blue mark. */
    function ChatGlyph({ size }) {
      return h('svg', {
        viewBox: '0 0 36 36',
        width: size,
        height: size,
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block' },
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

    /** Left Sidebar panel icon, drawn at the size the sidebar allocates. */
    function PanelIcon({ size }) {
      return h(ChatGlyph, { size: size ?? 18 })
    }

    /** Global panel body: one leased webview filling the main column. */
    function ChatPanel({ t }) {
      const hostRef = React.useRef(null)
      const viewRef = React.useRef(null)
      const [attempt, setAttempt] = React.useState(0)
      const [phase, setPhase] = React.useState('loading')
      const [reason, setReason] = React.useState('')
      const [diag, setDiag] = React.useState('')
      const [diagOpen, setDiagOpen] = React.useState(false)
      const [hostNote, setHostNote] = React.useState('')
      const [revealed, setRevealed] = React.useState(false)
      const [showHint, setShowHint] = React.useState(false)

      React.useEffect(() => {
        const host = hostRef.current
        if (host === null) return undefined
        const bridge = globalThis.dshDesktop === undefined ? undefined : globalThis.dshDesktop.browser
        if (bridge === undefined) {
          setPhase('unsupported')
          return undefined
        }
        let disposed = false
        let element = null
        let lease = null
        let snapshotTimer = null
        let revealTimer = null
        let pollTimer = null
        let hintTimer = null
        setPhase('loading')
        setReason('')
        setRevealed(false)
        setShowHint(false)
        // A fast restore shows the page directly; the hint only appears when
        // hiding the guest actually lasts long enough to be noticed.
        hintTimer = setTimeout(() => { if (!disposed) setShowHint(true) }, 600)

        const release = () => {
          if (element !== null) {
            element.remove()
            element = null
            viewRef.current = null
          }
          if (lease !== null) {
            const id = lease
            lease = null
            void Promise.resolve(bridge.release(id)).catch(() => {})
          }
        }

        void (async () => {
          try {
            const reservation = await bridge.acquire(STORAGE_KEY)
            if (disposed) {
              void Promise.resolve(bridge.release(reservation.lease)).catch(() => {})
              return
            }
            lease = reservation.lease
            const saved = readSession()
            const startUrl = saved !== undefined && typeof saved.url === 'string' && saved.url.startsWith(SITE)
              ? saved.url
              : CHAT_URL
            const view = document.createElement('webview')
            view.className = 'dsc-view'
            view.setAttribute('name', reservation.lease)
            view.setAttribute('partition', reservation.partition)
            view.setAttribute('allowpopups', '')
            const userAgent = plainUserAgent()
            if (userAgent !== '') view.setAttribute('useragent', userAgent)
            view.setAttribute('src', 'about:blank#' + reservation.lease)
            view.addEventListener('dom-ready', () => {
              if (disposed) return
              try {
                if (userAgent !== '' && typeof view.setUserAgent === 'function') view.setUserAgent(userAgent)
              } catch (error) {
                console.error('[deepseek-chat] setting the guest user agent failed:', error)
              }
              void view.loadURL(startUrl).then(() => {
                if (!disposed) setPhase('ready')
              }).catch((error) => {
                if (disposed) return
                setPhase('failed')
                setReason(error instanceof Error ? error.message : String(error))
              })
            }, { once: true })
            view.addEventListener('did-fail-load', (event) => {
              if (disposed || event.isMainFrame !== true || event.errorCode === -3) return
              setPhase('failed')
              setReason(event.errorDescription === undefined || event.errorDescription === ''
                ? String(event.errorCode)
                : event.errorDescription)
            })
            view.addEventListener('did-navigate', () => {
              if (!disposed) setPhase('ready')
            })
            host.append(view)
            element = view
            viewRef.current = view
            view.style.visibility = 'hidden'
            let visible = false
            const reveal = () => {
              if (visible || disposed) return
              visible = true
              try { view.style.visibility = '' } catch (error) {}
              setRevealed(true)
            }
            let pollTimer = null
            let restoreOutcome = 'none'
            let reloadedOnce = false
            const run = (code) => Promise.resolve(view.executeJavaScript(code))
            const atSite = () => {
              try {
                return typeof view.getURL === 'function' && String(view.getURL()).startsWith(SITE)
              } catch (error) {
                return false
              }
            }
            const chatSurface = "(() => !!document.querySelector('textarea') || !!document.querySelector('[contenteditable=\"true\"]'))()"
            const pollChat = (tries, limit) => {
              if (disposed || visible) return
              if (tries >= limit) {
                if (restoreOutcome === 'restored' && !reloadedOnce) {
                  reloadedOnce = true
                  try { view.reload() } catch (error) { console.error('[deepseek-chat] reload after restore failed:', error) }
                  return
                }
                reveal()
                return
              }
              run(chatSurface).then((ready) => {
                if (disposed || visible) return
                if (ready === true) { pollTimer = setTimeout(reveal, 200); return }
                pollTimer = setTimeout(() => { pollChat(tries + 1, limit) }, 300)
              }).catch(() => { pollTimer = setTimeout(() => { pollChat(tries + 1, limit) }, 300) })
            }
            const saveSnapshot = () => {
              run(SNAPSHOT_SCRIPT).then((raw) => {
                if (disposed || typeof raw !== 'string' || raw === '') return
                try {
                  const parsed = JSON.parse(raw)
                  if (parsed.hasToken !== true) {
                    setHostNote('restore: ' + restoreOutcome + ' | token: no | snapshot: skipped')
                    return
                  }
                  try {
                    const current = String(view.getURL())
                    if (current.startsWith(SITE)) parsed.url = current
                  } catch (error) {}
                  writeSession(parsed)
                  setHostNote('restore: ' + restoreOutcome + ' | token: yes | snapshot: saved(' + Object.keys(parsed.storage ?? {}).length + ')')
                  pollChat(0, 40)
                } catch (error) {
                  console.error('[deepseek-chat] parsing the session snapshot failed:', error)
                }
              }).catch(() => {})
            }
            const session = saved
            restoreOutcome = session === undefined ? 'none' : 'pending'
            // Write the snapshot as soon as the site's document commits, before
            // its scripts boot, so most opens take one page load instead of two.
            view.addEventListener('did-navigate', () => {
              if (disposed) return
              setPhase('ready')
              if (restoreOutcome !== 'pending' || typeof view.executeJavaScript !== 'function' || !atSite()) return
              restoreOutcome = 'sent'
              run(restoreScript(session)).then((outcome) => {
                if (disposed) return
                restoreOutcome = String(outcome)
                setHostNote('restore: ' + restoreOutcome + ' | snapshot: ' + Object.keys(session.storage ?? {}).length + ' keys')
                if (outcome !== 'restored') { reveal(); return }
                pollChat(0, 10)
              }).catch(() => { restoreOutcome = 'failed'; reveal() })
            })
            view.addEventListener('did-stop-loading', () => {
              if (disposed || !atSite() || typeof view.executeJavaScript !== 'function') return
              saveSnapshot()
              run(DIAGNOSTIC_SCRIPT).then((text) => {
                if (!disposed && typeof text === 'string') setDiag(text)
              }).catch(() => {})
              if (restoreOutcome === 'none' || restoreOutcome === 'failed') reveal()
            })
            snapshotTimer = setInterval(() => {
              if (disposed || !atSite() || typeof view.executeJavaScript !== 'function') return
              saveSnapshot()
            }, 10000)
            revealTimer = setTimeout(reveal, 12000)
          } catch (error) {
            if (disposed) return
            setPhase('failed')
            setReason(error instanceof Error ? error.message : String(error))
          }
        })()

        return () => {
          disposed = true
          if (snapshotTimer !== null) clearInterval(snapshotTimer)
          if (revealTimer !== null) clearTimeout(revealTimer)
          if (pollTimer !== null) clearTimeout(pollTimer)
          if (hintTimer !== null) clearTimeout(hintTimer)
          release()
        }
      }, [attempt])

      const reload = () => {
        const view = viewRef.current
        if (view !== null && typeof view.reload === 'function') view.reload()
        else setAttempt(n => n + 1)
      }
      const openExternal = () => { window.open(CHAT_URL, '_blank') }
      return h('section', { className: 'dsc-panel', 'aria-label': t('label') },
        h('style', null, CSS),
        h('div', { className: 'dsc-bar' },
          h('span', { className: 'dsc-bar-title' }, t('label')),
          h('div', { className: 'dsc-bar-actions' },
            h('button', { type: 'button', className: 'dsc-bar-btn', title: t('reload'), 'aria-label': t('reload'), onClick: reload },
              h('svg', { viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': 'true', fill: 'none' },
                h('path', { d: 'M13 8a5 5 0 1 1-1.6-3.7M13 2.5V6h-3.5', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }))),
            h('button', { type: 'button', className: 'dsc-bar-btn', title: t('diag'), 'aria-label': t('diag'), 'aria-pressed': diagOpen,
              onClick: () => {
                const next = !diagOpen
                setDiagOpen(next)
                if (!next) return
                const view = viewRef.current
                if (view !== null && typeof view.executeJavaScript === 'function') {
                  void Promise.resolve(view.executeJavaScript(DIAGNOSTIC_SCRIPT)).then((text) => {
                    if (typeof text === 'string') setDiag(text)
                  }).catch(() => {})
                }
              } },
              h('svg', { viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': 'true', fill: 'none' },
                h('path', { d: 'M8 2.5v11M2.5 8h11', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }))),
            h('button', { type: 'button', className: 'dsc-bar-btn', title: t('external'), 'aria-label': t('external'), onClick: openExternal },
              h('svg', { viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': 'true', fill: 'none' },
                h('path', { d: 'M6 3h7v7M13 3 6.5 9.5M11 11.5V13H3V5h1.5', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }))))),
        h('div', { className: 'dsc-host', ref: hostRef, style: revealed ? undefined : { visibility: 'hidden', opacity: 0 } }),
        diagOpen ? h('div', { className: 'dsc-diag' },
          h('div', { className: 'dsc-diag-head' },
            h('span', null, t('diag')),
            h('button', { type: 'button', className: 'dsc-bar-btn', title: t('copy'), 'aria-label': t('copy'),
              onClick: () => { void navigator.clipboard.writeText(diag).catch(() => {}) } },
              h('svg', { viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': 'true', fill: 'none' },
                h('path', { d: 'M5.5 5.5h7v7h-7zM3.5 10.5v-7h7', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }))),
            h('button', { type: 'button', className: 'dsc-bar-btn dsc-diag-close', title: t('close'), 'aria-label': t('close'),
              onClick: () => { setDiagOpen(false) } },
              h('svg', { viewBox: '0 0 16 16', width: 15, height: 15, 'aria-hidden': 'true', fill: 'none' },
                h('path', { d: 'M4 4l8 8M12 4l-8 8', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' })))),
          h('pre', null, (hostNote === '' ? '' : hostNote + '\n\n') + (diag === '' ? t('loading') : diag)))
          : null,
        !revealed && showHint && phase !== 'failed' && phase !== 'unsupported'
          ? h('div', { className: 'dsc-note' }, h('span', { className: 'dsc-spin', 'aria-hidden': 'true' }), h('span', null, t('restoring')))
          : null,
        phase === 'unsupported' ? h('div', { className: 'dsc-note' }, t('unsupported')) : null,
        phase === 'failed'
          ? h('div', { className: 'dsc-note' },
            h('span', null, t('failed')),
            reason === '' ? null : h('span', { className: 'dsc-reason' }, reason),
            h('button', { type: 'button', className: 'dsc-retry', onClick: () => { setAttempt(n => n + 1) } }, t('retry')))
          : null)
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        // Earlier versions kept a plain-text sign-in snapshot here. The
        // in-memory partition meant it could not restore a session anyway, so
        // drop whatever is left instead of keeping credentials on disk.
        try {
          window.localStorage.removeItem('dsh-deepseek-chat-panel.session.v1')
        } catch (error) {
          console.error('[deepseek-chat] removing the old sign-in snapshot failed:', error)
        }
        ctx.effect(() => ctx.locale.register(NS, COPY), 'deepseek-chat: copy')
        ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, ChatPanel)), 'deepseek-chat: main panel')
        ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 20,
          locale: NS,
          label: () => t('label'),
        }, PanelIcon)), 'deepseek-chat: sidebar panel icon')
      },
    }
  },
})
