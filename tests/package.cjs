const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const cwd = path.resolve(__dirname, '../extension');
const manifest = require('../extension/manifest.json');
const files = [
  'manifest.json',
  ...manifest.content_scripts[0].js,
  ...Object.values(manifest.icons || {}),
];
const output = path.resolve(cwd, '../Copy-for-Notion.zip');
const tmp = path.resolve(cwd, '../.Copy-for-Notion-' + process.pid + '.zip');
execFileSync('zip', ['-q', '-X', tmp, ...files], { cwd });
execFileSync('unzip', ['-tq', tmp]);
fs.renameSync(tmp, output);
console.log('Packaged', output, fs.statSync(output).size, 'bytes');
