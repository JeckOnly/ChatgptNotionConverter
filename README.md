# ChatgptNotionConverter

**Copy for Notion · ChatGPT** 是一款将 ChatGPT 回答复制到 Notion 的 Chrome 扩展。

在 Chrome 的 ChatGPT 回答下方复制当前回答，然后在 Notion 的空白正文段落里普通粘贴。插件在本机运行，无需注册账号、配置密钥、启动服务或安装开发依赖。

## 安装

1. 打开 Chrome 的 `chrome://extensions/`，开启「开发者模式」。
2. 点击「加载已解压的扩展程序」，选择本项目的 [extension](extension/) 文件夹。如果拿到的是 [Copy-for-Notion.zip](Copy-for-Notion.zip)，先解压，选择直接包含 `manifest.json` 的目录。
3. 刷新已打开的 [ChatGPT](https://chatgpt.com/) 标签页。等待回答结束，在回答操作栏点击 **Copy for Notion**。窄窗口下按钮显示 **Notion**。
4. 切到 Notion 的空白正文段落，按 ⌘V 或 Ctrl+V。不要预先进入代码块或数据库单元格。

加载后请保留插件目录。更新时在扩展管理页点「重新加载」，再刷新 ChatGPT。[Chrome 官方安装说明](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)

## 复制选项

| 选项 | 建议用途 |
|---|---|
| Copy for Notion | 默认写入一份 Markdown 纯文本。适合混合表格、数学公式和 Mermaid 的回答。特殊起始编号用行内代码保护。 |
| 复制标准 Markdown | 其他 Markdown 编辑器。表格和删除线使用扩展语法。 |
| 复制富文本 HTML | 保留 HTML 结构和字面标点，同时写入 Markdown 备份。Notion 若选择 HTML，公式以 TeX 代码显示。 |
| 复制纯文本 | 保留可读文本、网址、代码正文与公式源表达式，移除多数排版标记。 |
| 保存为 Markdown 文件 | 下载本地文件，用于对照内容、保留长代码和排查粘贴差异。 |

其余选项在主按钮旁的下拉菜单中。普通复制不会向正文添加插件的说明。缺失内容没有可读替代时会在对应位置留下明确的占位提示。出现「请核对」时，可按提示另存文件或静态图。

## 异常处理

- **图表显示为文本**　有源码时会输出标注 mermaid 的代码块。若 Notion 没有自动识别，请在代码块的语言菜单选 Mermaid 并切换预览。如果连代码块都没有，先创建代码块，只放入围栏内的源码。
- **图表没有源码**　插件优先读取现有源码，找不到时尝试打开图表的 Show source，再切回 Preview。页面拒绝自动操作时，手动打开 Show source 后重试。若仍失败，可尝试提示中的 PNG 下载或使用图表原生 Download image。插件不会从图形猜测语法。
- **公式、引用或图片不完整**　公式需要 TeX 注释或等价属性。引用只关联页面明确给出的链接。图片优先保留可用网址，受限图片不会主动下载。跨域画布、缺失或受限的组件可能只能保留说明。图片下载与整条回答复制分开处理。
- **未出现按钮**　确认地址是 `https://chatgpt.com/` 下的页面，扩展有该站点的访问权限，且回答已结束。若界面改版，请先核对 [page.js](extension/page.js) 的定位规则。
- **保真边界**　Notion 可能重排标题、列表、复杂表格或删除代码行尾空格。插件能确认剪贴板写入，无法获知 Notion 最终如何粘贴。没有公开源数据时不能保证恢复模型原始字节。

## 数据与权限

Manifest V3 仅在 ChatGPT 主站顶层页面运行，申请 `clipboardWrite`。不读取剪贴板、会话凭证、私有 React 状态或历史接口，不调用外部服务，不保存对话记录。复制和下载均由用户主动触发。Notion 接收粘贴内容后可能访问外部图片或链接。分发前请核对适用的服务条款，详见 [可行性、实测及参考仓库](FEASIBILITY.md)。

## 开发与测试

运行时代码按页面定位与图表交互、结构化内容、序列化与剪贴板、界面四部分依次加载。只有开发测试需要 Node.js 和 npm。本次验证使用 Node.js 18.20.8、Playwright 1.56.1、Chromium 141，真实粘贴对照使用 macOS Chrome 159 和 Notion 网页版。

```sh
npm ci
npm run browser:install
npm run test:all
npm run package
```

浏览器安装脚本使用 macOS / Linux 的环境变量语法。打包需要 zip、unzip。项目本身没有构建步骤，直接修改 extension 即可。打包白名单取自 manifest，测试、依赖和报告不进入 ZIP。

- `npm test` 运行 32 项转换、异常和页面定位测试。
- `npm run test:browser` 以临时 Chromium 配置加载真实扩展，拦截所有请求并返回合成的 ChatGPT 页面，验证菜单、剪贴板、原位切换图表、PNG 与 Markdown 下载、动态更新、错误处理和域名隔离。测试不登录用户账号。可用 `EXTENSION_DIR` 指向已解压的安装包复测。
- [粘贴实验页](paste-lab.html) 可在 Chrome 本地打开。12 组样本用于复现 Notion 的格式选择和降级。实测记录在 [FEASIBILITY.md](FEASIBILITY.md)。扩展自动化测试和真实网站观察分开进行，尚未在登录中的 ChatGPT 页面安装扩展并直连完成一轮复制粘贴。
