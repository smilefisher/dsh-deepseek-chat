# dsh-deepseek-chat-panel

Open [DeepSeek's web chat](https://chat.deepseek.com) beside the current session, inside DeepSeek Harness's right Sidebar browser.

DeepSeek's site refuses to be framed (WAF / frame policy), so this plugin does **not** embed an iframe. It reuses the shipped right-Sidebar Browser tab — the same sandboxed Electron `webview` DSH uses for any web page — and only adds the entry points.

## What it adds

- **Sidebar foot row** above *Settings*, labelled `DeepSeek Chat`. Always visible; it needs a selected session and stays disabled otherwise.
- Clicking opens `https://chat.deepseek.com/` in the right Sidebar Browser and switches that panel to its **fullscreen presentation**, so DeepSeek's own conversation list and chat box fill the window. The list collapses from DeepSeek's own interface.
- It also collapses the DSH sidebar, so the chat panel owns the window.
- Clicking again reopens the same tab instead of stacking webviews.
- Nothing is added to the composer or to DSH's conversation view: the page keeps its own layout and controls.

## Requirements

- **DSH Desktop** (Electron). The Web profile disables the sidebar Browser by default; there the entry points render as unavailable.
- No configuration and no build step.

## Install

1. Clone this repository.
2. In DSH Desktop, open the **Plugins** page and use **Add plugin** to install this directory.
3. Restart DSH (or reload the window). The entry points appear as described above.

## Use

1. Select a session.
2. Click `DeepSeek Chat` above *Settings* in the sidebar foot.
3. The panel opens fullscreen on `chat.deepseek.com`: sign in the first time, then use DeepSeek's own conversation list and chat box.
4. Collapse the panel with its own control to return to the DSH conversation; clicking the entry again brings the same tab back.

## Limitations

- Desktop only, as above.
- Sign-in state lives in the sandboxed Browser partition and does not survive an app restart, so you may need to sign in again after restarting DSH.
- The DeepSeek page itself starts a new web chat on load; its history belongs to your DeepSeek account, not to this plugin or to DSH.
- The plugin reads nothing from and proxies nothing to the page: it opens a fixed URL.
- DeepSeek may show 「使用环境异常」 (unusual environment) because its web client flags the Electron `webview`. A DSH plugin cannot change that: Host plugins run in a separate Node process without Electron access, and the Client has no API for a guest's user agent, so the embedded browser keeps Electron's user agent. Dismiss the notice to keep chatting, or press the Browser tab's open-in-system-browser control for a normal browser environment (no notice, and sign-in persists there).
- Web-profile entry points stay disabled because a cross-origin frame would be refused by the site.

## How it works

A single bundle: `cordis.patch.yml` inserts the `deepseek-chat` row, `index.js` is the empty Host half, and `client.js` is the browser half. It registers one seat, `sidebar.footer.action`, and on click calls `ctx.sidebarRight.openTab('browser', { params: { url } })` followed by `ctx.layout.openRightbar(false, true)`. Localized metadata lives in `locale/*.json`; `icon.svg` is the plugin icon.

## License

MIT

---

# 中文说明

把 DeepSeek 网页版对话贴到 DeepSeek Harness 旁边。

DeepSeek 站点会拒绝被 iframe 嵌入,所以本插件不自己做网页容器,而是复用 DSH 自带的右栏浏览器(桌面版的 Electron `webview`),只增加入口。

## 入口

- **左侧栏底部、Settings 上方**的一行 `DeepSeek Chat`:始终可见;需要先选中会话,否则置灰。
- 点击后在当前会话的右侧栏打开 `https://chat.deepseek.com/`,并把该面板切换成**全屏展示**——DeepSeek 自己的会话列表和聊天框就占满主区域,列表可以用网页自己的界面收起。
- 同时把 DSH 左侧栏收起,整个窗口让给聊天面板。
- 再次点击会回到已经打开的那个标签,不会叠加新的 webview。
- 不再往输入框工具行或 DSH 的对话界面里插入任何入口,页面保持它自己的布局和操作。

## 安装

1. 克隆本仓库。
2. 在 DSH Desktop 打开 **插件** 页面,用 **添加插件** 选择这个目录安装。
3. 重启 DSH(或刷新窗口)。

## 限制

- 只支持桌面版;Web 版内置浏览器默认关闭,入口显示不可用。
- 登录状态保存在内置浏览器的沙箱分区里,应用重启后可能需要重新登录。
- 网页本身每次加载都是新对话,历史在你的 DeepSeek 账号里。
- 插件不读取、不代理页面内容,只打开固定地址。
- DeepSeek 可能提示「使用环境异常」:它的网页端会识别 Electron `webview`。插件无法改变这一点——Host 插件跑在独立的 Node 子进程里,拿不到 Electron 的 `app`/`webContents`;客户端也没有修改访客 UA 的接口,所以内置浏览器始终使用 Electron 的 UA。可以关掉该提示继续对话,或用该标签工具栏的「在系统浏览器打开」,那边是正常浏览器环境(没有提示,且登录态持久)。

## 许可证

MIT
