// The only module responsible for locating turns and operating ChatGPT controls.
(() => {
  'use strict';
  const S = {
    turn: '[data-turn-key], [data-testid^="conversation-turn-"], article',
    final: '[data-final-response], [data-chatgpt-assistant-response]',
    user: '[data-user-message-bubble], [data-message-author-role="user"], .group\\/user-message',
    controls: '.turn-action-controls, [data-testid="turn-action-controls"]',
    copy: 'button[data-testid="copy-turn-action-button"]',
    generating:
      '[data-is-streaming="true"], [data-streaming="true"], .result-streaming, [data-turn-status="streaming"]',
    diagram:
      '[data-chatgpt-mermaid-preview], [data-mermaid-source], .mermaid, [data-code-block][data-language="mermaid" i], [data-client-defined-widget="mermaid"]',
    code: '[data-code-block], pre, [data-client-defined-widget="code_block"]',
    equation:
      '.katex-display, .katex, [data-latex], [data-tex], mjx-container, math, script[type^="math/tex"]',
    citation:
      '[data-testid="chatgpt-citation"], [data-citation-index], [data-citation-id], [data-type="citation"]',
    widget:
      '[data-client-defined-widget], [data-testid="chatgpt-writing-block"], [data-widget-type], iframe, canvas, video, audio, object, embed',
    skip: 'script,style,link,noscript,template,meta,nav,textarea,select,input,[role="toolbar"],[role="menu"],[data-code-block-controls],.turn-action-controls,[data-cfn-ui],.katex-html,.katex-mathml,[data-testid="copy-turn-action-button"],[hidden],[inert]',
  };
  const outer = (nodes) => {
    const all = new Set(nodes);
    return nodes.filter((node) => {
      for (let p = node.parentElement; p; p = p.parentElement) if (all.has(p)) return false;
      return true;
    });
  };
  function bodies(turn) {
    const available = (e) => !e.closest(S.user + ', [hidden], [inert], [aria-hidden="true"]');
    const scope = [...turn.querySelectorAll(S.final)].find(available) || turn;
    const candidates = (selector) =>
      [...scope.querySelectorAll(selector)].filter(
        (e) => !e.closest(S.user + ', [hidden], [inert], [aria-hidden="true"]'),
      );
    for (const selector of [
      '[data-response-body]',
      '[data-markdown-text-style="assistant-message"]',
      '[data-message-author-role="assistant"]',
      '.markdown',
      '[class*="MarkdownRoot-"]',
    ]) {
      const roots = scope.matches(selector) && available(scope) ? [scope] : outer(candidates(selector));
      if (roots.length) return roots;
    }
    return scope === turn ? [] : [scope];
  }
  function findTurns(doc) {
    const seen = new Set(),
      found = [];
    for (const bar of doc.querySelectorAll(S.controls + ', ' + S.copy)) {
      if (bar.closest(S.user) || bar.closest(S.code) || bar.closest('[hidden], [inert]')) continue;
      const native = bar.matches(S.copy) ? bar : bar.querySelector(S.copy);
      const parent = bar.matches(S.copy) ? bar.parentElement : bar;
      const turn =
        parent.closest('[data-turn-key]') ||
        parent.closest(S.turn) ||
        parent.closest('[data-message-author-role="assistant"]');
      if (!turn || !parent || seen.has(turn)) continue;
      if (
        !native &&
        ![...parent.querySelectorAll('button')].some((b) =>
          /^(copy( response| answer)?|复制(回答|回复)?|複製(回覆)?|コピー|복사|copier|copiar|kopieren)$/i.test(
            label(b),
          ),
        )
      )
        continue;
      if (parent.closest('[data-markdown-text-style="assistant-message"]')) continue;
      const roots = bodies(turn);
      if (
        !roots.length ||
        !roots.some((r) => r.compareDocumentPosition(parent) & 4 || r.contains(parent))
      )
        continue;
      found.push({ turn, parent, native });
      seen.add(turn);
    }
    return found;
  }
  const label = (b) => (b.getAttribute('aria-label') || b.title || b.textContent || '').trim();
  const identity = (turn) =>
    [
      location.href,
      turn.getAttribute('data-turn-key'),
      turn.getAttribute('data-testid'),
      turn.querySelector('[data-final-response], [data-message-id]')?.getAttribute('data-message-id'),
      turn.querySelector('[data-final-response]')?.getAttribute('data-chatgpt-search-message-ids'),
    ].join('|');
  function readCode(node) {
    const base = node.matches('[data-code-block]')
      ? node
      : node.querySelector('[data-code-block]') || node;
    const el = base.querySelector('pre code, code, .cm-content') || base.querySelector('pre') || base;
    const lang =
      base.getAttribute('data-language') ||
      el.getAttribute('data-language') ||
      base.getAttribute('data-lang') ||
      (el.className + ' ' + base.className).match(/(?:^|\s)lang(?:uage)?-([\w+#.-]+)/i)?.[1] ||
      '';
    const copy = el.cloneNode(true);
    for (const n of copy.querySelectorAll(S.skip + ',button,svg,.cm-gutters,[aria-hidden="true"]'))
      n.remove();
    const lines = copy.querySelectorAll('.cm-line');
    for (const b of copy.querySelectorAll('br')) b.replaceWith(lines.length ? '' : '\n');
    const text =
      base.getAttribute('data-code') ||
      (lines.length ? Array.from(lines, (l) => l.textContent).join('\n') : copy.textContent);
    return {
      text,
      lang: lang.trim(),
      partial: !!base.querySelector('.cm-gap, .cm-virtualScroller') && !base.hasAttribute('data-code'),
    };
  }
  function directSource(el) {
    const attr =
      el.getAttribute('data-mermaid-source') ||
      el.querySelector('[data-mermaid-source]')?.getAttribute('data-mermaid-source') ||
      el.getAttribute('data-source') ||
      el.getAttribute('data-code') ||
      el.getAttribute('data-markdown-copy-text');
    const hasCode = [...el.querySelectorAll('code, pre, .cm-content')].some((e) => !e.closest('svg'));
    const code = hasCode && readCode(el);
    let src = attr || (code && !code.partial && code.text) || '';
    if (!src && !el.querySelector('svg, canvas, img, button') && el.matches('.mermaid'))
      src = el.textContent;
    const fenced = src.match(/^\s*([~\x60]{3,})mermaid[^\n]*\n([\s\S]*?)\r?\n\1\s*$/i);
    src = fenced ? fenced[2] : src;
    return /^\s*<(?:svg|style)\b/i.test(src) || /^\s*#mermaid-[^{]+\{/.test(src) || !src.trim()
      ? ''
      : src;
  }
  const pauseUntil = (fn, ms = 850) =>
    new Promise((resolve) => {
      const end = Date.now() + ms;
      function check() {
        const result = fn();
        if (result || Date.now() >= end) resolve(result);
        else setTimeout(check, 35);
      }
      check();
    });
  const action = (el, re) =>
    [...el.querySelectorAll('button, [role="menuitem"]')].find((x) => re.test(label(x)));
  // Only operate the diagram's own menu. Never simulate a page-wide Copy or read the clipboard.
  async function reveal(node, valid) {
    const parent = node.parentElement;
    const trigger = action(node, /^(diagram options|图表选项|图表操作|圖表選項|图表选单|圖表選單)$/i);
    const direct =
      /^(show source|view source|显示源(代码|码)|查看源(代码|码)|显示源码|顯示原始碼|檢視原始碼)$/i;
    let show = action(node, direct);
    const menus = () =>
      [...document.querySelectorAll('[role="menu"]')].filter(
        (e) => !e.closest('[hidden],[aria-hidden="true"]') && e.getAttribute('data-state') !== 'closed',
      );
    if (!show && (!trigger || menus().length)) return '';
    const old = new Set(parent.querySelectorAll(S.diagram));
    const position = [...parent.children].indexOf(node);
    let opened, slot;
    try {
      if (!show) {
        trigger.click();
        if (
          !(await pauseUntil(
            () => menus().length || trigger.getAttribute('aria-expanded') === 'true',
            130,
          )) &&
          valid()
        ) {
          trigger.dispatchEvent(
            new PointerEvent('pointerdown', {
              pointerType: 'mouse',
              button: 0,
              buttons: 1,
              bubbles: true,
              cancelable: true,
            }),
          );
          trigger.dispatchEvent(
            new PointerEvent('pointerup', { pointerType: 'mouse', button: 0, bubbles: true }),
          );
        }
        opened = await pauseUntil(() => {
          const list = menus();
          const id = trigger.getAttribute('aria-controls');
          return (
            list.find((m) => id && m.id === id) ||
            (list.length === 1 &&
              (label(list[0]) === label(trigger) || trigger.getAttribute('aria-expanded') === 'true') &&
              list[0])
          );
        });
        show = opened && action(opened, direct);
      }
      if (!show || !valid() || !node.isConnected) return '';
      show.click();
      return await pauseUntil(() => {
        if (!valid()) return '';
        const anchor = parent.children[position];
        if (!anchor || (anchor !== node && old.has(anchor))) return '';
        const candidate = anchor.matches('[data-language="mermaid" i]')
          ? anchor
          : anchor.querySelector('[data-language="mermaid" i]') ||
            (anchor === node && node.querySelector('code') && node);
        if (!candidate || (candidate !== node && old.has(candidate))) return '';
        slot = candidate;
        return directSource(candidate);
      }, 1500);
    } finally {
      if (valid() && slot?.isConnected) {
        const preview = action(slot, /^(preview|预览|預覽|show diagram|显示图表|顯示圖表)$/i);
        if (preview) {
          preview.click();
          await pauseUntil(
            () => !slot.isConnected || !!parent.querySelector('[data-chatgpt-mermaid-preview]'),
            450,
          );
        }
      }
      if (
        opened?.isConnected &&
        (opened.contains(document.activeElement) || trigger?.getAttribute('aria-expanded') === 'true')
      ) {
        opened.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      }
    }
  }
  const diagrams = (roots) =>
    outer(
      roots
        .flatMap((r) => [r, ...r.querySelectorAll(S.diagram)])
        .filter((x) => x.matches(S.diagram) && !x.closest('[hidden],[inert]')),
    );
  async function prepare(turn, key) {
    const valid = () =>
      turn.isConnected &&
      identity(turn) === key &&
      !turn.matches(S.generating) &&
      !turn.querySelector(S.generating);
    const initial = bodies(turn);
    if (!valid() || !initial.length) throw Error('回答还在生成或页面已切换，请稍后重试。');
    const expected = diagrams(initial);
    const count = expected.length;
    const results = [];
    for (let i = 0; i < count; i++) {
      const set = diagrams(bodies(turn));
      if (!valid() || set.length !== count || set[i] !== expected[i])
        throw Error('图表已变化，请重试。');
      const node = set[i];
      const src = directSource(node);
      results.push(src || (await reveal(node, valid)));
      if (!src) {
        const after = diagrams(bodies(turn));
        if (expected.some((prev, j) => j !== i && after[j] !== prev))
          throw Error('图表顺序已变化，请重新复制。');
        expected[i] = after[i];
      }
    }
    const roots = bodies(turn);
    const live = diagrams(roots);
    if (!valid() || !roots.length || live.length !== count || live.some((n, i) => n !== expected[i]))
      throw Error('回答已更新，请重试。');
    return { roots, sources: new Map(live.map((n, i) => [n, results[i]])) };
  }
  globalThis.CFN = { S, bodies, findTurns, identity, readCode, directSource, prepare };
})();
