// Vercel function: tells the app which speech engine is available. Never returns the key itself.
module.exports = (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    sarvam: Boolean(process.env.SARVAM_API_KEY),
    sttModel: process.env.SARVAM_STT_MODEL || 'saaras:v4',
    ttsModel: process.env.SARVAM_TTS_MODEL || 'bulbul:v4-flash'
  });
};
