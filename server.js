'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 4173);
// Localhost-only by default. Change HOST only when deploying behind proper authentication.
const HOST = process.env.HOST || '127.0.0.1';
const MODEL = process.env.OPENAI_MODEL || 'gpt-5.5';
const API_KEY = process.env.OPENAI_API_KEY || '';
const MAX_BODY = 1_000_000;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = Number(process.env.RATE_LIMIT_PER_MINUTE || 12);
const rateMap = new Map();

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8' };
function send(res, status, obj) {
  const data = typeof obj === 'string' ? obj : JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': typeof obj === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy': "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'self'"
  });
  res.end(data);
}
function checkRate(req) {
  const now = Date.now();
  const ip = req.socket.remoteAddress || 'unknown';
  const recent = (rateMap.get(ip) || []).filter(t => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) { rateMap.set(ip, recent); return false; }
  recent.push(now); rateMap.set(ip, recent);
  if (rateMap.size > 5000) for (const [k, a] of rateMap) if (!a.length || now - a[a.length - 1] > RATE_WINDOW_MS) rateMap.delete(k);
  return true;
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('Request body too large (max 1 MB)'), { status: 413 })); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { reject(Object.assign(new Error('Invalid JSON request'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}
function extractOutputText(response) {
  if (typeof response.output_text === 'string' && response.output_text.trim()) return response.output_text.trim();
  const pieces = [];
  for (const item of response.output || []) {
    if (item.type === 'message' && Array.isArray(item.content)) {
      for (const c of item.content) if (c.type === 'output_text' && typeof c.text === 'string') pieces.push(c.text);
    }
  }
  return pieces.join('\n').trim();
}
const TASKS = new Set(['story', 'story-audit', 'script', 'scene', 'image', 'video', 'qc']);
const SYSTEM_INSTRUCTIONS = `You are SUDLOR AI Story Studio, an expert Thai vertical-short-drama showrunner, script editor, script supervisor, cinematography prompt engineer, and continuity controller. Reply primarily in Thai unless prompt output needs English technical language. Respect all supplied facts and character identity locks. Never claim to have generated actual images or videos. Avoid generic filler. Optimize for short vertical live-action storytelling: clear hook, causal beats, playable action, concise dialogue, precise scene timing, and continuity. If asked to audit, be a rigorous devil's advocate and label uncertain assumptions. Return usable production material, not a discussion about how you will do it.`;
async function generate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw Object.assign(new Error('Request must be a JSON object'), { status: 400 });
  const task = String(body.task || 'story');
  if (!TASKS.has(task)) throw Object.assign(new Error('Unsupported task type'), { status: 400 });
  const prompt = String(body.prompt || '');
  if (!prompt.trim()) throw Object.assign(new Error('Prompt is required'), { status: 400 });
  if (prompt.length > 45_000) throw Object.assign(new Error('Prompt too large (max 45,000 characters)'), { status: 413 });
  if (!API_KEY) throw Object.assign(new Error('AI API is not configured. Set OPENAI_API_KEY in the server environment, then restart the app.'), { status: 503 });
  const requestId = crypto.randomUUID();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);
  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST', signal: controller.signal,
      headers: { 'Authorization': `Bearer ${API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, instructions: SYSTEM_INSTRUCTIONS, input: prompt, max_output_tokens: 5000, store: false })
    });
    const rawText = await response.text();
    let data; try { data = JSON.parse(rawText); } catch { data = {}; }
    if (!response.ok) {
      const apiMessage = data?.error?.message || `Upstream API returned HTTP ${response.status}`;
      console.error(`[${requestId}] OpenAI API error ${response.status}: ${apiMessage}`);
      throw Object.assign(new Error(response.status === 401 ? 'API key was rejected. Check the key and project permissions.' : response.status === 429 ? 'AI rate limit or quota exceeded. Check API usage/billing, then retry.' : `AI API error: ${apiMessage}`), { status: response.status === 429 ? 429 : 502 });
    }
    const text = extractOutputText(data);
    if (!text) throw Object.assign(new Error('AI returned no text output. Try again or reduce the prompt size.'), { status: 502 });
    return { text, model: data.model || MODEL, requestId };
  } catch (err) {
    if (err.name === 'AbortError') throw Object.assign(new Error('AI request timed out after 90 seconds'), { status: 504 });
    throw err;
  } finally { clearTimeout(timeout); }
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'GET' && url.pathname === '/api/health') {
    return send(res, 200, { ok: true, configured: Boolean(API_KEY), model: MODEL, mode: API_KEY ? 'ai' : 'local-template', version: '1.0.0' });
  }
  if (req.method === 'POST' && url.pathname === '/api/generate') {
    if (!checkRate(req)) return send(res, 429, { error: 'Too many requests. Please wait before trying again.' });
    try { const body = await readBody(req); const result = await generate(body); return send(res, 200, result); }
    catch (err) { return send(res, err.status || 500, { error: err.message || 'Unexpected server error' }); }
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' });
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';
  if (pathname !== '/index.html') return send(res, 404, 'Not found');
  const resolved = path.join(ROOT, 'index.html');
  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) return send(res, 404, 'Not found');
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'self'" });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(resolved).pipe(res);
  });
});
server.listen(PORT, HOST, () => console.log(`SUDLOR AI Story Studio running at http://${HOST}:${PORT} | AI ${API_KEY ? 'configured' : 'not configured (local templates only)'}`));
server.on('error', err => { console.error(err); process.exitCode = 1; });
