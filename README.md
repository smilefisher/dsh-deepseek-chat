# dsh-deepseek-chat-panel

DeepSeek Chat and Tongyi Qianwen as two panel entries inside DeepSeek Harness. Each site opens in its own dedicated webview in the main column, with its own sidebar icon, browser partition and sign-in snapshot.

## What it adds

- Two icons in the left Sidebar's panel list: `DeepSeek Chat` and `Tongyi Qianwen`, next to the built-in *Plugins* and *Schedules* entries (the list's fixed *More* row stays last).
- Selecting an entry replaces the conversation column with that site in a **dedicated webview**:
  - **DeepSeek Chat** — `https://chat.deepseek.com`, with its conversation list beside the selected chat.
  - **Tongyi Qianwen** — `https://www.qianwen.com`, signed in with an Alibaba Cloud account.
- A slim title bar above the page keeps the window draggable and carries Reload, Diagnostics and Open-in-system-browser.
- The DSH sidebar stays exactly as it is. Switching to another panel releases the page; coming back reloads it, but the site's browser partition is reused for as long as DSH runs, so you stay signed in.

Nothing is added to the message composer or to DSH's conversation rows.

## Requirements

- **DSH Desktop** (Electron). The webview comes from the Desktop preload's browser bridge and the Desktop main process keeps its sandbox, navigation and permission policy. On the Web profile the panel shows an explanatory note instead.
- No configuration and no build step.

## Install

1. Clone this repository.
2. In DSH Desktop, open the **Plugins** page and use **Add plugin** to install this directory.
3. Restart DSH. Both panel icons appear in the sidebar panel list.

## Use

1. Click `DeepSeek Chat` or `Tongyi Qianwen` in the left Sidebar.
2. Sign in the first time. On later DSH starts the plugin restores the site's `localStorage`, `sessionStorage` and readable cookies from its snapshot before the page boots.
3. Use the site's own conversation list to pick a chat. The plugin remembers the page you were on and reopens it next time.
4. Switch back to a DSH conversation or the other panel whenever you like; the site reloads when you return, with its sign-in intact for as long as DSH runs.

## Limitations

- Desktop only, as above.
- Each site has its own browser partition (reused while DSH runs) and its own snapshot key: `dsh-deepseek-chat-panel.session.v2` for DeepSeek and `dsh-qianwen-panel.session.v1` for Qianwen. Snapshots are stored **in plain text** in this app window's storage; anyone who can read that storage can read the session. Delete a key to force a fresh sign-in.
- The Desktop app creates the guest partition per run and keeps it in memory, so the browser session itself does not survive a restart; the snapshot is what keeps you signed in. Truly HttpOnly cookies cannot be read by page JavaScript, so a site that relies on them may require a fresh sign-in after a DSH restart.
- **Sign-in with Google, Apple or Microsoft is blocked inside the panel.** Those providers refuse embedded browsers and answer with 「this browser or app may not be secure」. The plugin does not try to get around that check. When the page lands on one of them, the panel shows a banner with *Back to sign-in* and *Open in system browser*. An account whose only sign-in method is one of those providers has to be used in a normal browser, or be given a password first.
- The page keeps its own "dismissed the environment warning" flag in `localStorage`, so dismissing 「使用环境异常」 once is also carried across restarts by the same snapshot.
- DeepSeek may show 「使用环境异常」 (unusual environment) because its web client flags the embedded Electron browser. This plugin sets a plain Chromium user agent on its guests (the `Electron/` and app product tokens removed, every platform token kept). If a site still flags the environment, dismiss it and keep chatting, or use a normal browser.
- The plugin reads nothing from and proxies nothing to the pages: it opens fixed URLs in guests the Desktop app owns.
- This is not an official DeepSeek or Alibaba Cloud client; use the pages under their terms.

## How it works

`cordis.patch.yml` inserts the `deepseek-chat` row; `index.js` is the empty Host half; `client.js` is the browser half. It registers, for each site in `SITES`, a `main` slot keyed by the site id and a `sidebar.panellist` entry with its order. A mounted panel requests a guest lease from `dshDesktop.browser.acquire(storageKey)`, creates a `<webview>` with that lease and partition inside its own panel host, and loads the site on `dom-ready`; unmounting releases the lease. The partition is keyed by the site's storage identity, so it is reused for as long as DSH runs. Guest popups are denied by the Desktop main process and handed back through `dshDesktop.browser.onOpenRequested`, which opens them in the same webview. Localized metadata lives in `locale/*.json`; `icon.svg` is the plugin icon.

## License

MIT

---

# 中文说明

把 DeepSeek Chat 和通义千问网页版作为 DSH 的两个面板入口：主区域里会用各自的独立 webview 打开对应站点，每个站点有自己的侧栏图标、浏览器分区和登录快照。

## 它加了什么

- 左侧栏面板列表里多两个图标：`DeepSeek Chat` 和 `通义千问`，和内置的「插件」「自动化任务」放在一起（列表末尾固定的「更多」仍在最后）。
- 选中对应入口，主区域换成该站点的**独立 webview**：
  - **DeepSeek Chat** — `https://chat.deepseek.com`，会话历史 + 所选会话聊天。
  - **通义千问** — `https://www.qianwen.com`，用阿里云账号登录。
- 页面顶部有一条细标题栏（窗口拖拽、重新加载、诊断、在系统浏览器打开）。
- DSH 左侧栏保持原样。切到别的面板会释放当前页面，回来时会重新加载；但站点的浏览器分区在 DSH 运行期间复用，所以登录状态还在。

输入框和 DSH 的对话区不加任何东西。

## 安装

1. 克隆本仓库。
2. 在 DSH Desktop 打开 **插件** 页面，用 **添加插件** 选择这个目录。
3. 重启 DSH，侧栏面板列表里出现两个图标。

## 使用

1. 点左侧栏的 `DeepSeek Chat` 或 `通义千问` 图标。
2. 第一次按网页提示登录。之后每次 DSH 启动，插件会在页面脚本启动前把站点的 `localStorage`、`sessionStorage` 和可读 cookie 从快照写回。
3. 用站点自己的会话列表切换历史会话。插件会记住最后停留的页面，下次直接打开。
4. 随时可以切回 DSH 会话或另一个面板；回来时站点会重新加载，但只要 DSH 没关，登录状态就还在。

## 限制

- 只支持桌面版（Web 版面板会显示说明文字）。
- 每个站点有自己的浏览器分区（DSH 运行期间复用）和快照键：DeepSeek 用 `dsh-deepseek-chat-panel.session.v2`，通义千问用 `dsh-qianwen-panel.session.v1`。快照以**明文**存在本应用窗口的存储里，能读到该存储就能读到会话；删掉对应键会要求重新登录。
- 桌面端的访客分区是内存分区，每次运行新建，所以会话本身不跨重启；靠快照保持登录。真正的 HttpOnly cookie 页面脚本读不到，因此依赖这类 cookie 的站点在 DSH 重启后可能需要重新登录一次。
- **面板内无法用 Google / Apple / 微软账号登录。** 这些身份提供方会拒绝内嵌浏览器，页面会显示「此浏览器或应用可能不安全」；插件不会去绕过这个检查。页面跳到这些提供方时，面板顶部会出现提示条，提供「返回登录页」和「在系统浏览器打开」。如果账号只能用该提供方登录，请在普通浏览器里使用，或先给账号设置一个密码。
- 网页自己会把「已关闭环境异常提示」记在 `localStorage` 里，快照会一起带上。
- DeepSeek 可能提示「使用环境异常」：插件给访客设置了普通 Chromium 的 UA（去掉 `Electron/` 和产品名标记）；若仍被判定环境异常，关掉提示继续用，或改用普通浏览器。
- 插件不读取、不代理页面内容，只在桌面端提供的隔离访客里打开固定地址。
- 不是 DeepSeek / 阿里云官方客户端，使用时请遵守各自的服务条款。

## 许可证

MIT
