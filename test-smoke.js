'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const ROOT = __dirname;
const PORT = 4189;
const HTML = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const match = HTML.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(match, 'inline application script exists');
new vm.Script(match[1], { filename: 'index-inline.js' });
assert.match(HTML, /data-section="overview"/);
assert.match(HTML, /data-section="story"/);
assert.match(HTML, /data-section="characters"/);
assert.match(HTML, /data-section="scenes"/);
assert.match(HTML, /data-section="prompts"/);
assert.match(HTML, /data-section="quality"/);
assert.match(HTML, /function imageTemplate\(/);
assert.match(HTML, /function videoTemplate\(/);
assert.match(HTML, /function normalizeProject\(/);

(async () => {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', OPENAI_API_KEY: '' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let childOutput = '';
  child.stdout.on('data', d => childOutput += d.toString());
  child.stderr.on('data', d => childOutput += d.toString());
  const base = `http://127.0.0.1:${PORT}`;
  try {
    let ready = false;
    for (let i = 0; i < 50; i++) {
      try { const r = await fetch(`${base}/api/health`); if (r.ok) { ready = true; break; } } catch {}
      await new Promise(r => setTimeout(r, 100));
    }
    assert.ok(ready, `server did not start. Output: ${childOutput}`);
    const health = await (await fetch(`${base}/api/health`)).json();
    assert.equal(health.ok, true);
    assert.equal(health.configured, false);
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get('content-type'), /text\/html/);
    assert.match(await home.text(), /SUDLOR AI Story Studio/);
    assert.equal((await fetch(`${base}/server.js`)).status, 404, 'server source must not be served');
    assert.equal((await fetch(`${base}/package.json`)).status, 404, 'package metadata must not be served');
    const noKey = await fetch(`${base}/api/generate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: 'story', prompt: 'smoke test' }) });
    assert.equal(noKey.status, 503, 'AI endpoint clearly reports missing server-side key');
    const badTask = await fetch(`${base}/api/generate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ task: 'not-a-task', prompt: 'smoke test' }) });
    assert.equal(badTask.status, 400, 'unsupported AI tasks are rejected');
    const malformed = await fetch(`${base}/api/generate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{bad json' });
    assert.equal(malformed.status, 400, 'malformed JSON is rejected');
    console.log('PASS: inline JS syntax');
    console.log('PASS: required workflow sections and prompt builders present');
    console.log('PASS: HTTP home + API health');
    console.log('PASS: internal source paths return 404');
    console.log('PASS: missing API key, unsupported task and malformed JSON handled explicitly');
  } catch (err) {
    console.error('FAIL:', err.stack || err);
    process.exitCode = 1;
  } finally {
    child.kill('SIGTERM');
  }
})();
