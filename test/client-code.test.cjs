const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { clientScript } = require('../client-code');

const root = path.join(__dirname, '..');

test('browser scripts are sent short, without comments, and still parse', async () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const files = [...html.matchAll(/src="\.\/([\w-]+\.js)/g)].map((match) => match[1]);
  assert.ok(files.includes('app.js'));
  for (const file of files) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    const code = await clientScript(root, path.join(root, file));
    assert.ok(code.length < source.length * 0.85, `${file} was not minified`);
    assert.doesNotThrow(() => new vm.Script(code), file);
  }
});

test('names other scripts use from app.js are kept', async () => {
  const code = await clientScript(root, path.join(root, 'app.js'));
  for (const name of ['authState', 'isVipUser', 'enableLockScreenPush', 'pushBlocker', 'authPost']) {
    assert.match(code, new RegExp(`\\b${name}\\b`));
  }
  assert.doesNotMatch(code, /buildTradeSignal/);
});
