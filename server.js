// Naap server: serves the app and proxies speech calls so API keys never reach the browser.
// No npm dependencies: runs on plain Node 18+.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const SARVAM_API_KEY = process.env.SARVAM_API_KEY || '';
const STT_MODEL = process.env.SARVAM_STT_MODEL || 'saaras:v4';
const TTS_MODEL = process.env.SARVAM_TTS_MODEL || 'bulbul:v4-flash';
const TTS_SPEAKER = process.env.SARVAM_TTS_SPEAKER || '';
const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

function send(res, status, body, type) {
  res.writeHead(status, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function stt(req, res) {
  if (!SARVAM_API_KEY) return send(res, 503, { error: 'key not set', hint: 'Set SARVAM_API_KEY in .env, or use Chrome speech (default).' });
  const audio = await readBody(req, 5 * 1024 * 1024);
  const form = new FormData();
  form.append('file', new Blob([audio], { type: req.headers['content-type'] || 'audio/webm' }), 'utterance.webm');
  form.append('model', STT_MODEL);
  form.append('language_code', 'hi-IN');
  const r = await fetch('https://api.sarvam.ai/speech-to-text', { method: 'POST', headers: { 'api-subscription-key': SARVAM_API_KEY }, body: form });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return send(res, 502, { error: 'stt failed', status: r.status, detail: j });
  send(res, 200, { transcript: j.transcript || '', language: j.language_code || 'hi-IN' });
}

async function tts(req, res) {
  if (!SARVAM_API_KEY) return send(res, 503, { error: 'key not set' });
  const { text, lang } = JSON.parse((await readBody(req, 64 * 1024)).toString() || '{}');
  if (!text) return send(res, 400, { error: 'text required' });
  const base = { text: String(text).slice(0, 2400), model: TTS_MODEL };
  if (TTS_SPEAKER) base.speaker = TTS_SPEAKER;
  const call = body => fetch('https://api.sarvam.ai/text-to-speech', { method: 'POST', headers: { 'api-subscription-key': SARVAM_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  // The language field name has changed between API versions; try the current one, then the older one.
  let r = await call(Object.assign({ language_code: lang || 'hi-IN' }, base));
  if (!r.ok) r = await call(Object.assign({ target_language_code: lang || 'hi-IN' }, base));
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.audios || !j.audios[0]) return send(res, 502, { error: 'tts failed', status: r.status });
  send(res, 200, { audio: j.audios[0] });
}

function serveStatic(req, res) {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  const file = path.normalize(path.join(PUBLIC, url === '/' ? 'index.html' : url));
  if (!file.startsWith(PUBLIC)) return send(res, 403, { error: 'forbidden' });
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, { error: 'not found' });
    send(res, 200, data, TYPES[path.extname(file)] || 'application/octet-stream');
  });
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.url === '/api/config') return send(res, 200, { sarvam: Boolean(SARVAM_API_KEY), sttModel: STT_MODEL, ttsModel: TTS_MODEL });
    if (req.url === '/healthz') return send(res, 200, { ok: true });
    if (req.url === '/api/stt' && req.method === 'POST') return await stt(req, res);
    if (req.url === '/api/tts' && req.method === 'POST') return await tts(req, res);
    if (req.method === 'GET') return serveStatic(req, res);
    send(res, 405, { error: 'method not allowed' });
  } catch (e) {
    send(res, 500, { error: 'server error', detail: String(e.message || e) });
  }
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Naap running on http://localhost:${PORT} (speech: ${SARVAM_API_KEY ? 'Sarvam' : 'Chrome Web Speech, Sarvam key not set'})`));
}
module.exports = server;
