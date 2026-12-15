# ChatGPT → Notion 可行性与验证记录

2026-12-15 · macOS 15.3.1 · Chrome 159.0.8154.59 · Notion 网页版

**结论**　可实现本地单条复制。默认推荐把包含公式的回答以 Markdown 写入 `text/plain`。HTML 能保护部分字面值，但同时写两种格式会影响 Notion 的选择。建议提供明确的复制选项。能保证的是插件输出及降级提示，粘贴后能否逐字符保留还取决于目标编辑器。

## 实页观察

在已打开的 ChatGPT 网页检查了渲染结构，没有把私人会话保存为测试数据。

- 这组页面有 `[data-turn-key]`、`[data-markdown-text-style="assistant-message"]` 和 `.turn-action-controls`。同一轮里有用户和助手两组操作，需排除用户栏。旧的 `[data-message-author-role]` 在抽查的四轮均未命中。长对话会卸载旧节点，复制时应重新确认目标。
- 普通代码的语言在 `[data-code-block][data-language]`。四个代码区里有一个没有 `pre`。用户写的 CSS、SVG 和 HTML 示例必须保留，渲染出来的工具栏和样式才应清除。
- 一张图的 `[data-chatgpt-mermaid-preview]` 下有 SVG，未见源属性或代码节点。点击 Diagram options → Show source 后出现 `[data-code-block][data-language="mermaid"] code`，无 `pre`。该节点可读到 6 行 Mermaid，未混入 SVG 和样式。Preview 能切回图表。菜单还提供 Copy as code、Copy as image 和 Download image。本次自动化环境未从原生复制按钮读回可验证结果，因此不能依赖先点击原生复制、再读系统剪贴板的做法。源码视图也无法证明模型原始字节未经过网页处理。
- 两个回答的 8 个 `a[data-testid="chatgpt-citation"]` 均带 HTTPS 目标。保留链接位置及查询参数。聚合引用不一定在 DOM 暴露所有 URL，不能按顺序猜测对应关系。[ChatGPT 搜索说明](https://help.openai.com/en/articles/9237897-searching-the-web-with-chatgpt)也区分引用和相关链接。
- 该会话没有真实公式样本。KaTeX 的[源码](https://github.com/KaTeX/KaTeX/blob/main/src/buildMathML.ts)会把输入写入 MathML 的 `annotation[encoding="application/x-tex"]`。先识别外层独立公式，再识别行内公式，整棵公式只消费一次。只有渲染文本时无法保证恢复原始宏。Notion 使用 [KaTeX 支持的语法子集](https://www.notion.com/help/math-equations)。

## 实际粘贴结果

在新建的私人临时页空白正文逐组普通粘贴，检查编辑器中的块类型、语言菜单、图表、公式注释和文本。每组测试后撤销，最后将临时页移至垃圾箱。使用合成内容，未把真实会话粘到 Notion。可用 [paste-lab.html](paste-lab.html) 复测。01 和 02 另经测试页的 ClipboardItem 实际写入后再粘贴复核。

| 样本 | 观察 |
|---|---|
| 01 双格式 | 标题为 HTML-01。二级标题、粗斜体、删除线、含查询参数的链接、嵌套列表、引用、2×2 表格、Python 和 Mermaid 语言均识别。图可预览。美元符号包围的公式仍是文本。 |
| 02 仅 Markdown | 标题为 MD-02。上述结构及图表保留。两个行内公式和一个独立分式均可渲染，三个公式的 TeX 注释与样本一致。 |
| 03、04 | 单独的 mermaid 围栏生成可预览图表。一行内两个单美元定界的公式均被解析。 |
| 05 | 四级标题、表格内公式及转义竖线有效。反斜杠圆括号和方括号保留为字面文本。独占一段的双美元公式生成公式块。19、20 变为 1、2。 |
| 06、07 | 简化的 KaTeX 双层 HTML 在这两个样本里产生重复文本，未生成原生公式。 |
| 08 | 五、六级标题均变为四级。反斜杠转义星号、美元符号的结果不可靠。四反引号围栏保留了内部三反引号、制表符、空行以及字面 SVG，行尾两空格消失。 |
| 09、10 | 转义序号句点留下了反斜杠。无语言标记的 HTML 代码块显示为 Plain Text，忽略了备用 Markdown 中的 Mermaid 语言。 |
| 11、12 | 用 HTML 普通段落或 Markdown 行内代码保护序号均保住 19、20，代价是失去自动编号。HTML 保留了星号字面值，但代码行尾空格仍丢失。 |

这些是单一环境的观察。Notion 桌面版、其他系统、已有代码块、数据库单元格、超长回答、鉴权图片未验证。[ClipboardItem](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/write) 允许同一条目提供多个表示，接收方决定读取哪一种。[Markdown 文件导入](https://www.notion.com/help/import-data-into-notion)和粘贴是不同入口。[Notion 的 Mermaid 说明](https://www.notion.com/releases/2021-12-23)确认可在代码块语言菜单选 Mermaid，再选预览或分栏。

## 参考项目核查

按 GitHub 默认分支最后提交的 UTC 日期记录。以下仓库核查时均公开、未归档。链接指向核查版本。检查了代码、声明和仓库元数据，未安装这些第三方扩展。发布日期和提交记录不能证明它们与当前网页完全兼容。

| 仓库及提交 | 最近提交 | 许可与适用范围 |
|---|---|---|
| [iniceice88/chatgpt-plugin](https://github.com/iniceice88/chatgpt-plugin/tree/1b03a494330ed2c0fb8c5e2ca02f5a13aca556db) | 2026-10-29 | 仅一次提交。mermaid-source.js 先取属性，再在 MAIN 环境查组件的 clipboardContent 或 content。未见项目许可，vendor 的 MIT 只覆盖第三方库。 |
| [yesooner/chatgpt-conversation-export-extension](https://github.com/yesooner/chatgpt-conversation-export-extension/tree/786e3f88620b6c70283a981b7ef994b48df90d5f) | 2026-10-21 | MIT。会话数据和调试器辅助整段导出。源码版本 2.0.4，最近 Release 为 2.0.2。单条复制不需要这些权限。 |
| [lrq3000/chatgpt-thread-exporter](https://github.com/lrq3000/chatgpt-thread-exporter/tree/07ae8afd10cabe682d0104ed6b5bc82e10d68142) | 2026-10-08 | MIT，v0.1.8。区分新 DOM、会话数据和多来源映射，DOM 降级会丢部分引用关系。 |
| [otaliptus/chatgpt-markdown-exporter](https://github.com/otaliptus/chatgpt-markdown-exporter/tree/1ae745a600c698949b0a1ad764c81d8737d2aee1) | 2026-09-27 | MIT，v1.2.0。可参考数学注释提取。依赖 article 和旧角色标记的定位逻辑需复测。 |
| [qpwm06/chatgpt-deep-research-md-exporter](https://github.com/qpwm06/chatgpt-deep-research-md-exporter/tree/d43a6b5c3d111279f38db9844fc8ff9efa1e2ecf) | 2026-09-14 | 未见项目许可。全屏报告内嵌引用映射、来源面板及多源处理。普通对话须单独验证。 |
| [L-a-r-t/chatgpt-to-notion](https://github.com/L-a-r-t/chatgpt-to-notion/tree/54eca1ed27603921b08bedbbc4e792a09f7d4e7a) | 2026-09-06 | 未见项目许可。调用 Notion API 保存页面，声明外部服务权限，不适合首版本地剪贴板路径。 |
| [FallenMax/deepcite](https://github.com/FallenMax/deepcite/tree/94099089dce79aad0394719e377a3fe69aed8248) | 2026-02-14 | MIT。通过报告和侧栏的引用索引关联来源。依赖特定标记，维护间隔较长。 |

按 [GitHub 许可说明](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)，公开可读不等于取得复用许可。本项目独立实现。

## 发布判断

- [OpenAI 个人服务条款](https://openai.com/policies/terms-of-use/)限制自动或程序化提取数据、输出以及逆向工程。单击、本地处理并不自动构成例外。公开推广或分发前应核对实际适用协议、授权和地区。可独立提供由用户主动粘入原文的本地转换路径。
- [Chrome 内容脚本](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts)默认与页面 JavaScript 隔离。组件私有字段缺乏稳定契约，优先利用页面提供的源码视图。无需读取会话接口、登录凭证或使用调试器。[Chrome 商店政策](https://developer.chrome.com/docs/webstore/program-policies/limited-use)要求限制浏览数据使用范围。
- [Mermaid.parse](https://mermaid.js.org/config/setup/mermaid/interfaces/Mermaid.html)能按指定版本检查语法，不能证明来源、修复缺图或代表 Notion 渲染器。不要自动修复、从 SVG 推断并覆盖源码。静态图片可能受[跨域画布限制](https://developer.mozilla.org/en-US/docs/Web/HTML/How_to/CORS_enabled_image)，图片单独复制与整条富文本混排必须分别测试。
- 未来若要显式设置块类型，可另做授权的 [Notion Blocks](https://developers.notion.com/reference/block) 和 [行内公式](https://developers.notion.com/reference/rich-text) 输出。该方向会引入授权和远端写入，需独立评估。
