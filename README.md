# dsh-deepseek-chat-panel

DeepSeek's web chat as a panel inside DeepSeek Harness: its conversation list on the left, the selected chat on the right, in the main column.

## What it adds

- One icon in the left Sidebar's panel list, labelled `DeepSeek Chat`, next to the built-in *Plugins* and *Schedules* entries (the list's fixed *More* row stays last).
- Selecting it replaces the conversation column with `https://chat.deepseek.com` in a **dedicated webview**, so DeepSeek's own two-column layout is what you get: the conversation history column (collapsible from the site's own control) and the selected conversation's chat.
- A slim title bar above the page keeps the window draggable (the panel replaces DSH's own drag row) and carries Reload and Open-in-system-browser.
- The DSH sidebar stays exactly as it is; switching back to a conversation or another panel returns the main column and releases the webview.

Nothing is added to the message composer or to DSH's conversation rows.

## Requirements

- **DSH Desktop** (Electron). The webview comes from the Desktop preload's browser bridge and the Desktop main process keeps its sandbox, navigation and permission policy. On the Web profile the panel shows an explanatory note instead.
- No configuration and no build step.

## Install

1. Clone this repository.
2. In DSH Desktop, open the **Plugins** page and use **Add plugin** to install this directory.
3. Restart DSH. The panel icon appears in the sidebar panel list.

## Use

1. Click the `DeepSeek Chat` icon in the left Sidebar.
2. Sign in the first time; the snapshot keeps you signed in on later DSH starts. The snapshot is written as the site's document commits — before its scripts boot — so most opens take a single page load; only when the page already started does it reload once. While that happens the guest stays hidden behind a "Restoring your sign-in…" note.
3. Use DeepSeek's conversation list to pick an earlier chat, and its own control to collapse the list. The plugin remembers the page you were on and reopens it next time.
4. Switch back to a DSH conversation (or another panel) to leave; the panel reloads the site the next time you open it.

## Limitations

- Desktop only, as above.
- The guest lives only while the panel is selected, so leaving and returning reloads the page.
- The Desktop app creates the guest partition per run and keeps it in memory, so the browser session itself does not survive a restart. The plugin therefore keeps a **sign-in snapshot**: the guest's `localStorage` (which holds the site's `userToken`) and readable cookies are saved into this app window's storage and written back when the site loads again, then the page reloads once so the restored token is picked up. That normally means signing in once. The snapshot is stored **in plain text** under `dsh-deepseek-chat-panel.session.v2`; anyone who can read that storage can read the session. Delete that key to force a fresh sign-in.
- The page keeps its own "dismissed the environment warning" flag in `localStorage`, so dismissing 「使用环境异常」 once is also carried across restarts by the same snapshot.
- DeepSeek may show 「使用环境异常」 (unusual environment) because its web client flags the embedded Electron browser. This plugin owns its guest, so it sets a plain Chromium user agent on it (the `Electron/` and app product tokens removed, every platform token kept). That normally removes the notice; if DeepSeek still flags the environment, dismiss it and keep chatting, or use a normal browser.
- The plugin reads nothing from and proxies nothing to the page: it opens a fixed URL in a guest the Desktop app owns.
- This is not an official DeepSeek client; use the page under DeepSeek's terms.

## How it works

`cordis.patch.yml` inserts the `deepseek-chat` row; `index.js` is the empty Host half; `client.js` is the browser half. It registers two slots — `main` (key `deepseek-chat`) and `sidebar.panellist` (id `deepseek-chat`, order 20) — and, when the panel mounts, requests a guest lease from `dshDesktop.browser.acquire()`, creates a `<webview>` with that lease and partition, and loads `chat.deepseek.com` on `dom-ready`. Unmounting removes the guest and releases the lease. Localized metadata lives in `locale/*.json`; `icon.svg` is the plugin icon.

## License

MIT

---

# 中文说明

把 DeepSeek 网页版作为 DSH 的一个面板:主区域里左边是它的会话历史、右边是所选会话的聊天。

## 它加了什么

- 左侧栏面板列表里多一个图标 `DeepSeek Chat`,和内置的「插件」「自动化任务」放在一起(列表末尾固定的「更多」仍在最后)。
- 选中它,主区域(DSH 对话那一列)换成 `https://chat.deepseek.com` 的**独立 webview**——就是 DeepSeek 自己的两列布局:会话历史列(用它自己的按钮收起)+ 所选会话的聊天。
- 页面顶部有一条细标题栏:它让窗口可以继续拖动(面板顶掉了 DSH 原来的拖拽行),右侧有重新加载和在系统浏览器打开两个按钮。
- DSH 左侧栏保持原样;切回会话或别的面板就释放 webview、恢复主区域。

输入框和 DSH 的对话区不加任何东西。

## 安装

1. 克隆本仓库。
2. 在 DSH Desktop 打开 **插件** 页面,用 **添加插件** 选择这个目录。
3. 重启 DSH,侧栏面板列表里出现图标。

## 使用

1. 点左侧栏的 `DeepSeek Chat` 图标。
2. 第一次按网页提示登录;之后的 DSH 重启会沿用快照,通常不必再登录。快照在**页面文档提交时**(脚本还没跑起来)就写回去,所以多数情况只加载一次;只有页面已经先启动、没吃到令牌时才补一次重载。这期间访客页面是隐藏的,只显示一行「正在恢复登录状态…」。
3. 用 DeepSeek 自己的会话列表切换历史会话,用它的按钮收起列表。插件会记住你最后停留的页面,下次直接打开它。
4. 切回 DSH 会话或其他面板即可离开;下次打开会重新加载网页。

## 限制

- 只支持桌面版(Web 版面板会显示说明文字)。
- webview 只在面板选中时存在,离开再回来会重新加载页面。
- 浏览器分区是内存分区(桌面端每次运行新建),所以浏览器会话本身不跨重启。插件为此保存**登录态快照**:把访客页面的 `localStorage`(站点的 `userToken` 就在里面)和可读 cookie 存到本应用窗口的存储里,下次加载时写回并自动重载一次,让恢复的令牌生效。通常登录一次即可。快照以**明文**存在 `dsh-deepseek-chat-panel.session.v2`;能读到该存储就能读到会话,删掉这个键就会要求重新登录。
- 网页自己会把「已关闭环境异常提示」记在 `localStorage` 里,所以只要关过一次那条提示,快照也会把它一起带过去,重启后不再重复出现。
- DeepSeek 可能提示「使用环境异常」:网页端会识别内嵌的 Electron 浏览器。这个 webview 由本插件创建,所以会给它设置一个普通 Chromium 的 UA(去掉 `Electron/` 和产品名标记,保留真实的平台与内核标记),通常可以消除该提示;若仍被判定环境异常,关掉提示继续用,或改用普通浏览器。
- 插件不读取、不代理页面内容,只在桌面端提供的隔离访客里打开固定地址。
- 不是 DeepSeek 官方客户端,使用时请遵守 DeepSeek 的服务条款。

## 许可证

MIT
