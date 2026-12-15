(() => {
  'use strict';
  const tick = String.fromCharCode(96);
  const escape = (s) =>
    s.replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const ticks = (text, min) =>
    tick.repeat((text.match(/\x60+/g) || []).reduce((m, v) => Math.max(m, v.length + 1), min));
  const inline = (text) => {
    if (!text) return '';
    const fence = ticks(text, 1);
    const pad = /(^\x60|\x60$|^ .* $)/s.test(text) && text.trim() ? ' ' : '';
    return fence + pad + text + pad + fence;
  };
  const marks = { strong: '**', em: '*', del: '~~' };
  const block = (n) =>
    ['p', 'group', 'heading', 'hr', 'quote', 'list', 'table', 'markdown', 'code'].includes(n.type) ||
    (n.type === 'math' && n.display) ||
    (n.type === 'fallback' && !n.inline);
  function render(doc, mode) {
    const html = mode === 'html',
      plain = mode === 'plain',
      notion = mode === 'notion';
    const safe = (s) => (html ? escape(s) : s);
    const url = (s) => s.replace(/\(/g, '%28').replace(/\)/g, '%29');
    const wrap = (s, tag) => '<' + tag + '>' + s + '</' + tag + '>';
    function seq(nodes) {
      let value = '',
        pending = '',
        separate = false;
      for (const node of nodes) {
        const str = emit(node);
        if (!str) continue;
        if (html) {
          value += str;
          continue;
        }
        if (block(node)) {
          if (pending.trim()) value += (separate ? '\n\n' : '') + pending.trim();
          pending = '';
          if (str.trim()) {
            value += (value ? '\n\n' : '') + str;
            separate = true;
          }
        } else pending += str;
      }
      if (pending.trim()) value += (separate ? '\n\n' : '') + (separate ? pending.trim() : pending);
      return value;
    }
    function table(n) {
      const caption = seq(n.caption);
      if (html) {
        return (
          '<table>' +
          (caption ? wrap(caption, 'caption') : '') +
          n.rows
            .map((row) =>
              wrap(
                row
                  .map((c) => {
                    const tag = c.header ? 'th' : 'td';
                    return (
                      '<' +
                      tag +
                      (c.col > 1 ? ' colspan="' + c.col + '"' : '') +
                      (c.row !== 1 ? ' rowspan="' + c.row + '"' : '') +
                      '>' +
                      seq(c.children) +
                      '</' +
                      tag +
                      '>'
                    );
                  })
                  .join(''),
                'tr',
              ),
            )
            .join('') +
          '</table>'
        );
      }
      const width = Math.max(...n.rows.map((row) => row.length));
      const rows = n.rows.map((row) => {
        const vals = row.map((c) => seq(c.children).trim());
        while (vals.length < width) vals.push('');
        return plain
          ? vals.join('\t')
          : '| ' + vals.map((s) => s.replace(/\|/g, '\\|').replace(/\n+/g, '<br>')).join(' | ') + ' |';
      });
      if (!plain) rows.splice(1, 0, '| ' + '--- | '.repeat(width).trim());
      return (caption ? caption + '\n\n' : '') + rows.join('\n');
    }
    function list(n) {
      let number = n.start;
      const literal = n.ordered && n.explicit && (html || notion);
      const items = n.items.map((item) => {
        if (item.value != null) number = item.value;
        const marker = n.ordered ? number + '.' : '-';
        number += n.reversed ? -1 : 1;
        const check = item.checked == null ? '' : item.checked ? '[x] ' : '[ ] ';
        if (html) {
          const body = check + seq(item.children);
          return literal ? '<div>' + marker + ' ' + body + '</div>' : wrap(body, 'li');
        }
        const lead = (literal ? inline(marker) : marker) + ' ';
        const indent = ' '.repeat(marker.length + 1);
        let content = '',
          pending = [];
        function flush() {
          const s = seq(pending).trim();
          if (s) content += (content ? '\n\n' : '') + s;
          pending = [];
        }
        for (const child of item.children) {
          if (child.type === 'list') {
            flush();
            content += (content ? '\n' : '') + list(child);
          } else pending.push(child);
        }
        flush();
        return lead + check + content.replace(/\n(?=.)/g, '\n' + indent);
      });
      if (html) return literal ? items.join('') : wrap(items.join(''), n.ordered ? 'ol' : 'ul');
      return items.join(literal ? '\n\n' : '\n');
    }
    function emit(n) {
      switch (n.type) {
        case 'text': {
          if (html || plain) return safe(n.text);
          if (notion) {
            // Notion may display backslash escapes verbatim. Protect literal Markdown tokens.
            return n.text.replace(
              /(\x60+[^\x60\n]+\x60+|\*{1,3}[^*]+\*{1,3}|~~.+?~~|\$[^$\n]+\$(?!\d)|\[[^\]]+\]\([^)]+\)|<\/?[a-zA-Z][^>\n]*>)/g,
              (m) => inline(m),
            );
          }
          return n.text.replace(/([\\\x60*_[\]~<>])/g, '\\$1');
        }
        case 'markdown':
          return html ? wrap(escape(n.text), 'pre') : n.text;
        case 'group':
          return html ? wrap(seq(n.children), 'div') : seq(n.children);
        case 'p': {
          let body = seq(n.children);
          if (html) return wrap(body, 'p');
          if (!plain)
            body = body.replace(
              /^(\s*)(#{1,6}|>|[-+*]|\d+\.)(?=\s)/,
              (_, sp, m) => sp + (notion ? inline(m) : m.replace(/.$/, '\\$&')),
            );
          return body.trim();
        }
        case 'br':
          return html ? '<br>' : plain ? '\n' : '  \n';
        case 'hr':
          return html ? '<hr>' : '---';
        case 'heading':
          return html
            ? wrap(seq(n.children), 'h' + n.level)
            : (plain ? '' : '#'.repeat(n.level) + ' ') + seq(n.children).trim();
        case 'quote':
          return html
            ? wrap(seq(n.children), 'blockquote')
            : seq(n.children).trim().replace(/^/gm, '> ');
        case 'strong':
        case 'em':
        case 'del': {
          const value = seq(n.children);
          if (html) return wrap(value, n.type);
          if (plain || !value.trim()) return value;
          return value.replace(
            /^(\s*)([\s\S]*?)(\s*)$/,
            (_, l, t, r) => l + marks[n.type] + t + marks[n.type] + r,
          );
        }
        case 'link': {
          const value = seq(n.children) || safe(n.href);
          if (html) return '<a href="' + escape(n.href) + '">' + value + '</a>';
          if (plain) return value === n.href ? value : value + ' (' + n.href + ')';
          const label = notion ? value.replace(/([\[\]])/g, '\\$1') : value;
          return '[' + label + '](' + url(n.href) + ')';
        }
        case 'image': {
          const label = n.text || '图片';
          if (html) return '<a href="' + escape(n.href) + '">' + escape(label) + '</a>';
          return plain
            ? label + ' (' + n.href + ')'
            : '![' + label.replace(/([\[\]])/g, '\\$1') + '](' + url(n.href) + ')';
        }
        case 'inlineCode':
          return html ? wrap(escape(n.text), 'code') : plain ? n.text : inline(n.text);
        case 'code': {
          const lang = /^[\w.+#-]+$/.test(n.lang) ? n.lang.toLowerCase() : '';
          if (html)
            return (
              '<pre><code' +
              (lang ? ' class="language-' + lang + '"' : '') +
              '>' +
              escape(n.text) +
              '</code></pre>'
            );
          if (plain) return n.text;
          const fence = ticks(n.text, 3);
          return fence + lang + '\n' + n.text + '\n' + fence;
        }
        case 'math': {
          const math = n.display ? '$$\n' + n.text + '\n$$' : '$' + n.text + '$';
          if (html) return wrap(escape(math), n.display ? 'pre' : 'code');
          return math;
        }
        case 'list':
          return list(n);
        case 'table':
          return table(n);
        case 'fallback': {
          const text = n.text || '【' + n.name + '未能提取】';
          const label = html ? escape(text) : plain ? text : inline(text);
          if (n.href)
            return html
              ? '<a href="' + escape(n.href) + '">' + label + '</a>'
              : label + ' (' + n.href + ')';
          return label;
        }
        default:
          throw Error('遇到不支持的内容类型，复制已暂停。');
      }
    }
    return seq(doc.blocks);
  }
  function payload(doc, mode) {
    const markdown = render(doc, mode === 'html' ? 'notion' : mode);
    if (!markdown.trim()) throw Error('没有读到回答内容，未覆盖剪贴板。');
    const values = { 'text/plain': markdown };
    if (mode === 'html') values['text/html'] = render(doc, 'html');
    return values;
  }
  async function copy(values) {
    if (!navigator.clipboard) throw Error('无法访问剪贴板，请检查 Chrome 权限。');
    const entries = Object.entries(values).sort(([a], [b]) => a.localeCompare(b));
    if (entries.length === 1) return navigator.clipboard.writeText(values['text/plain']);
    const blobs = Object.fromEntries(
      entries.map(([type, value]) => [type, new Blob([value], { type })]),
    );
    return navigator.clipboard.write([new ClipboardItem(blobs)]);
  }
  Object.assign(CFN, { render, payload, copy });
})();
