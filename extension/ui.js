(() => {
  'use strict';
  const { findTurns, identity, prepare, convert, payload, copy } = CFN;
  const css =
    ':host{all:initial;color:light-dark(#27272a,#ededed);color-scheme:light dark;font:13px/1.45 system-ui,sans-serif}*{box-sizing:border-box}button{font:inherit;color:inherit;cursor:pointer;border:none;background:transparent;border-radius:7px;padding:6px 9px;white-space:nowrap}button:hover,button:focus-visible{background:light-dark(#0001,#fff2)}button:focus-visible{outline:2px solid #399884}.bar{display:inline-flex;align-items:center;border-radius:9px;border:1px solid light-dark(#0002,#fff2);font-weight:550;white-space:nowrap}.bar button{padding:4px 7px;font-size:12px}.bar button+button{border-left:1px solid light-dark(#0002,#fff2);border-radius:0 7px 7px 0}.panel{position:fixed;border:1px solid light-dark(#ddd,#444);background:light-dark(white,#272729);box-shadow:0 6px 25px #0002;border-radius:13px;padding:6px;max-height:min(60vh,450px);overflow:auto;max-width:calc(100vw - 24px)}.menu button{display:block;width:100%;text-align:left;padding:8px 12px}.note{bottom:22px;left:50%;transform:translateX(-50%);width:max-content;max-width:min(440px,92vw);padding:13px 16px;overflow-wrap:anywhere}.note strong{display:block;padding-right:24px}.note p{margin:6px 0 0}.note button{color:light-dark(#116451,#a1ead8);margin-top:5px}.note .close{position:absolute;right:6px;top:3px;margin:0;font-size:18px}@media(max-width:560px){.bar .wide{display:none}}';
  const labels = {
    notion: 'Copy for Notion',
    md: '复制标准 Markdown',
    html: '复制富文本 HTML',
    plain: '复制纯文本',
    save: '保存为 Markdown 文件',
  };
  function make(tag, text, cls) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function ui(type) {
    const host = make('span');
    host.dataset.cfnUi = type;
    host.style.cssText =
      type === 'bar'
        ? 'display:inline-flex;align-items:center;margin-inline:4px;flex-shrink:0;color-scheme:inherit'
        : 'position:fixed;inset:0 auto auto 0;z-index:2147483646;color-scheme:inherit';
    const root = host.attachShadow({ mode: 'open' });
    root.append(make('style', css));
    return { host, root };
  }
  const btn = (text, fn) => {
    const b = make('button', text);
    b.type = 'button';
    b.onclick = (e) => {
      e.stopPropagation();
      if (e.isTrusted) fn(e);
    };
    return b;
  };
  function download(blob, name) {
    const a = make('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  async function snapshot({ visual, name }, i) {
    const canvas = make('canvas');
    let source = visual;
    if (visual.localName === 'svg') {
      const svg = visual.cloneNode(true);
      svg
        .querySelectorAll(
          'script,iframe,object,embed,video,audio,animate,animateMotion,animateTransform,set,image,link',
        )
        .forEach((n) => n.remove());
      for (const n of [svg, ...svg.querySelectorAll('*')]) {
        for (const { name, value } of [...n.attributes]) {
          if (/^on|^src|^formaction/i.test(name) || (/href$/i.test(name) && !value.startsWith('#')))
            n.removeAttribute(name);
        }
      }
      const rect = visual.getBoundingClientRect();
      svg.setAttribute('width', Math.ceil(rect.width || visual.viewBox?.baseVal?.width || 800));
      svg.setAttribute('height', Math.ceil(rect.height || visual.viewBox?.baseVal?.height || 480));
      source = new Image();
      source.src =
        'data:image/svg+xml;charset=utf-8,' +
        encodeURIComponent(new XMLSerializer().serializeToString(svg));
      await source.decode();
    }
    const w = source.naturalWidth || source.width,
      h = source.naturalHeight || source.height;
    if (!w || !h) throw Error();
    const scale = Math.min(1, 4096 / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    const png = await new Promise((resolve) => canvas.toBlob(resolve));
    if (!png) throw Error();
    download(png, name + '-' + (i + 1) + '.png');
  }
  let menu = null,
    notice = null,
    busy = false;
  function message(title, lines = [], actions = [], ttl = 0) {
    notice?.remove();
    const { host, root } = ui('message');
    notice = host;
    const body = make('div', '', 'panel note');
    body.setAttribute('role', 'status');
    const close = btn('×', () => host.remove());
    close.className = 'close';
    close.ariaLabel = '关闭';
    body.append(make('strong', title), close);
    lines.forEach((line) => body.append(make('p', line)));
    actions.forEach(([label, fn]) => body.append(btn(label, fn)));
    root.append(body);
    document.body.append(host);
    if (ttl) setTimeout(() => host.remove(), ttl);
  }
  function dismiss() {
    if (menu) {
      menu.toggle.setAttribute('aria-expanded', 'false');
      menu.host.remove();
      menu = null;
    }
  }
  async function run(turn, mode, button) {
    if (busy) return;
    dismiss();
    busy = true;
    const id = identity(turn);
    button.setAttribute('aria-busy', 'true');
    const timer = setTimeout(() => message('正在读取当前回答…'), 400);
    try {
      const { roots, sources } = await prepare(turn, id);
      const doc = convert(roots, sources);
      const warnings = [...doc.warnings];
      if (mode === 'html' && roots.some((el) => el.querySelector(CFN.S.equation)))
        warnings.push('富文本中的公式以 TeX 保留。需要原生公式时，请选 Copy for Notion。');
      const save = () =>
        download(
          new Blob([payload(doc, 'md')['text/plain']], { type: 'text/markdown;charset=utf-8' }),
          'ChatGPT-' + new Date().toISOString().slice(0, 10) + '.md',
        );
      const actions = doc.assets.map((asset, i) => [
        '另存' + asset.name + ' ' + (i + 1),
        async () => {
          try {
            await snapshot(asset, i);
          } catch {
            message(
              '无法导出这张图片',
              ['图片不可访问或受到跨域限制，请用图表原生下载或手动截图。'],
              actions,
            );
          }
        },
      ]);
      if (mode !== 'save') actions.push(['另存 Markdown', save]);
      if (!turn.isConnected || identity(turn) !== id) throw Error('页面已切换，请重新选择回答。');
      clearTimeout(timer);
      if (mode === 'save') save();
      else {
        const values = payload(doc, mode);
        try {
          await copy(values);
        } catch {
          message('剪贴板写入失败', ['检查浏览器权限，或另存 Markdown 文件。'], actions);
          return;
        }
      }
      const result =
        mode === 'save'
          ? '已请求保存文件'
          : mode === 'notion'
            ? '已复制，可粘贴到 Notion'
            : '已复制' + labels[mode].slice(2);
      if (warnings.length) message(result + ' · 请核对', warnings, actions);
      else message(result, [], [], 2200);
    } catch (error) {
      message('未复制', [error.message || '页面结构已变化，请刷新后重试。']);
    } finally {
      clearTimeout(timer);
      busy = false;
      button.removeAttribute('aria-busy');
    }
  }
  function attach({ turn, parent, native }) {
    const { host, root } = ui('bar');
    const bar = make('span', '', 'bar');
    const main = btn('', () => run(turn, 'notion', main));
    main.ariaLabel = labels.notion;
    main.title = 'Copy for Notion · 复制当前回答';
    main.append(make('span', 'Copy for ', 'wide'), document.createTextNode('Notion'));
    const toggle = btn('⌄', () => {
      const wasOpen = menu?.toggle === toggle;
      dismiss();
      if (wasOpen) return;
      const panel = ui('options'),
        list = make('div', '', 'panel menu');
      for (const [mode, label] of Object.entries(labels))
        list.append(btn(label, () => run(turn, mode, main)));
      panel.root.append(list);
      document.body.append(panel.host);
      const r = toggle.getBoundingClientRect();
      list.style.left =
        Math.max(10, Math.min(innerWidth - list.offsetWidth - 10, r.right - list.offsetWidth)) + 'px';
      list.style.top =
        (r.bottom + list.offsetHeight + 10 < innerHeight
          ? r.bottom + 6
          : Math.max(8, r.top - list.offsetHeight - 6)) + 'px';
      menu = { ...panel, toggle };
      toggle.setAttribute('aria-expanded', 'true');
      list.firstElementChild.focus({ preventScroll: true });
    });
    toggle.ariaLabel = '更多复制格式';
    toggle.title = '更多复制格式';
    toggle.setAttribute('aria-expanded', 'false');
    bar.append(main, toggle);
    root.append(bar);
    if (native?.parentElement === parent) native.after(host);
    else parent.append(host);
    return host;
  }
  const mounted = new Map();
  function refresh() {
    for (const el of document.querySelectorAll('[data-cfn-ui="bar"]')) {
      if (!el.shadowRoot) el.remove();
    }
    const targets = findTurns(document),
      active = new Set(targets.map((x) => x.turn));
    for (const [turn, host] of mounted) {
      if (!active.has(turn) || !host.isConnected || !turn.contains(host)) {
        host.remove();
        mounted.delete(turn);
      }
    }
    for (const entry of targets) {
      const current = mounted.get(entry.turn);
      if (current?.parentElement === entry.parent) continue;
      current?.remove();
      mounted.set(entry.turn, attach(entry));
    }
    if (menu && !menu.toggle.isConnected) dismiss();
  }
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (menu && !e.composedPath().includes(menu.host) && !e.composedPath().includes(menu.toggle))
        dismiss();
    },
    true,
  );
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      menu?.toggle.focus({ preventScroll: true });
      dismiss();
      notice?.remove();
    }
  });
  window.addEventListener('resize', dismiss);
  let queued = false;
  const watcher = new MutationObserver((records) => {
    if (
      queued ||
      !records.some(
        (r) =>
          [...r.addedNodes, ...r.removedNodes].some(
            (n) => n.nodeType === 1 && !n.matches('[data-cfn-ui]'),
          ) || [...r.removedNodes].some((n) => n.dataset?.cfnUi === 'bar'),
      )
    )
      return;
    queued = true;
    setTimeout(() => {
      queued = false;
      refresh();
    }, 100);
  });
  watcher.observe(document.body, { childList: true, subtree: true });
  refresh();
})();
