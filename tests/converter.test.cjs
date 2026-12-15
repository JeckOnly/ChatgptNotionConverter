const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', {
  runScripts: 'outside-only',
  url: 'https://chatgpt.com/c/fixture',
});
const win = dom.window,
  doc = win.document;
const extension = path.join(__dirname, '..', 'extension');
for (const f of ['page.js', 'model.js', 'output.js'])
  win.eval(fs.readFileSync(path.join(extension, f), 'utf8'));
const C = win.CFN;
function load(src) {
  doc.body.innerHTML = src;
  return C.convert([doc.body]);
}
const notion = (src) => C.render(load(src), 'notion');
const html = (src) => C.render(load(src), 'html');
const md = (src) => C.render(load(src), 'md');
const ticks = '\x60\x60\x60';
test('preserves prose, quotes and emphasis; removes styles, script and toolbar', () => {
  assert.equal(
    notion(
      '<h2>一</h2><p>甲 <b>粗</b>、<i>斜</i>、<s>删</s>。🪐</p><blockquote><p>前</p><p>后</p></blockquote><style>bad</style><script>bad</script><button aria-label="Copy">bad</button>',
    ),
    '## 一\n\n甲 **粗**、*斜*、~~删~~。🪐\n\n> 前\n> \n> 后',
  );
});
test('preserves text on both sides of inline tags and code', () => {
  assert.equal(
    notion('<p>Hello <strong>there</strong> world <code>a&lt;b</code>!</p>'),
    'Hello **there** world \x60a<b\x60!',
  );
});
test('lists retain order and mixed nested children', () => {
  assert.equal(
    notion('<ol><li><p>父</p><ul><li>子</li><li>子二</li></ul></li><li>次</li></ol>'),
    '1. 父\n   - 子\n   - 子二\n2. 次',
  );
});
test('nonsequential numbers have an explicit Notion representation', () => {
  const src = '<ol start=19><li>甲</li><li value=24>乙</li></ol>';
  assert.equal(notion(src), '\x6019.\x60 甲\n\n\x6024.\x60 乙');
  assert.equal(md(src), '19. 甲\n24. 乙');
  assert.ok(load(src).warnings.length);
});
test('preserves table order, inline formula and pipes', () => {
  const src =
    '<table><caption>数据</caption><tr><th>甲</th><th>乙</th></tr><tr><td><span data-latex="x+y"></span></td><td>a|b</td></tr></table>';
  assert.equal(notion(src), '数据\n\n| 甲 | 乙 |\n| --- | --- |\n| $x+y$ | a\\|b |');
  assert.match(html(src), /<table><caption>数据<\/caption>.*<th>乙<\/th>/);
});
test('merged cells have diagnostic and safe HTML attributes', () => {
  const src = '<table><tr><td colspan="2">A</td></tr><tr><td>x</td><td>y</td></tr></table>';
  assert.match(html(src), /colspan="2"/);
  assert.ok(load(src).warnings.length);
});
test('code is a single raw unit, including CSS, angle brackets, tabs, spaces, and fences', () => {
  const src =
    '<div data-code-block data-language="CSS"><div data-code-block-controls>Copy code</div><code>\t.a { x: 2 }  \n&lt;svg&gt;\n' +
    ticks +
    '\n</code></div>';
  assert.equal(
    notion(src),
    ticks + '\x60css\n\t.a { x: 2 }  \n<svg>\n' + ticks + '\n\n' + ticks + '\x60',
  );
  assert.match(html(src), /language-css/);
  assert.match(html(src), /&lt;svg&gt;/);
  assert.ok(load(src).warnings.length);
});
test('normal pre and wrapped code metadata', () => {
  assert.equal(
    notion('<pre><code class="language-C++"><span>int</span> x;</code></pre>'),
    ticks + 'c++\nint x;\n' + ticks,
  );
  assert.equal(
    notion(
      '<div data-client-defined-widget="code_block"><div data-code-block data-language="js"><button>copy</button><code>foo</code></div></div>',
    ),
    ticks + 'js\nfoo\n' + ticks,
  );
});
test('editor line nodes retain blank lines', () => {
  assert.equal(
    notion(
      '<div data-code-block data-language="py"><div class="cm-content"><div class="cm-line">a</div><div class="cm-line"><br></div><div class="cm-line">  b</div></div></div>',
    ),
    ticks + 'py\na\n\n  b\n' + ticks,
  );
});
test('Mermaid source attributes and rendered source views both work', () => {
  for (const sample of [
    '<div data-chatgpt-mermaid-preview data-mermaid-source="graph TD&#10;  A--&gt;B"><svg><style>bad</style></svg></div>',
    '<div data-code-block data-language="mermaid"><button>Preview</button><code>graph TD\n  A--&gt;B</code></div>',
    '<div class="mermaid">graph TD\n  A--&gt;B</div>',
  ]) {
    assert.equal(notion(sample), ticks + 'mermaid\ngraph TD\n  A-->B\n' + ticks);
    assert.match(html(sample), /class="language-mermaid"/);
  }
});
test('two diagrams never exchange sources', () => {
  const sample =
    '<div data-mermaid-source="graph TD;A--&gt;B"></div><p>分隔</p><div data-mermaid-source="graph TD;C--&gt;D"></div>';
  assert.match(notion(sample), /A-->B[\s\S]+分隔[\s\S]+C-->D/);
});
test('rendered diagram without source has an explicit fallback and no CSS', () => {
  const result = load(
    '<div data-chatgpt-mermaid-preview><svg viewBox="0 0 1 1"><style>bad</style><title>Title</title></svg></div>',
  );
  assert.ok(result.warnings.length);
  assert.equal(result.assets.length, 1);
  assert.doesNotMatch(C.render(result, 'notion'), /bad|style|svg/);
  assert.match(C.render(result, 'plain'), /Title/);
});
test('nested KaTeX is consumed once; annotation text stays exact', () => {
  const eq =
    '<span class=katex><span class=katex-mathml><math><semantics><annotation encoding="application/x-tex">\\frac{a}{b}</annotation></semantics></math></span><span class=katex-html>duplicated</span></span>';
  assert.equal(
    notion('<p>先' + eq + '后</p><div class=katex-display>' + eq + '</div>'),
    '先$\\frac{a}{b}$后\n\n$$\n\\frac{a}{b}\n$$',
  );
  assert.equal(notion('<script type="math/tex; mode=display">x^2</script>'), '$$\nx^2\n$$');
});
test('unavailable TeX is never guessed', () => {
  const value = load('<span class=katex><span class=katex-html>αβ</span></span>');
  assert.ok(value.warnings.length);
  assert.match(C.render(value, 'plain'), /αβ/);
});
test('citation position, query, fragment and multiple sources preserved', () => {
  assert.equal(
    notion(
      '<p>A<a data-testid="chatgpt-citation" href="https://example.org/a?i=1&amp;j=2#z">来源</a>B</p>',
    ),
    'A[来源](https://example.org/a?i=1&j=2#z)B',
  );
  const group = load(
    '<span data-citation-index="1"><a href="https://a.com">甲</a><a href="https://b.com">乙</a></span>',
  );
  assert.match(C.render(group, 'notion'), /甲.*a\.com.*乙.*b\.com/);
});
test('missing citation URL explicitly falls back', () => {
  const val = load('<button data-testid="chatgpt-citation">来源</button>');
  assert.ok(val.warnings.length);
  assert.equal(C.render(val, 'plain'), '来源');
});
test('untrusted markup does not execute or turn into a dangerous link', () => {
  const value = html(
    '<p onclick="evil()"><a href="javascript:evil()">文字</a><img src="javascript:evil()" onerror="evil()" alt="替代"><a href="/a?x=1&amp;y=2">相对</a></p>',
  );
  assert.equal(value.includes('evil'), false);
  assert.match(value, /文字.*替代.*https:\/\/chatgpt\.com\/a\?x=1&amp;y=2/);
});
test('temporary image credentials are not copied', () => {
  const src = '<img alt="图" src="https://cdn.example/image.png?sig=secret">';
  for (const mode of ['html', 'notion', 'md', 'plain'])
    assert.doesNotMatch(C.render(load(src), mode), /secret/);
});
test('public images and unknown widgets retain readable alternatives', () => {
  assert.equal(
    notion('<img alt="图" src="https://example.org/image.png">'),
    '![图](https://example.org/image.png)',
  );
  const model = load(
    '<div data-client-defined-widget="stock"><table><tr><th>值</th></tr><tr><td>42</td></tr></table><canvas aria-label="图"></canvas></div><iframe title="投票"></iframe>',
  );
  assert.ok(model.warnings.length);
  assert.match(C.render(model, 'plain'), /42[\s\S]+图[\s\S]*投票/);
});
test('no empty clipboard writes', () => {
  assert.throws(() => C.payload(load('<style>x</style>'), 'notion'), /没有读到/);
});
test('visible text in a writing block has a single authoritative copy', () => {
  const v =
    '<div data-client-defined-widget="writing_block"><div data-testid="chatgpt-writing-block" data-markdown-copy-text="## 标题&#10;&#10;原文"><p>副本</p></div></div>';
  assert.equal(notion(v), '## 标题\n\n原文');
});
test('code widget does not swallow nested diagram source', () => {
  const v =
    '<div data-client-defined-widget="code_block"><div data-chatgpt-mermaid-preview data-mermaid-source="flowchart TB;X--&gt;Y"><svg><style>bad</style></svg></div></div>';
  assert.equal(notion(v), ticks + 'mermaid\nflowchart TB;X-->Y\n' + ticks);
});
test('multiline styled text, break and literal symbols', () => {
  assert.equal(
    notion('<p class="whitespace-pre-wrap">甲\n乙<br>价格 $5 和 $10，字面 *星*。</p>'),
    '甲  \n乙  \n价格 $5 和 $10，字面 \x60*星*\x60。',
  );
  assert.equal(notion('<p>&lt;b&gt; and &lt;3</p>'), '\x60<b>\x60 and <3');
});
test('an image wrapped in a button or signed link cannot disappear or leak temporary URLs', () => {
  const image = '<img alt="可见图" src="https://example.org/img?sig=secret">';
  for (const src of [
    '<button>' + image + '</button>',
    '<a href="https://example.org/img?token=secret">' + image + '</a>',
  ]) {
    const m = load(src);
    assert.match(C.render(m, 'plain'), /可见图/);
    assert.doesNotMatch(C.render(m, 'html'), /secret/);
    assert.equal(m.assets.length, 1);
  }
});
test('refused clipboard access is surfaced without silently switching formats', async () => {
  Object.defineProperty(win.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async () => {
        throw Error('NotAllowedError');
      },
    },
  });
  await assert.rejects(C.copy({ 'text/plain': 'x' }), /NotAllowedError/);
  delete win.navigator.clipboard;
  await assert.rejects(C.copy({ 'text/plain': 'x' }), /剪贴板/);
});
test('the mixed fixture matches the markdown verified in Notion', () => {
  const src =
    '<h2>MD-02</h2><p><strong>加粗</strong> <em>斜体</em> <del>删除</del> <a href="https://example.org/a?x=1&amp;y=2">来源</a></p><ol><li>父项<ul><li>子项</li></ul></li></ol><blockquote>引用</blockquote><table><thead><tr><th>甲</th><th>乙</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table><pre><code class="language-python">if x &lt; 2:\n    print("ok")</code></pre><pre><code class="language-mermaid">flowchart LR\n    A[输入] --&gt; B[输出]</code></pre><p>行内 <span data-latex="x^2"></span> 和 <span data-latex="y^2"></span>。</p><div class=katex-display data-latex="\\frac{a}{b}"></div><p>结束</p>';
  const page = fs.readFileSync(path.join(__dirname, '../paste-lab.html'), 'utf8');
  const lab = new JSDOM(page, { runScripts: 'dangerously' }).window.document;
  lab.querySelector('nav button:nth-child(2)').click();
  const target = lab.querySelector('pre').textContent.replace('$$y^2$$', '$y^2$');
  assert.equal(notion(src), target);
  assert.equal(lab.querySelectorAll('nav button').length, 12);
});
test('Markdown, plain and dual format output stay distinct', () => {
  const m = load('<p><strong>hello</strong> <a href="https://example.org">ref</a></p>');
  assert.deepEqual(Object.keys(C.payload(m, 'notion')), ['text/plain']);
  assert.equal(C.payload(m, 'plain')['text/plain'], 'hello ref (https://example.org/)');
  assert.match(C.payload(m, 'html')['text/html'], /<strong>hello<\/strong>/);
});
test('target current assistant response, multiple parts; ignore user and toolbars', () => {
  doc.body.innerHTML =
    '<div data-turn-key="x"><div data-message-author-role="user">user</div><div class="turn-action-controls"><button aria-label="Copy message"></button></div><div data-final-response><div data-markdown-text-style="assistant-message">前半</div><div data-markdown-text-style="assistant-message">后半</div></div><div class="turn-action-controls"><button aria-label="Copy"></button></div></div>';
  const result = C.findTurns(doc);
  assert.equal(result.length, 1);
  assert.equal(C.render(C.convert(C.bodies(result[0].turn)), 'notion'), '前半\n\n后半');
});
test('detached, changed and streaming answers cannot be copied', async () => {
  doc.body.innerHTML =
    '<article data-testid="conversation-turn-1"><div class="markdown">a</div><div><button data-testid="copy-turn-action-button"></button></div></article>';
  const turn = C.findTurns(doc)[0].turn,
    key = C.identity(turn);
  turn.firstChild.classList.add('result-streaming');
  await assert.rejects(C.prepare(turn, key));
  turn.firstChild.classList.remove('result-streaming');
  turn.dataset.testid = 'new';
  await assert.rejects(C.prepare(turn, key));
  turn.remove();
  await assert.rejects(C.prepare(turn, C.identity(turn)));
});
test('ordinary spans preserve supported styles but do not export page CSS', () => {
  const v =
    '<p>正文<span style="font-weight:700;color:red">重点</span><span style="font-style:italic">斜体</span><span style="text-decoration:line-through">删除</span></p>';
  assert.equal(notion(v), '正文**重点***斜体*~~删除~~');
  assert.doesNotMatch(html(v), /color:|style=/);
});
test('two independent Show source buttons restore previews and retain order', async () => {
  doc.body.innerHTML =
    '<article><div data-response-body><div data-markdown-text-style="assistant-message"><div data-chatgpt-mermaid-preview><button>显示源码</button></div><p>中间</p><div data-chatgpt-mermaid-preview><button>Show source</button></div></div><p>附注</p></div></article>';
  const turn = doc.querySelector('article');
  for (const [index, preview] of [...doc.querySelectorAll('[data-chatgpt-mermaid-preview]')].entries()) {
    preview.querySelector('button').onclick = () => {
      const code = doc.createElement('div');
      code.innerHTML = '<button>预览</button><code>graph TD;A' + index + '--&gt;B</code>';
      code.dataset.language = 'mermaid';
      code.dataset.codeBlock = '';
      code.querySelector('button').onclick = () => code.replaceWith(preview);
      preview.replaceWith(code);
    };
  }
  const selection = await C.prepare(turn, C.identity(turn));
  assert.equal(turn.querySelectorAll('[data-chatgpt-mermaid-preview]').length, 2);
  const text = C.render(C.convert(selection.roots, selection.sources), 'notion');
  assert.match(text, /A0-->B[\s\S]*中间[\s\S]*A1-->B[\s\S]*附注/);
});
test('a citation styled with an internal SVG never copies SVG code', () => {
  assert.equal(
    notion(
      '<a data-testid="chatgpt-citation" href="https://example.org/"><svg><style>bad</style></svg>Source</a>',
    ),
    '[Source](https://example.org/)',
  );
});
