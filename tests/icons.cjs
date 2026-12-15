// Rasterize the extension's two-page icon at each Chrome toolbar resolution.
process.env.PLAYWRIGHT_BROWSERS_PATH = '0';
const { chromium } = require('playwright');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({ channel: 'chromium', headless: true });
  try {
    const page = await browser.newPage();
    for (const size of [16, 32, 48, 128]) {
      await page.setViewportSize({ width: size, height: size });
      await page.setContent(
        '<style>body{margin:0}</style><svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">' +
          '<rect x="1" y="1" width="62" height="62" rx="15" fill="#10594c"/>' +
          '<path d="M19 42h-2a4 4 0 0 1-4-4V17a4 4 0 0 1 4-4h19a4 4 0 0 1 4 4v2" fill="none" stroke="#84d9be" stroke-width="4"/>' +
          '<rect x="22" y="22" width="30" height="32" rx="5" fill="#fff"/>' +
          '<path d="M30 31h14M30 38h14M30 45h8" stroke-linecap="round" stroke-width="3.3" stroke="#10594c"/></svg>',
      );
      await page.screenshot({
        omitBackground: true,
        path: path.join(__dirname, '../extension/icon' + size + '.png'),
      });
    }
  } finally {
    await browser.close();
  }
})();
