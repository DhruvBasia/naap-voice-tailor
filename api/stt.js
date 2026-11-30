// Vercel function: one recorded utterance in, Hindi transcript out (Sarvam saaras).
const KEY = process.env.SARVAM_API_KEY || '';
const MODEL = process.env.SARVAM_STT_MODEL || 'saaras:v4';

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!KEY) return res.status(503).json({ error: 'key not set', hint: 'Add SARVAM_API_KEY in the Vercel project settings.' });
  try {
    const audio = await readBody(req, 5 * 1024 * 1024);
    const form = new FormData();
    form.append('file', new Blob([audio], { type: req.headers['content-type'] || 'audio/webm' }), 'utterance.webm');
    form.append('model', MODEL);
    form.append('language_code', 'hi-IN');
    const r = await fetch('https://api.sarvam.ai/speech-to-text', { method: 'POST', headers: { 'api-subscription-key': KEY }, body: form });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(502).json({ error: 'stt failed', status: r.status, detail: j });
    res.status(200).json({ transcript: j.transcript || '', language: j.language_code || 'hi-IN' });
  } catch (e) {
    res.status(500).json({ error: 'stt error', detail: String(e.message || e) });
  }
};
