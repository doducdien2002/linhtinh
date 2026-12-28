// The browser's JavaScript is sent minified: comments removed and names
// shortened, so the page works the same but is hard to read. The files in the
// project stay as written. The real formulas never leave the server; this only
// covers the drawing and interface code, which every website has to send.
const fs = require('fs');
const path = require('path');
const { minify } = require('terser');

const cache = new Map(); // file -> { stamp, code }

// Names other pages/scripts mention must keep their spelling: the scripts
// share app.js's top-level names.
function namesUsedOutside(root, file) {
  const names = new Set();
  for (const entry of fs.readdirSync(root)) {
    if (entry === file || !/\.(js|html)$/.test(entry)) continue;
    const text = fs.readFileSync(path.join(root, entry), 'utf8');
    for (const name of text.match(/[A-Za-z_$][\w$]*/g) || []) names.add(name);
  }
  return [...names];
}

async function clientScript(root, filePath) {
  const { mtimeMs, size } = await fs.promises.stat(filePath);
  const stamp = `${mtimeMs}:${size}`;
  const known = cache.get(filePath);
  if (known?.stamp === stamp) return known.code;
  const source = await fs.promises.readFile(filePath, 'utf8');
  const file = path.relative(root, filePath);
  // Only app.js: two scripts with the same short top-level names would clash.
  const toplevel = file === 'app.js';
  let code = source;
  try {
    const result = await minify(source, {
      compress: { passes: 2 },
      mangle: toplevel ? { toplevel: true, reserved: namesUsedOutside(root, file) } : true,
      format: { comments: false },
    });
    code = result.code || source;
  } catch (error) {
    // A working page matters more than a short one.
    console.warn(`Could not minify ${file}: ${error.message}`);
  }
  cache.set(filePath, { stamp, code });
  return code;
}

module.exports = { clientScript };
