(() => {
  'use strict';
  const { S, readCode, directSource } = CFN;
  const txt = (text) => ({ type: 'text', text });
  const temporary = (href) =>
    /(?:[?&](?:sig|token|access_token|signature|x-amz-signature|x-goog-signature|se|expires)=|\/backend-api\/)/i.test(
      href,
    );
  const safeURL = (href) => {
    if (!href?.trim() || href.startsWith('#')) return '';
    try {
      const v = new URL(href, document.baseURI);
      return /^(https?:|mailto:)$/.test(v.protocol) && !v.username && !v.password ? v.href : '';
    } catch {
      return '';
    }
  };
  function convert(roots, sources = new Map()) {
    const warnings = new Set(),
      assets = [];
    const warn = (s) => warnings.add(s);
    const children = (el) => Array.from(el.childNodes, visit).flat().filter(Boolean);
    const box = (type, el, extra) => ({ type, children: children(el), ...extra });
    function fallback(el, name) {
      const visual = el.matches('svg,canvas,img')
        ? el
        : el.querySelector('svg[id^="mermaid"],svg:has(text),svg:has(foreignObject),canvas,img') ||
          el.querySelector('svg[viewBox]');
      const alt =
        el.getAttribute('aria-label') ||
        el.getAttribute('title') ||
        visual?.querySelector('title')?.textContent ||
        visual?.getAttribute('alt') ||
        visual?.getAttribute('aria-label') ||
        (visual?.localName === 'svg'
          ? [...visual.querySelectorAll('text,foreignObject')]
              .map((t) => t.textContent.trim())
              .filter(Boolean)
              .join(' · ')
          : '');
      const url = safeURL(el.getAttribute('src') || el.getAttribute('data'));
      const link = temporary(url) ? '' : url;
      if (visual) assets.push({ visual, name });
      warn(name + '无法完整转换，已保留可用说明或链接。' + (visual ? '可尝试另存静态图。' : ''));
      return { type: 'fallback', name, text: alt, href: link };
    }
    function formula(el) {
      const display =
        el.matches('.katex-display,[display="block"],[data-display="true"],[type*="mode=display"]') ||
        !!el.querySelector('math[display="block"]');
      const src =
        el.querySelector('annotation[encoding="application/x-tex"]')?.textContent ||
        el.getAttribute('data-latex') ||
        el.getAttribute('data-tex') ||
        (el.matches('script[type^="math/tex"]') && el.textContent);
      if (src && src.trim()) return { type: 'math', text: src, display };
      warn('有公式缺少 TeX 注释，仅保留可见表达式。');
      return {
        type: 'fallback',
        name: '公式',
        text:
          el.querySelector('.katex-html')?.textContent ||
          el.getAttribute('aria-label') ||
          el.textContent,
        inline: !display,
      };
    }
    function reference(el) {
      const caption = (node) => {
        const clone = node.cloneNode(true);
        clone.querySelectorAll('style,script,svg,[aria-hidden="true"]').forEach((e) => e.remove());
        return clone.textContent.trim() || node.getAttribute('aria-label') || node.title || '';
      };
      const label = caption(el);
      const links = new Map();
      for (const a of [el, ...el.querySelectorAll('a[href],[data-url],[data-href]')]) {
        const href = safeURL(
          a.getAttribute('href') || a.getAttribute('data-url') || a.getAttribute('data-href'),
        );
        if (href) links.set(href, caption(a));
      }
      if (!links.size) {
        warn('部分引用没有公开网址，已保留原标签。');
        return { type: 'fallback', name: '引用', text: label, inline: true };
      }
      if (/[+＋]\s*\d/.test(label)) warn('聚合引用只保留已公开的网址，请核对来源数量。');
      return [...links].map(([href, title]) => ({
        type: 'link',
        href,
        children: [txt(links.size === 1 ? label || href : title || href)],
      }));
    }
    function table(el) {
      const rows = Array.from(el.rows, (row) =>
        Array.from(row.cells, (c) => {
          if (c.colSpan > 1 || c.rowSpan !== 1) warn('表格有合并单元格，Notion 可能改变布局。');
          if (c.querySelector('br,pre,ol,ul,table,p+p'))
            warn('表格含多行或嵌套内容，建议核对单元格或使用富文本复制。');
          return { children: children(c), header: c.tagName === 'TH', col: c.colSpan, row: c.rowSpan };
        }),
      );
      if (!rows.length) return box('group', el);
      const header = rows[0].every((c) => c.header);
      if (!header) warn('表格首行不是表头，Markdown 粘贴可能改变首行样式。');
      return { type: 'table', rows, caption: el.caption ? children(el.caption) : [], header };
    }
    function visit(el) {
      if (el.nodeType === 3) {
        if (
          el.parentElement?.closest(
            '[style*="white-space: pre"],.whitespace-pre-wrap,.whitespace-pre-line',
          )
        ) {
          return el.data.split('\n').flatMap((s, i) => (i ? [{ type: 'br' }, txt(s)] : [txt(s)]));
        }
        return txt(el.data.replace(/[\t\n\r\f ]+/g, ' '));
      }
      if (el.nodeType !== 1) return null;
      if (el.matches('[hidden],[inert],[data-cfn-ui]') || el.style?.display === 'none') return null;
      if (el.matches(S.diagram)) {
        const source = sources.get(el) || directSource(el);
        if (source) return { type: 'code', lang: 'mermaid', text: source };
        warn('Mermaid 原始源码不可用，可在图表菜单选择 Show source 后重试。');
        return fallback(el, 'Mermaid 图表');
      }
      if (el.matches('[data-client-defined-widget="code_block"]') && el.querySelector(S.diagram))
        return visit(el.querySelector(S.diagram));
      if (el.matches(S.code)) {
        const code = readCode(el);
        if (code.partial) warn('代码编辑器仅渲染了部分行，请使用原生 Copy code 核对。');
        if (!code.text && el.querySelector('svg, canvas, iframe')) return fallback(el, '代码预览');
        if (!code.text) warn('检测到空代码块，请核对源页面。');
        if (/[ \t]+$/m.test(code.text)) warn('代码含行尾空白，Notion 可能删除。建议另存 Markdown。');
        return { type: 'code', ...code };
      }
      if (el.matches(S.equation)) return formula(el);
      if (el.matches(S.citation)) return reference(el);
      if (el.matches(S.skip)) return null;
      if (el.matches('button,[role="button"]')) {
        if (el.matches('[data-url],[data-href]') || el.querySelector('a[href]')) return reference(el);
        if (el.querySelector('img, canvas, table')) return children(el);
        if (
          el.closest('[data-markdown-copy="exclude"],[data-code-block-controls],header,footer') ||
          /^(copy|expand|download|复制|拷贝|下载|展开|朗读|分享)/i.test(
            el.getAttribute('aria-label') || '',
          )
        )
          return null;
        if (el.textContent.trim()) {
          warn('交互按钮只保留了标签。');
          return txt(el.textContent.trim());
        }
        return null;
      }
      if (el.matches('svg')) {
        if (
          el.closest('button,[role="button"]') ||
          el.getAttribute('aria-hidden') === 'true' ||
          (el.querySelector('use') && !el.querySelector('text,title'))
        )
          return null;
        return fallback(el, '矢量图');
      }
      if (el.getAttribute('aria-hidden') === 'true' && !el.matches('img')) return null;
      if (el.matches('img')) {
        const href = safeURL(el.currentSrc || el.getAttribute('src'));
        if (!href) return fallback(el, '图片');
        if (temporary(href)) {
          warn('图片链接需要授权或可能过期，未复制临时凭据。');
          return fallback(el, '受限图片');
        }
        warn('图片以来源链接保留，Notion 不一定会导入原图。');
        return { type: 'image', href, text: el.alt || el.title || '' };
      }
      if (el.matches(S.widget)) {
        if (el.matches('iframe,canvas,video,audio,object,embed'))
          return fallback(el, el.matches('canvas') ? '画布' : '嵌入内容');
        const writing = el.matches(
          '[data-testid="chatgpt-writing-block"],[data-client-defined-widget="writing_block"]',
        );
        const content = writing
          ? el.querySelector('[data-markdown-copy-text], [contenteditable="true"]')
          : null;
        const raw =
          writing &&
          (el.getAttribute('data-markdown-copy-text') ||
            content?.getAttribute('data-markdown-copy-text'));
        if (raw) return { type: 'markdown', text: raw };
        const nodes = children(el);
        if (
          !nodes.length ||
          (!el.textContent.trim() && !el.querySelector('img,svg,canvas,iframe,table'))
        )
          return fallback(el, '组件');
        warn('交互组件仅保留页面已显示的静态内容。');
        return { type: 'group', children: nodes };
      }
      if (el.matches('[data-markdown-copy="exclude"]') && !el.querySelector('table,pre,code,img,math')) {
        if (!el.textContent.trim() || el.matches('header,footer')) return null;
      }
      const tag = el.localName;
      if (/^h[1-6]$/.test(tag)) {
        if (+tag[1] > 4) warn('五六级标题粘贴到 Notion 后可能降为四级。');
        return box('heading', el, { level: +tag[1] });
      }
      switch (tag) {
        case 'span': {
          const style = el.style;
          let result = children(el);
          if (style.fontWeight === 'bold' || Number(style.fontWeight) >= 600)
            result = [{ type: 'strong', children: result }];
          if (style.fontStyle === 'italic') result = [{ type: 'em', children: result }];
          if ((style.textDecorationLine + ' ' + style.textDecoration).includes('line-through'))
            result = [{ type: 'del', children: result }];
          return result;
        }
        case 'br':
          return { type: 'br' };
        case 'hr':
          return { type: 'hr' };
        case 'table':
          return table(el);
        case 'blockquote':
          return box('quote', el);
        case 'ol':
        case 'ul': {
          const items = Array.from(el.children)
            .filter((x) => x.matches('li'))
            .map((item) => ({
              value: item.hasAttribute('value') ? item.value : null,
              children: children(item),
              checked: item.querySelector(':scope > input[type=checkbox]')?.checked,
            }));
          const start = el.hasAttribute('start') ? el.start : el.reversed ? items.length : 1;
          const explicit = start !== 1 || !!el.reversed || items.some((i) => i.value !== null);
          if (explicit) warn('特殊列表序号已按字面值保留，自动编号可能失效。');
          return {
            type: 'list',
            ordered: tag === 'ol',
            start,
            explicit,
            reversed: !!el.reversed,
            items,
          };
        }
        case 'a': {
          const href = safeURL(el.getAttribute('href'));
          const nodes = children(el);
          if (href && temporary(href) && el.querySelector('img')) {
            warn('图片的临时跳转链接已省略。');
            return nodes;
          }
          if (href && nodes.length === 1 && nodes[0].type === 'image') {
            const image = nodes[0];
            if (href === image.href) return image;
            return [image, txt(' '), { type: 'link', href, children: [txt(href)] }];
          }
          if (href) return { type: 'link', href, children: nodes.length ? nodes : [txt(href)] };
          if (el.hasAttribute('href')) warn('不可用或不安全的链接仅保留文字。');
          return nodes.length ? nodes : txt(el.getAttribute('aria-label') || '[无可用链接]');
        }
        case 'code':
        case 'kbd':
        case 'samp':
          return { type: 'inlineCode', text: el.textContent };
        case 'strong':
        case 'b':
          return box('strong', el);
        case 'em':
        case 'i':
          return box('em', el);
        case 's':
        case 'del':
        case 'strike':
          return box('del', el);
        case 'p':
        case 'figcaption':
        case 'summary':
        case 'dt':
        case 'dd':
          return box('p', el);
        case 'div':
        case 'section':
        case 'figure':
        case 'article':
        case 'details':
          return box('group', el);
        default: {
          const inner = children(el);
          if (tag.includes('-') && !inner.length) return fallback(el, '自定义组件');
          return inner;
        }
      }
    }
    const blocks = roots.flatMap((r) => [visit(r)].flat().filter(Boolean));
    return { blocks, warnings: [...warnings], assets };
  }
  CFN.convert = convert;
})();
