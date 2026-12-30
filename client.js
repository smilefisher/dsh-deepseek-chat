/**
 * Web chat panels (Client half).
 *
 * Two entries in the left Sidebar's panel list — DeepSeek Chat and Tongyi
 * Qianwen — each hosting its site in its own Electron webview inside a normal
 * React panel. Selecting an entry replaces the conversation column with that
 * site's own layout while the DSH sidebar stays as it is.
 *
 * Each site has its own browser partition (while DSH runs) and its own sign-in
 * snapshot (localStorage, sessionStorage and readable cookies), restored
 * before the page boots so the site stays signed in across DSH starts where it
 * can.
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
    /** One browser guest per site, each with its own partition, snapshot and entry. */
    const SITES = [
      {
        id: 'deepseek-chat',
        labelKey: 'label',
        icon: 'chat',
        order: 20,
        url: 'https://chat.deepseek.com/',
        hosts: ['chat.deepseek.com'],
        storageKey: 'deepseek-chat-panel',
        sessionKey: 'dsh-deepseek-chat-panel.session.v2',
        cookieDomain: '.deepseek.com',
        requireToken: true,
        logName: 'deepseek-chat',
      },
      {
        id: 'qianwen',
        labelKey: 'qianwen',
        icon: 'qwen',
        order: 30,
        url: 'https://www.qianwen.com/',
        hosts: ['www.qianwen.com', 'qianwen.com'],
        storageKey: 'qianwen-panel',
        sessionKey: 'dsh-qianwen-panel.session.v1',
        // Left host-only on purpose: the Alibaba sign-in cookies are not
        // readable from the page anyway, and broadening them to every
        // *.qianwen.com host would be wider than what was captured.
        cookieDomain: '',
        requireToken: false,
        // This entry opens the assistant's own landing page, which does not
        // always carry a chat composer, so do not hold the guest hidden while
        // waiting for one.
        waitForChat: false,
        logName: 'qianwen',
      },
    ]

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

    /** True when a URL belongs to the site, used to decide what may be snapshotted. */
    function isSiteUrl(site, value) {
      try {
        const url = new URL(value)
        // Some sites still hand out an http hop on the way in; the host list
        // is ours either way, so both schemes count here.
        if (url.protocol !== 'https:' && url.protocol !== 'http:') return false
        return site.hosts.some((host) => url.hostname === host || url.hostname.endsWith('.' + host))
      } catch (error) {
        return false
      }
    }

    /**
     * Identity providers that refuse to sign in inside an embedded webview.
     * They answer with "this browser or app may not be secure", so a panel
     * that lands on one of these hosts is a dead end and has to say so.
     */
    const BLOCKED_AUTH_HOSTS = [
      'accounts.google.com',
      'appleid.apple.com',
      'login.microsoftonline.com',
      'login.live.com',
    ]

    /** @returns the identity-provider host a URL belongs to, or '' when it is not one. */
    function blockedAuthHost(value) {
      try {
        const url = new URL(value)
        return url.protocol === 'https:' && BLOCKED_AUTH_HOSTS.includes(url.hostname) ? url.hostname : ''
      } catch (error) {
        return ''
      }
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

    /** Runs inside the guest: read cookies, localStorage and sessionStorage. */
    const SNAPSHOT_SCRIPT = `(() => {
      try {
        const storage = {}
        for (let index = 0; index < localStorage.length; index += 1) {
          const key = localStorage.key(index)
          if (key !== null) storage[key] = localStorage.getItem(key)
        }
        const session = {}
        for (let index = 0; index < sessionStorage.length; index += 1) {
          const key = sessionStorage.key(index)
          if (key !== null) session[key] = sessionStorage.getItem(key)
        }
        return JSON.stringify({
          cookies: document.cookie || '',
          storage,
          sessionStorage: session,
          hasToken: typeof storage.userToken === 'string' && storage.userToken !== '',
        })
      } catch (error) {
        return ''
      }
    })()`

    /**
     * Runs inside the guest: write a stored snapshot back into this origin.
     * @param site - the site whose snapshot is restored.
     * @param session - cookies and storage captured earlier.
     * @returns script text for the guest.
     */
    function restoreScript(site, session) {
      const literal = JSON.stringify(session ?? { cookies: '', storage: {}, sessionStorage: {} })
      const domain = site.cookieDomain === '' ? '' : '; domain=' + site.cookieDomain
      return `(() => {
        try {
          const saved = ${literal}
          const storage = saved && typeof saved.storage === 'object' && saved.storage !== null ? saved.storage : {}
          const session = saved && typeof saved.sessionStorage === 'object' && saved.sessionStorage !== null ? saved.sessionStorage : {}
          let changed = false
          for (const key of Object.keys(storage)) {
            const value = storage[key]
            if (typeof value !== 'string') continue
            if (localStorage.getItem(key) === value) continue
            localStorage.setItem(key, value)
            changed = true
          }
          for (const key of Object.keys(session)) {
            const value = session[key]
            if (typeof value !== 'string') continue
            if (sessionStorage.getItem(key) === value) continue
            sessionStorage.setItem(key, value)
            changed = true
          }
          const cookies = saved && typeof saved.cookies === 'string' ? saved.cookies : ''
          for (const pair of cookies.split(';')) {
            const trimmed = pair.trim()
            if (trimmed === '' || trimmed.indexOf('=') === -1) continue
            document.cookie = trimmed + '; path=/; secure${domain}'
          }
          return changed ? 'restored' : 'unchanged'
        } catch (error) {
          return 'failed'
        }
      })()`
    }

    /** @returns the stored snapshot for the site, or undefined when none was written. */
    function readSession(site) {
      try {
        const raw = window.localStorage.getItem(site.sessionKey)
        if (raw === null || raw === '') return undefined
        const parsed = JSON.parse(raw)
        return parsed !== null && typeof parsed === 'object' ? parsed : undefined
      } catch (error) {
        return undefined
      }
    }

    /** @param session - snapshot to keep for the next app run. */
    function writeSession(site, session) {
      try {
        window.localStorage.setItem(site.sessionKey, JSON.stringify(session))
      } catch (error) {
        console.error('[' + site.logName + '] saving the session snapshot failed:', error)
      }
    }

    const COPY = {
      en: {
        label: 'DeepSeek Chat',
        qianwen: 'Tongyi Qianwen',
        loading: 'Opening web chat…',
        restoring: 'Restoring your sign-in…',
        failed: 'The web chat could not load.',
        retry: 'Try again',
        reload: 'Reload page',
        external: 'Open in system browser',
        diag: 'Diagnostics',
        copy: 'Copy',
        close: 'Close',
        unsupported: 'Web chat panels need the DSH Desktop app; the Web profile has no embedded browser.',
        authBlocked: 'This sign-in is blocked inside an embedded browser. Sign in with email instead, or open the site in your system browser.',
        backToLogin: 'Back to sign-in',
      },
      zh: {
        label: 'DeepSeek Chat',
        qianwen: '通义千问',
        loading: '正在打开网页对话…',
        restoring: '正在恢复登录状态…',
        failed: '网页对话加载失败。',
        retry: '重试',
        reload: '重新加载页面',
        external: '在系统浏览器打开',
        diag: '诊断',
        copy: '复制',
        close: '关闭',
        unsupported: '网页对话面板需要桌面版；Web 版没有内置浏览器。',
        authBlocked: '此登录方式已在内嵌浏览器中被拦截。请改用邮箱登录，或在系统浏览器中打开该网站。',
        backToLogin: '返回登录页',
      },
      ja: {
        label: 'DeepSeek Chat',
        qianwen: '通義千問',
        loading: 'ウェブチャットを開いています…',
        restoring: 'ログイン状態を復元しています…',
        failed: 'ウェブチャットを読み込めませんでした。',
        retry: '再試行',
        reload: '再読み込み',
        external: 'システムブラウザーで開く',
        diag: '診断',
        copy: 'コピー',
        close: '閉じる',
        unsupported: 'ウェブチャットパネルはデスクトップ版が必要です。',
        authBlocked: 'このサインイン方法は埋め込みブラウザーではブロックされています。メールでのサインイン、またはシステムブラウザーでお試しください。',
        backToLogin: 'サインインページへ戻る',
      },
      es: {
        label: 'DeepSeek Chat',
        qianwen: 'Tongyi Qianwen',
        loading: 'Abriendo el chat web…',
        restoring: 'Restaurando tu sesión…',
        failed: 'No se pudo cargar el chat web.',
        retry: 'Reintentar',
        reload: 'Recargar página',
        external: 'Abrir en el navegador del sistema',
        diag: 'Diagnóstico',
        copy: 'Copiar',
        close: 'Cerrar',
        unsupported: 'Los paneles de chat web necesitan la versión de escritorio.',
        authBlocked: 'Este inicio de sesión está bloqueado en el navegador integrado. Usa el correo o abre el sitio en el navegador del sistema.',
        backToLogin: 'Volver al inicio de sesión',
      },
      fr: {
        label: 'DeepSeek Chat',
        qianwen: 'Tongyi Qianwen',
        loading: 'Ouverture du chat web…',
        restoring: 'Restauration de votre session…',
        failed: 'Impossible de charger le chat web.',
        retry: 'Réessayer',
        reload: 'Recharger la page',
        external: 'Ouvrir dans le navigateur du système',
        diag: 'Diagnostic',
        copy: 'Copier',
        close: 'Fermer',
        unsupported: 'Les panneaux de chat web nécessitent l’application de bureau.',
        authBlocked: 'Cette connexion est bloquée dans le navigateur intégré. Connectez-vous par e-mail ou ouvrez le site dans le navigateur du système.',
        backToLogin: 'Retour à la connexion',
      },
      de: {
        label: 'DeepSeek Chat',
        qianwen: 'Tongyi Qianwen',
        loading: 'Web-Chat wird geöffnet…',
        restoring: 'Anmeldung wird wiederhergestellt…',
        failed: 'Der Web-Chat konnte nicht geladen werden.',
        retry: 'Erneut versuchen',
        reload: 'Seite neu laden',
        external: 'Im Systembrowser öffnen',
        diag: 'Diagnose',
        copy: 'Kopieren',
        close: 'Schließen',
        unsupported: 'Web-Chat-Panels benötigen die Desktop-App.',
        authBlocked: 'Diese Anmeldung wird im eingebetteten Browser blockiert. Nutzen Sie die E-Mail-Anmeldung oder öffnen Sie die Seite im Systembrowser.',
        backToLogin: 'Zurück zur Anmeldung',
      },
      ru: {
        label: 'DeepSeek Chat',
        qianwen: 'Tongyi Qianwen',
        loading: 'Открываем веб-чат…',
        restoring: 'Восстанавливаем вход…',
        failed: 'Не удалось загрузить веб-чат.',
        retry: 'Повторить',
        reload: 'Перезагрузить страницу',
        external: 'Открыть в системном браузере',
        diag: 'Диагностика',
        copy: 'Копировать',
        close: 'Закрыть',
        unsupported: 'Для панелей веб-чата нужна настольная версия.',
        authBlocked: 'Этот вход заблокирован во встроенном браузере. Войдите по почте или откройте сайт в системном браузере.',
        backToLogin: 'Назад ко входу',
      },
      pt: {
        label: 'DeepSeek Chat',
        qianwen: 'Tongyi Qianwen',
        loading: 'Abrindo o chat web…',
        restoring: 'Restaurando seu login…',
        failed: 'Não foi possível carregar o chat web.',
        retry: 'Tentar novamente',
        reload: 'Recarregar página',
        external: 'Abrir no navegador do sistema',
        diag: 'Diagnóstico',
        copy: 'Copiar',
        close: 'Fechar',
        unsupported: 'Os painéis de chat web precisam da versão desktop.',
        authBlocked: 'Este login é bloqueado no navegador integrado. Entre com e-mail ou abra o site no navegador do sistema.',
        backToLogin: 'Voltar ao login',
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
      '.dsc-alert{flex:none;display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:8px 12px;border-bottom:0.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary)}',
      '.dsc-alert-text{flex:1 1 260px;min-width:0}',
      '.dsc-alert-host{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.dsc-alert-actions{display:flex;align-items:center;gap:6px;margin-left:auto}',
      '.dsc-alert-btn{height:24px;padding:0 10px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}',
      '@media (hover:hover){.dsc-alert-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}}',
      '.dsc-alert-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
    ].join('')

    /** Monochrome speech bubble with a wave, for DeepSeek Chat. */
    function ChatGlyph({ size }) {
      return h('svg', {
        viewBox: '0 0 36 36',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block', flex: 'none' },
      },
      h('rect', { x: 6.5, y: 8.5, width: 23, height: 16.5, rx: 5.5 }),
      h('path', { d: 'M12 16.8c1.8-2 3.6-2 5.4 0s3.6 2 5.4 0' }))
    }

    /** Monochrome ring with a tail, for Tongyi Qianwen. */
    function QwenGlyph({ size }) {
      return h('svg', {
        viewBox: '0 0 36 36',
        width: size,
        height: size,
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 2,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block', flex: 'none' },
      },
      h('circle', { cx: 17.5, cy: 17, r: 9.5 }),
      h('path', { d: 'M23.5 23 29 28.5' }))
    }

    function makeIcon(site) {
      return function PanelIcon({ size }) {
        return site.icon === 'qwen'
          ? h(QwenGlyph, { size: size ?? 18 })
          : h(ChatGlyph, { size: size ?? 18 })
      }
    }

    /** Global panel body: one leased webview filling the main column. */
    function ChatPanel({ t, site }) {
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
      const [authHost, setAuthHost] = React.useState('')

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
        let offOpenRequested = null
        setPhase('loading')
        setReason('')
        setRevealed(false)
        setShowHint(false)
        setAuthHost('')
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
            const reservation = await bridge.acquire(site.storageKey)
            if (disposed) {
              void Promise.resolve(bridge.release(reservation.lease)).catch(() => {})
              return
            }
            lease = reservation.lease
            const saved = readSession(site)
            const startUrl = saved !== undefined && typeof saved.url === 'string' && isSiteUrl(site, saved.url)
              ? saved.url
              : site.url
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
                console.error('[' + site.logName + '] setting the guest user agent failed:', error)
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
            // Main denies every guest popup and hands the URL back here, so
            // open it in this panel instead of dropping the sign-in window.
            if (typeof bridge.onOpenRequested === 'function') {
              offOpenRequested = bridge.onOpenRequested(reservation.lease, (url) => {
                if (disposed || typeof url !== 'string') return
                try {
                  void Promise.resolve(view.loadURL(url)).catch(() => {})
                } catch (error) {
                  console.error('[' + site.logName + '] opening the requested page failed:', error)
                }
              })
            }
            const syncAuthHost = () => {
              try {
                setAuthHost(blockedAuthHost(String(view.getURL())))
              } catch (error) {}
            }
            view.addEventListener('did-navigate-in-page', syncAuthHost)
            view.style.visibility = 'hidden'
            let visible = false
            const reveal = () => {
              if (visible || disposed) return
              visible = true
              try { view.style.visibility = '' } catch (error) {}
              setRevealed(true)
            }
            let restoreOutcome = 'none'
            let reloadedOnce = false
            const run = (code) => Promise.resolve(view.executeJavaScript(code))
            const atSite = () => {
              try {
                return typeof view.getURL === 'function' && isSiteUrl(site, String(view.getURL()))
              } catch (error) {
                return false
              }
            }
            const chatSurface = "(() => !!document.querySelector('textarea') || !!document.querySelector('[contenteditable=\"true\"]'))()"
            const pollChat = (tries, limit) => {
              if (disposed || visible) return
              if (site.waitForChat === false) { reveal(); return }
              if (tries >= limit) {
                if (restoreOutcome === 'restored' && !reloadedOnce) {
                  reloadedOnce = true
                  try { view.reload() } catch (error) { console.error('[' + site.logName + '] reload after restore failed:', error) }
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
              // Only ever capture the site's own origin. A sign-in redirect can
              // park the guest on an identity provider, and storing that page's
              // cookies would both lose the site's session and hand another
              // origin's cookies back to the site on the next restore.
              if (!atSite()) return
              run(SNAPSHOT_SCRIPT).then((raw) => {
                if (disposed || typeof raw !== 'string' || raw === '') return
                try {
                  const parsed = JSON.parse(raw)
                  if (site.requireToken && parsed.hasToken !== true) {
                    setHostNote('restore: ' + restoreOutcome + ' | token: no | snapshot: skipped')
                    return
                  }
                  try {
                    const current = String(view.getURL())
                    if (isSiteUrl(site, current)) parsed.url = current
                  } catch (error) {}
                  writeSession(site, parsed)
                  setHostNote('restore: ' + restoreOutcome + ' | token: yes | snapshot: saved(' + Object.keys(parsed.storage ?? {}).length + ')')
                  pollChat(0, 40)
                } catch (error) {
                  console.error('[' + site.logName + '] parsing the session snapshot failed:', error)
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
              syncAuthHost()
              if (restoreOutcome !== 'pending' || typeof view.executeJavaScript !== 'function' || !atSite()) return
              restoreOutcome = 'sent'
              run(restoreScript(site, session)).then((outcome) => {
                if (disposed) return
                restoreOutcome = String(outcome)
                setHostNote('restore: ' + restoreOutcome + ' | snapshot: ' + Object.keys(session.storage ?? {}).length + ' keys')
                if (outcome !== 'restored') { reveal(); return }
                pollChat(0, 10)
              }).catch(() => { restoreOutcome = 'failed'; reveal() })
            })
            view.addEventListener('did-stop-loading', () => {
              if (disposed) return
              let current = ''
              try { current = String(view.getURL()) } catch (error) {}
              if (!current.startsWith('http')) return
              syncAuthHost()
              if (restoreOutcome === 'pending') {
                restoreOutcome = 'failed'
                reveal()
              }
              saveSnapshot()
              run(DIAGNOSTIC_SCRIPT).then((text) => {
                if (!disposed && typeof text === 'string') setDiag(text)
              }).catch(() => {})
              if (restoreOutcome === 'none' || restoreOutcome === 'failed' || restoreOutcome === 'unchanged') reveal()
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
          if (offOpenRequested !== null) {
            try { offOpenRequested() } catch (error) {}
            offOpenRequested = null
          }
          release()
        }
      }, [attempt, site.id])

      const reload = () => {
        const view = viewRef.current
        if (view !== null && typeof view.reload === 'function') view.reload()
        else setAttempt(n => n + 1)
      }
      const openExternal = () => {
        let target = site.url
        const view = viewRef.current
        if (view !== null && typeof view.getURL === 'function') {
          try {
            const current = String(view.getURL())
            if (isSiteUrl(site, current)) target = current
          } catch (error) {}
        }
        window.open(target, '_blank')
      }
      const backToLogin = () => {
        const view = viewRef.current
        if (view !== null && typeof view.loadURL === 'function') {
          try { void Promise.resolve(view.loadURL(site.url)).catch(() => {}) } catch (error) {}
        } else {
          setAttempt(n => n + 1)
        }
      }
      const title = t(site.labelKey)
      return h('section', { className: 'dsc-panel', 'aria-label': title },
        h('style', null, CSS),
        h('div', { className: 'dsc-bar' },
          h('span', { className: 'dsc-bar-title' }, title),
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
        authHost === '' ? null : h('div', { className: 'dsc-alert', role: 'status' },
          h('span', { className: 'dsc-alert-text' }, t('authBlocked')),
          h('code', { className: 'dsc-alert-host' }, authHost),
          h('div', { className: 'dsc-alert-actions' },
            h('button', { type: 'button', className: 'dsc-alert-btn', onClick: backToLogin }, t('backToLogin')),
            h('button', { type: 'button', className: 'dsc-alert-btn', onClick: openExternal }, t('external')))),
        h('div', {
          className: 'dsc-host',
          ref: hostRef,
          'aria-busy': !revealed && phase !== 'failed' && phase !== 'unsupported',
          style: revealed ? undefined : { visibility: 'hidden', opacity: 0 },
        }),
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
          ? h('div', { className: 'dsc-note', role: 'status', 'aria-live': 'polite' },
            h('span', { className: 'dsc-spin', 'aria-hidden': 'true' }), h('span', null, t('restoring')))
          : null,
        phase === 'unsupported' ? h('div', { className: 'dsc-note', role: 'status' }, t('unsupported')) : null,
        phase === 'failed'
          ? h('div', { className: 'dsc-note', role: 'alert' },
            h('span', null, t('failed')),
            reason === '' ? null : h('span', { className: 'dsc-reason' }, reason),
            h('button', { type: 'button', className: 'dsc-retry', onClick: () => { setAttempt(n => n + 1) } }, t('retry')))
          : null)
    }

    function makePanel(site) {
      return function SitePanel(props) {
        return h(ChatPanel, { ...props, site })
      }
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
          window.localStorage.removeItem('dsh-chatgpt-panel.session.v1')
        } catch (error) {
          console.error('[deepseek-chat] removing an old sign-in snapshot failed:', error)
        }
        ctx.effect(() => ctx.locale.register(NS, COPY), 'deepseek-chat: copy')
        for (const site of SITES) {
          ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
            name: 'main',
            key: site.id,
            locale: NS,
          }, makePanel(site))), 'deepseek-chat: ' + site.id + ' main panel')
          ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist',
            id: site.id,
            order: site.order,
            locale: NS,
            label: () => t(site.labelKey),
          }, makeIcon(site))), 'deepseek-chat: ' + site.id + ' sidebar icon')
        }
      },
    }
  },
})
