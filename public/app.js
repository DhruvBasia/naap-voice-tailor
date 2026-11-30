// Naap app: voice loop, order state machine, readback and slip.
(function () {
  'use strict';
  const P = window.NaapParser;
  const $ = s => document.querySelector(s);
  const ANDROID = /Android/i.test(navigator.userAgent || '');

  // ---------- Storage (stays on the tailor's phone) ----------
  const store = {
    load() { try { return JSON.parse(localStorage.getItem('naap-db')) || null; } catch { return null; } },
    save(db) { try { localStorage.setItem('naap-db', JSON.stringify(db)); } catch {} }
  };
  let db = store.load() || { nextOrderNo: 47, rate: 400, orders: [], customers: {} };

  // ---------- State ----------
  const S = { mode: 'idle', order: null, asked: null, questions: [], lastField: null, lastPrompt: '', listening: false, paused: false, taps: 0, silenceTimer: null };
  let config = { sarvam: false };

  // ---------- Speech out ----------
  let speaking = false;
  async function say(hi, roman) {
    S.lastPrompt = hi;
    render();
    $('#appSays').textContent = roman || hi;
    speaking = true;
    setMicUI();
    pauseRecognition();
    try {
      if (config.sarvam) {
        const r = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: hi, lang: 'hi-IN' }) });
        if (r.ok) {
          const { audio } = await r.json();
          await playBase64(audio);
        } else await speakBrowser(hi);
      } else await speakBrowser(hi);
    } catch { /* screen text is enough */ }
    speaking = false;
    setMicUI();
    resumeRecognition();
  }
  function speakBrowser(text) {
    return new Promise(res => {
      if (!('speechSynthesis' in window)) return res();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'hi-IN'; u.rate = 0.95;
      const v = speechSynthesis.getVoices().find(v => v.lang === 'hi-IN');
      if (v) u.voice = v;
      u.onend = res; u.onerror = res;
      speechSynthesis.speak(u);
      // Some phones never fire onend; never block listening longer than the sentence needs
      setTimeout(res, Math.min(9000, 1200 + text.length * 75));
    });
  }
  function playBase64(b64) {
    return new Promise(res => { const a = new Audio('data:audio/mp3;base64,' + b64); a.onended = res; a.onerror = res; a.play().catch(res); });
  }
  function chime() {
    try {
      const c = new (window.AudioContext || window.webkitAudioContext)();
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(c.destination);
      o.start(); o.stop(c.currentTime + 0.12);
    } catch {}
  }

  // ---------- Speech in ----------
  // Without a key: Chrome's Web Speech API (hi-IN). With SARVAM_API_KEY: record each utterance and send it to /api/stt.
  let recog = null, mediaRec = null, vadStop = null;
  function startListening() {
    S.listening = true; S.paused = false;
    setMicUI();
    if (config.sarvam && navigator.mediaDevices) return startSarvamLoop();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setStatus('Is browser mein awaaz nahi chalegi. Chrome kholiye, ya neeche likh kar dekhiye.'); return; }
    recog = new SR();
    // Android Chrome repeats results in continuous mode, so there we listen one phrase at a time and restart.
    recog.lang = 'hi-IN'; recog.continuous = !ANDROID; recog.interimResults = true; recog.maxAlternatives = 1;
    recog.onresult = e => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalHeard(r[0].transcript);
        else interim += r[0].transcript;
      }
      if (interim) $('#heard').textContent = interim;
    };
    recog.onerror = e => {
      const msg = {
        'not-allowed': 'Mic ki permission band hai. Address bar ke taale (lock) par tap karke mic allow karein.',
        'service-not-allowed': 'Is browser mein awaaz pehchanna band hai. Google Chrome mein kholiye.',
        'audio-capture': 'Mic nahi mila. Earphone ya mic jodkar phir koshish karein.',
        'network': 'Awaaz pehchanne ke liye internet chahiye. Network check karein.',
        'language-not-supported': 'Is browser mein Hindi awaaz nahi chalti. Google Chrome mein kholiye.'
      }[e.error];
      if (msg) { setStatus(msg); if (e.error !== 'network') { S.listening = false; setMicUI(); } }
    };
    recog.onend = () => { if (S.listening && !S.paused && !speaking) setTimeout(() => { if (S.listening && !S.paused && !speaking) try { recog.start(); } catch {} }, 250); };
    try { recog.start(); } catch {}
  }
  function stopListening() {
    S.listening = false;
    setMicUI();
    if (recog) try { recog.stop(); } catch {}
    if (vadStop) vadStop();
  }
  function pauseRecognition() { if (recog) try { recog.abort(); } catch {} }
  function resumeRecognition() { if (S.listening && !S.paused && recog) setTimeout(() => { try { recog.start(); } catch {} }, 200); }

  // Chrome can deliver the same final phrase twice; ignore an exact repeat within 2.5 s
  let lastFinal = '', lastFinalAt = 0;
  function finalHeard(text) {
    const t = (text || '').trim();
    if (!t) return;
    if (t === lastFinal && Date.now() - lastFinalAt < 2500) return;
    lastFinal = t; lastFinalAt = Date.now();
    handleUtterance(t);
  }

  async function startSarvamLoop() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser(); an.fftSize = 1024; src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    let recording = false, chunks = [], lastVoice = 0, startAt = 0;
    const rec = new MediaRecorder(stream, { mimeType: 'audio/webm' });
    rec.ondataavailable = e => chunks.push(e.data);
    rec.onstop = async () => {
      const blob = new Blob(chunks, { type: 'audio/webm' }); chunks = [];
      if (blob.size < 2000) return;
      setStatus('Sun liya, samajh rahi hoon…');
      try {
        const r = await fetch('/api/stt', { method: 'POST', headers: { 'Content-Type': 'audio/webm' }, body: blob });
        const j = await r.json();
        if (j.transcript) handleUtterance(j.transcript); else setStatus('Phir se boliye.');
      } catch { setStatus('Network nahi hai. Phir se boliye.'); }
    };
    let alive = true;
    vadStop = () => { alive = false; stream.getTracks().forEach(t => t.stop()); ctx.close(); };
    (function tick() {
      if (!alive) return;
      an.getByteTimeDomainData(buf);
      let sum = 0; for (const v of buf) sum += (v - 128) * (v - 128);
      const rms = Math.sqrt(sum / buf.length);
      const now = performance.now();
      if (!speaking && !S.paused && rms > 6) { lastVoice = now; if (!recording) { recording = true; startAt = now; rec.start(); } }
      if (recording && (now - lastVoice > 800 || now - startAt > 25000)) { recording = false; rec.stop(); }
      requestAnimationFrame(tick);
    })();
  }

  // ---------- Order helpers ----------
  function newOrder(customer, base) {
    const o = { no: db.nextOrderNo++, customer, phone: '', measurements: Object.assign({}, base || {}), pending: {}, design: [], rate: db.rate, advance: 0, delivery: null, status: 'open', createdAt: new Date().toISOString() };
    S.order = o; S.questions = []; S.asked = null;
    store.save(db);
    render();
    return o;
  }
  function missingFields() { return P.FIELDS.filter(f => S.order.measurements[f] === undefined && S.order.pending[f] === undefined); }
  function lastSetFor(name) {
    const c = db.customers[(name || '').toLowerCase()];
    return c ? c.measurements : null;
  }
  function setField(field, value, opts) {
    const q = opts && opts.skipCheck ? null : P.checkValue(field, value, S.order, lastSetFor(S.order.customer));
    if (q) { S.order.pending[field] = value; S.questions.push(q); }
    else { delete S.order.pending[field]; S.order.measurements[field] = value; S.lastField = field; chime(); flash(field); }
    render();
  }

  function fmtDate(d) { return d ? new Date(d).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : '—'; }
  function hiDate(d) {
    if (!d) return '';
    const days = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];
    const months = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
    const x = new Date(d); return `${days[x.getDay()]}, ${x.getDate()} ${months[x.getMonth()]}`;
  }

  // ---------- Flow ----------
  async function next() {
    const o = S.order;
    if (!o) return;
    if (S.mode === 'measure' || S.mode === 'missing') {
      const miss = missingFields();
      if (miss.length) {
        S.mode = 'missing'; S.asked = miss[0];
        return say(`${P.FIELD_LABEL_HI[S.asked]} नहीं मिला। कितना?`, `${P.FIELD_LABEL[S.asked]} nahi mila. Kitna?`);
      }
      S.mode = 'questions';
    }
    if (S.mode === 'questions') {
      if (S.questions.length) { const q = S.questions[0]; return say(q.sayHi, q.say); }
      S.mode = 'design';
      return say('डिज़ाइन बोलिए।', 'Design boliye.');
    }
  }

  async function readback() {
    const o = S.order; S.mode = 'readback';
    const parts = P.FIELDS.map(f => `${P.FIELD_LABEL_HI[f]} ${P.inchesToHindi(o.measurements[f])}`);
    const balance = o.rate - o.advance;
    await say(`ऑर्डर ${o.no}। ${parts.join(', ')}। डिज़ाइन: ${o.design.join(', ') || 'सादा'}। डिलीवरी ${hiDate(o.delivery)}। सिलाई ${o.rate}, एडवांस ${o.advance}, बाकी ${balance}। ठीक है?`,
      `Order ${o.no}. ${P.FIELDS.map(f => P.FIELD_LABEL[f] + ' ' + P.inchesToRoman(o.measurements[f])).join(', ')}. Design: ${o.design.join(', ') || 'plain'}. Delivery ${fmtDate(o.delivery)}. Silai ${o.rate}, advance ${o.advance}, baaki ${balance}. Theek hai?`);
  }

  function slipText(o) {
    const lines = [`Naap · Order ${o.no}`, `Customer: ${o.customer}`, '',
      ...P.FIELDS.map(f => `${P.FIELD_LABEL[f]}: ${o.measurements[f]}"`), '',
      `Design: ${o.design.join(', ') || 'plain'}`, `Delivery: ${fmtDate(o.delivery)}`,
      `Silai Rs ${o.rate} · Advance Rs ${o.advance} · Baaki Rs ${o.rate - o.advance}`];
    return lines.join('\n');
  }
  function waLink(phone, text) {
    const p = (phone || '').replace(/\D/g, '');
    return `https://wa.me/${p.length === 10 ? '91' + p : p}?text=${encodeURIComponent(text)}`;
  }

  async function sendSlip() {
    const o = S.order;
    o.status = 'sent'; o.sentAt = new Date().toISOString();
    db.orders.push(o);
    db.customers[o.customer.toLowerCase()] = { name: o.customer, phone: o.phone, measurements: Object.assign({}, o.measurements), lastOrder: o.no };
    store.save(db);
    $('#slipText').textContent = slipText(o);
    $('#slipLink').href = waLink(o.phone, slipText(o));
    $('#slip').hidden = false;
    S.mode = 'sent';
    render();
    await say('स्लिप तैयार है। व्हाट्सएप पर भेजने के लिए बटन दबाइए।', 'Slip taiyaar. WhatsApp button dabaiye.');
  }

  // ---------- Utterance handler ----------
  async function handleUtterance(text) {
    text = (text || '').trim();
    if (!text || speaking) return;
    clearTimeout(S.silenceTimer);
    const r = P.parse(text, { expecting: S.mode === 'phone' ? 'phone' : null });
    const cmd = r.command;
    showUnderstood(text, r);

    if (cmd && cmd.name === 'pause') { S.paused = true; return setStatus('Ruk gayi. "Chalo" boliye.'); }
    if (cmd && cmd.name === 'resume') { S.paused = false; return setStatus('Chal rahi hoon.'); }
    if (S.paused) return;
    if (cmd && cmd.name === 'repeatPrompt') return say(S.lastPrompt);

    if (cmd && cmd.name === 'newOrder') {
      newOrder(cmd.customer);
      S.mode = 'phone';
      return say('नंबर बोलिए।', 'Number boliye.');
    }
    if (cmd && cmd.name === 'repeat') {
      const c = db.customers[(cmd.customer || '').toLowerCase()];
      if (!c) return say(`${cmd.customer} का पुराना नाप नहीं मिला।`, `${cmd.customer} ka purana naap nahi mila.`);
      const o = newOrder(c.name, c.measurements); o.phone = c.phone;
      const changed = cmd.adjust.map(a => { o.measurements[a.field] = (o.measurements[a.field] || 0) + a.delta; return `${P.FIELD_LABEL_HI[a.field]} ${P.inchesToHindi(o.measurements[a.field])}`; });
      S.mode = 'design'; render();
      return say(`पिछला ऑर्डर ${c.lastOrder}। ${changed.join(', ')}${changed.length ? ', ' : ''}बाकी सेम। डिज़ाइन बोलिए।`, `Pichhla order ${c.lastOrder}. ${cmd.adjust.map(a => P.FIELD_LABEL[a.field] + ' ' + P.inchesToRoman(o.measurements[a.field])).join(', ')} baaki same. Design boliye.`);
    }
    if (cmd && cmd.name === 'ready') {
      const o = db.orders.find(x => x.no === cmd.orderNo);
      if (!o) return say(`ऑर्डर ${cmd.orderNo} नहीं मिला।`, `Order ${cmd.orderNo} nahi mila.`);
      o.status = 'ready'; store.save(db);
      const msg = `Namaste ${o.customer} ji, aapka blouse (order ${o.no}) taiyaar hai. Baaki Rs ${o.rate - o.advance}.`;
      $('#slipText').textContent = msg; $('#slipLink').href = waLink(o.phone, msg); $('#slip').hidden = false;
      render();
      return say(`${o.customer} जी को बता रही हूँ। बटन दबाइए।`, `${o.customer} ji ko bata rahi hoon.`);
    }
    if (!S.order) {
      // Measurements without an order: start one instead of ignoring her
      if (!r.measurements.length) return say('पहले "नया ऑर्डर, नाम, ब्लाउज़" बोलिए।', 'Pehle "Naya order, naam, blouse" boliye.');
      newOrder('Grahak');
      S.mode = 'measure';
      setStatus(`Order ${S.order.no} shuru. Naap boliye, phir "Ho gaya".`);
    }
    // The phone number is optional: measurements or "nahi / baad mein" move straight to measuring
    if ((S.mode === 'phone' || S.mode === 'phoneConfirm') && (r.measurements.length || (S.mode === 'phone' && !r.phone && cmd && cmd.name === 'no') || /\b(baad|skip|later)\b/.test(r.tokens.join(' ')))) {
      S.mode = 'measure';
      if (!r.measurements.length) { render(); return say('ठीक है, नाप बोलिए।', 'Theek hai, naap boliye.'); }
    }

    if (cmd && (cmd.name === 'wrong' || cmd.name === 'undo') && S.lastField) {
      const f = S.lastField; delete S.order.measurements[f]; render();
      S.mode = 'missing'; S.asked = f;
      return say(`${P.FIELD_LABEL_HI[f]} फिर से बोलिए।`, `${P.FIELD_LABEL[f]} phir se boliye.`);
    }

    switch (S.mode) {
      case 'phone': {
        if (r.phone && r.phone.length === 10) {
          S.order.phone = r.phone; S.mode = 'phoneConfirm'; render();
          const pairs = r.phone.match(/.{1,2}/g).join(' ');
          return say(`${pairs}। सही?`, `${pairs}. Sahi?`);
        }
        return say('दस अंक का नंबर फिर से बोलिए।', '10 ank ka number phir se boliye.');
      }
      case 'phoneConfirm': {
        if (cmd && cmd.name === 'no') { S.mode = 'phone'; return say('नंबर फिर से बोलिए।', 'Number phir se boliye.'); }
        S.mode = 'measure'; render();
        return say('नाप बोलिए।', 'Naap boliye.');
      }
      case 'measure':
      case 'missing': {
        r.measurements.forEach(m => setField(m.field, m.value));
        if (S.mode === 'missing' && !r.measurements.length && r.bareNumber !== null && S.asked) setField(S.asked, r.bareNumber);
        if (cmd && cmd.name === 'done') return next();
        if (S.mode === 'missing') return next();
        armSilence();
        return;
      }
      case 'questions': {
        const q = S.questions[0];
        if (!q) return next();
        let value = null;
        if (cmd && cmd.name === 'yes') value = q.alternatives.length === 1 ? q.alternatives[0] : (q.confirmOnly ? q.heard : null);
        else if (r.bareNumber !== null) value = r.bareNumber;
        else if (r.measurements.length) value = r.measurements[0].value;
        if (value === null) return say(q.sayHi, q.say);
        S.questions.shift();
        delete S.order.pending[q.field];
        if (q.confirmOnly && value === q.heard) setField(q.field, value, { skipCheck: true });
        else setField(q.field, value);
        return next();
      }
      case 'design': {
        if (r.design.length) S.order.design = r.design;
        S.mode = 'delivery'; render();
        return say('डिज़ाइन लिख लिया। डिलीवरी और एडवांस बोलिए।', 'Design likh liya. Delivery aur advance boliye.');
      }
      case 'delivery': {
        if (r.delivery) S.order.delivery = r.delivery.toISOString();
        if (r.money.advance !== undefined) S.order.advance = r.money.advance;
        if (r.money.rate !== undefined) S.order.rate = r.money.rate;
        if (!S.order.delivery) { const d = new Date(); d.setDate(d.getDate() + 7); S.order.delivery = d.toISOString(); }
        render();
        await say(`${hiDate(S.order.delivery)}। बाकी ${S.order.rate - S.order.advance}।`, `${fmtDate(S.order.delivery)}. Baaki ${S.order.rate - S.order.advance}.`);
        return readback();
      }
      case 'readback': {
        if (cmd && cmd.name === 'send') return sendSlip();
        if (r.measurements.length) { r.measurements.forEach(m => setField(m.field, m.value, { skipCheck: true })); return readback(); }
        return setStatus('"Theek hai, bhej do" boliye, ya galat naap bataiye.');
      }
      default:
        return;
    }
  }

  function armSilence() {
    clearTimeout(S.silenceTimer);
    S.silenceTimer = setTimeout(() => { if (S.mode === 'measure' && !speaking) next(); }, 8000);
  }

  // ---------- Render ----------
  function setStatus(t) { $('#appSays').textContent = t; }
  function render() {
    const o = S.order;
    $('#orderNo').textContent = o ? `Order ${o.no}` : 'Koi order nahi';
    $('#customer').textContent = o ? `${o.customer}${o.phone ? ' · ' + o.phone : ''}` : '"Naya order, Sunita ji, blouse" boliye';
    P.FIELDS.forEach(f => {
      const el = document.querySelector(`[data-field="${f}"]`);
      const v = o && o.measurements[f], p = o && o.pending[f];
      el.classList.toggle('saved', v !== undefined);
      el.classList.toggle('amber', p !== undefined);
      el.querySelector('b').textContent = v !== undefined ? v : (p !== undefined ? p + '?' : '—');
    });
    $('#chips').innerHTML = o && o.design.length ? o.design.map(t => `<span class="chip">${esc(t)}</span>`).join('') : '<span class="empty">Abhi koi design nahi</span>';
    const stat = (label, value, cls) => `<div class="stat ${cls || ''}"><span>${label}</span><b>${value}</b></div>`;
    $('#money').innerHTML = stat('Silai', o ? '₹' + o.rate : '—') + stat('Advance', o ? '₹' + o.advance : '—') + stat('Baaki', o ? '₹' + (o.rate - o.advance) : '—', 'due') + stat('Delivery', o && o.delivery ? fmtDate(o.delivery) : '—');
    $('#taps').textContent = `Taps: ${S.taps}`;
    $('#count').textContent = o ? P.FIELDS.filter(f => o.measurements[f] !== undefined).length : 0;
    const step = STEP[S.mode] !== undefined ? STEP[S.mode] : 0;
    document.querySelectorAll('#steps li').forEach(li => { const n = +li.dataset.step; li.classList.toggle('done', n < step || (S.mode === 'sent' && n === 6)); li.classList.toggle('now', n === step && S.mode !== 'sent'); });
    const h = hintFor();
    $('#hintText').textContent = h.show;
    $('#history').innerHTML = db.orders.slice(-5).reverse().map(x => `<li><span><b>${x.no}</b> · ${esc(x.customer)}</span><span class="tag">${x.status === 'ready' ? 'Taiyaar' : 'Slip bheji'}</span></li>`).join('') || '<li class="muted">Abhi koi order nahi</li>';
  }

  const STEP = { idle: 0, phone: 1, phoneConfirm: 1, measure: 2, missing: 2, questions: 2, design: 3, delivery: 4, readback: 5, sent: 6 };
  const TYPICAL = { length: 'chaudah', chest: 'chautees', waist: 'saadhe ikattees', shoulder: 'chaudah', armhole: 'pandrah', sleeveLength: 'gyarah', sleeveRound: 'barah', neckFront: 'saat', neckBack: 'nau' };
  function hintFor() {
    const last = db.orders.length ? db.orders[db.orders.length - 1] : null;
    switch (S.mode) {
      case 'phone': return { show: '"98 76 54 32 10" (10 ank)', say: '98 76 54 32 10' };
      case 'phoneConfirm': return { show: '"Haan" ya "Nahi"', say: 'haan' };
      case 'measure': return { show: '"Chest chautees, kamar saadhe ikattees…" phir "Ho gaya"', say: 'Chest chautees, kamar saadhe ikattees, shoulder chalees, baju gyarah, gala aage saat, peeche nau, lambai chaudah' };
      case 'missing': return { show: `Bas number, jaise "${TYPICAL[S.asked] || 'pandrah'}"`, say: TYPICAL[S.asked] || 'pandrah' };
      case 'questions': return { show: '"Haan" ya sahi number, jaise "Nahi, chaudah"', say: 'haan' };
      case 'design': return { show: '"Peeche deep U, dori wala, maroon piping"', say: 'Peeche deep U, dori wala, maroon piping, lining customer ki' };
      case 'delivery': return { show: '"Delivery shukravaar, advance teen sau"', say: 'Delivery shukravaar, advance teen sau' };
      case 'readback': return { show: '"Theek hai, bhej do"', say: 'Theek hai, bhej do' };
      case 'sent': return last && last.status !== 'ready'
        ? { show: `"Order ${last.no} taiyaar"`, say: `Order ${last.no} taiyaar` }
        : { show: `"${last ? last.customer : 'Sunita'} ji ka purana naap nikalo, kamar ek inch badhao"`, say: `${last ? last.customer : 'Sunita'} ji ka purana naap nikalo, kamar ek inch badhao` };
      default: return { show: '"Naya order, Sunita ji, blouse"', say: 'Naya order, Sunita ji, blouse' };
    }
  }
  // Shows what Naap understood from the last phrase, so a miss is visible instead of silent
  function showUnderstood(text, r) {
    const bits = [];
    if (r.command) bits.push({ newOrder: 'Naya order', send: 'Bhejo', done: 'Ho gaya', yes: 'Haan', no: 'Nahi', ready: 'Taiyaar', repeat: 'Purana naap', wrong: 'Galat', repeatPrompt: 'Dobara', pause: 'Ruko', resume: 'Chalo', undo: 'Wapas' }[r.command.name] || r.command.name);
    r.measurements.forEach(m => bits.push(`${P.FIELD_LABEL[m.field]} ${m.value}`));
    if (r.phone) bits.push('Number ' + r.phone);
    if (r.design.length) bits.push(r.design.join(', '));
    if (r.money.advance !== undefined) bits.push('Advance ₹' + r.money.advance);
    if (r.delivery) bits.push('Delivery ' + fmtDate(r.delivery));
    if (!bits.length && r.bareNumber !== null) bits.push(String(r.bareNumber));
    $('#heard').innerHTML = esc(text) + `<small class="parsed ${bits.length ? 'ok' : 'miss'}">${bits.length ? '✓ ' + esc(bits.join(' · ')) : '✗ Samajh nahi aaya. Hint dekhiye.'}</small>`;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
  function flash(field) {
    const el = document.querySelector(`[data-field="${field}"]`);
    if (!el) return;
    el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 300);
  }
  function setMicUI() {
    const b = $('#micBtn');
    const live = S.listening && !S.paused;
    b.classList.toggle('on', live && !speaking);
    b.classList.toggle('speaking', speaking);
    const label = speaking ? 'Naap bol rahi hai…' : live ? 'Sun rahi hoon · band karne ke liye dabaiye' : S.listening ? 'Ruki hui · "Chalo" boliye' : 'Mic chalu karein';
    $('#micLabel').textContent = label;
    b.setAttribute('aria-label', label);
    const st = $('#status');
    st.textContent = live ? 'Sun rahi hoon' : 'Mic band';
    st.classList.toggle('live', live);
  }

  // ---------- Wire up ----------
  document.addEventListener('pointerdown', e => { if (S.listening && !e.target.closest('#typeForm, #micBtn, #slipLink, #demoBtn, #hint, details, .dock')) { S.taps++; render(); } });
  $('#hint').addEventListener('click', () => handleUtterance(hintFor().say));
  $('#micBtn').addEventListener('click', () => S.listening ? stopListening() : startListening());
  $('#typeForm').addEventListener('submit', e => { e.preventDefault(); const v = $('#typeInput').value; $('#typeInput').value = ''; handleUtterance(v); });
  $('#resetBtn').addEventListener('click', () => { if (window.confirm === undefined || true) { localStorage.removeItem('naap-db'); db = { nextOrderNo: 47, rate: 400, orders: [], customers: {} }; S.order = null; S.mode = 'idle'; $('#slip').hidden = true; render(); } });

  // Demo script: the same phrases a tailor would say, fed through the same parser
  const DEMO = ['Naya order, Sunita ji, blouse', '98 76 54 32 10', 'haan',
    'Chest chautees, kamar saadhe ikattees, shoulder chalees, baju gyarah, gala aage saat, peeche nau, lambai chaudah', 'ho gaya',
    'pandrah', 'barah', 'haan, chaudah', 'Peeche deep U, dori wala, maroon piping, lining customer ki', 'Delivery shukravaar, advance teen sau', 'Theek hai, bhej do'];
  $('#demoBtn').addEventListener('click', async () => {
    for (const line of DEMO) {
      while (speaking) await new Promise(r => setTimeout(r, 200));
      $('#typeInput').value = line;
      await new Promise(r => setTimeout(r, 900));
      $('#typeInput').value = '';
      await handleUtterance(line);
      await new Promise(r => setTimeout(r, 600));
    }
  });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  fetch('api/config').then(r => r.json()).then(c => { config = c; $('#engine').textContent = c.sarvam ? 'Speech: Sarvam saaras:v4 + bulbul' : 'Speech: Chrome (hi-IN). Sarvam key not set'; }).catch(() => { $('#engine').textContent = 'Speech: Chrome (hi-IN)'; });
  if ('speechSynthesis' in window) speechSynthesis.getVoices();
  render();
  window.Naap = { handleUtterance, state: S };
})();
