// Vercel function: Hindi text in, natural voice out (Sarvam bulbul). Text should be Devanagari.
const KEY = process.env.SARVAM_API_KEY || '';
const MODEL = process.env.SARVAM_TTS_MODEL || 'bulbul:v4-flash';
const SPEAKER = process.env.SARVAM_TTS_SPEAKER || '';

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!KEY) return res.status(503).json({ error: 'key not set' });
  try {
    const body = typeof req.body === 'object' && req.body ? req.body : JSON.parse(req.body || '{}');
    const text = String(body.text || '').slice(0, 2400);
    if (!text) return res.status(400).json({ error: 'text required' });
    const base = { text, model: MODEL };
    if (SPEAKER) base.speaker = SPEAKER;
    const call = b => fetch('https://api.sarvam.ai/text-to-speech', { method: 'POST', headers: { 'api-subscription-key': KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    // The language field name changed between API versions; try the current one, then the older one.
    let r = await call(Object.assign({ language_code: body.lang || 'hi-IN' }, base));
    if (!r.ok) r = await call(Object.assign({ target_language_code: body.lang || 'hi-IN' }, base));
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.audios || !j.audios[0]) return res.status(502).json({ error: 'tts failed', status: r.status });
    res.status(200).json({ audio: j.audios[0] });
  } catch (e) {
    res.status(500).json({ error: 'tts error', detail: String(e.message || e) });
  }
};
