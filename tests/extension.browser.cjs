// Start a disposable extension-enabled browser. All requests are fulfilled by fixtures.
process.env.PLAYWRIGHT_BROWSERS_PATH = '0';
const { chromium } = require('playwright');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fixture =
  '<!doctype html><html><body><main><div data-turn-key="a"><div data-user-message-bubble>secret user</div><div class="turn-action-controls"><button aria-label="Copy message">Copy</button></div><div data-final-response><div data-markdown-text-style="assistant-message"><h2>示例</h2><p>原文 <strong>保留</strong></p><div data-chatgpt-mermaid-preview><svg><style>.secret{color:red}</style></svg><button aria-label="Diagram options">选项</button></div><p>后文</p></div></div><div class="turn-action-controls"><button aria-label="Copy">Copy</button></div></div></main></body></html>';
test(
  'MV3 isolated content script, menu, clipboard, dynamic turns and domain isolation',
  { timeout: 45000 },
  async (t) => {
    const dir = process.env.EXTENSION_DIR || path.resolve(__dirname, '../extension');
    const ctx = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      headless: true,
      args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
    });
    t.after(() => ctx.close());
    await ctx.route('**/*', (r) =>
      r.fulfill({ contentType: 'text/html; charset=utf-8', body: fixture }),
    );
    const page = ctx.pages()[0];
    page.setDefaultTimeout(4500);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://chatgpt.com' });
    await page.goto('https://chatgpt.com/c/local-fixture');
    const bar = page.locator('[data-cfn-ui=bar]');
    const main = bar.getByRole('button', { name: 'Copy for Notion', exact: true });
    await main.waitFor();
    assert.equal(await bar.count(), 1);
    assert.equal(await page.evaluate(() => typeof window.CFN), 'undefined');
    await page.evaluate(() => {
      const preview = document.querySelector('[data-chatgpt-mermaid-preview]');
      const trigger = preview.querySelector('button');
      trigger.onclick = () => {
        const menu = document.createElement('div');
        menu.role = 'menu';
        menu.id = 'local-menu';
        trigger.setAttribute('aria-controls', menu.id);
        menu.innerHTML = '<button role="menuitem">Show source</button>';
        document.body.append(menu);
        menu.firstChild.onclick = () => {
          menu.remove();
          const source = document.createElement('div');
          source.innerHTML = '<button aria-label="Preview"></button><code>graph LR\n  A --&gt; B</code>';
          source.dataset.codeBlock = '';
          source.dataset.language = 'mermaid';
          source.querySelector('button').onclick = () => source.replaceWith(preview);
          preview.replaceWith(source);
        };
      };
    });
    await main.click();
    const status = page.getByRole('status');
    await status.getByText(/已复制/).waitFor();
    const read = () => page.evaluate(() => navigator.clipboard.readText());
    const value = await read();
    assert.match(
      value,
      /^## 示例\n\n原文 \*\*保留\*\*\n\n\x60{3}mermaid\ngraph LR\n  A --> B\n\x60{3}\n\n后文$/,
    );
    assert.equal(await page.locator('[data-chatgpt-mermaid-preview]').count(), 1);
    await bar.getByRole('button', { name: '更多复制格式' }).click();
    await page.getByText('复制富文本 HTML', { exact: true }).click();
    await status.getByText('已复制富文本 HTML').waitFor();
    const rich = await page.evaluate(async () =>
      (await (await navigator.clipboard.read())[0].getType('text/html')).text(),
    );
    assert.match(rich, /language-mermaid/);
    assert.doesNotMatch(rich, /secret/);
    await page.evaluate(() => {
      const article = document.createElement('article');
      article.innerHTML =
        '<div data-message-author-role="assistant"><p>第二条</p></div><div><button data-testid="copy-turn-action-button"></button></div>';
      document.querySelector('main').append(article);
    });
    await main.nth(1).waitFor();
    await main.nth(1).click();
    await page.waitForFunction(async () => (await navigator.clipboard.readText()) === '第二条');
    await page.evaluate(() => {
      document.querySelector('article').replaceWith(document.querySelector('article').cloneNode(true));
      document.querySelector('[data-turn-key]').remove();
    });
    await page.waitForFunction(
      () =>
        document.querySelectorAll('[data-cfn-ui="bar"]').length === 1 &&
        document.querySelector('article [data-cfn-ui="bar"]')?.shadowRoot,
    );
    await main.click();
    assert.equal(await read(), '第二条');
    // Reuse a turn as a SPA does, including the streaming and lossy paths.
    await page.evaluate(() => {
      document.querySelector('article').dataset.streaming = 'true';
      document.querySelector('[data-message-author-role]').innerHTML = '<p>尚未完成</p>';
    });
    await main.click();
    await status.getByText('未复制').waitFor();
    assert.equal(await read(), '第二条');
    await page.evaluate(() => {
      document.querySelector('article').dataset.streaming = 'false';
      document.querySelector('[data-message-author-role]').innerHTML =
        '<h2>两张图</h2><div data-mermaid-source="graph LR;A--&gt;B"></div><div data-chatgpt-mermaid-preview><svg viewBox="0 0 40 30" width="40" height="30"><style>.test{fill:red}</style><rect class="test" width="30" height="10"/><text y="20">A</text></svg></div><p>结束</p>';
    });
    await main.click();
    await status.getByText(/Mermaid 原始源码不可用/).waitFor();
    assert.match(await read(), /两张图[\s\S]+graph LR;A-->B[\s\S]+结束/);
    assert.doesNotMatch(await read(), /fill:red|<svg/);
    const getFile = async (label) => {
      const [file] = await Promise.all([
        page.waitForEvent('download'),
        status.getByRole('button', { name: label }).click(),
      ]);
      return require('node:fs').readFileSync(await file.path());
    };
    const png = await getFile(/另存Mermaid/);
    assert.equal(png.slice(1, 4).toString(), 'PNG');
    const saved = await getFile('另存 Markdown');
    assert.match(saved.toString('utf8'), /graph LR;A-->B/);
    await status.getByRole('button', { name: '关闭' }).click();
    await page.evaluate(() => {
      document.querySelector('[data-message-author-role]').innerHTML = '<p>一 <b>二</b> 三</p>';
      document.querySelector('[data-cfn-ui=bar]').shadowRoot.querySelector('button').click();
    });
    assert.match(await read(), /两张图/);
    await bar.getByRole('button', { name: '更多复制格式' }).click();
    await page.getByText('复制纯文本', { exact: true }).click();
    await status.getByText('已复制纯文本').waitFor();
    assert.equal(await read(), '一 二 三');
    await bar.getByRole('button', { name: '更多复制格式' }).click();
    await page.getByText('复制标准 Markdown', { exact: true }).click();
    await status.getByText('已复制标准 Markdown').waitFor();
    assert.equal(await read(), '一 **二** 三');
    await page.goto('https://example.org/');
    assert.equal(await bar.count(), 0);
    assert.deepEqual(errors, []);
  },
);
