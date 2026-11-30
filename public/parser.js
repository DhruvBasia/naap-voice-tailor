// Naap parser: turns a spoken Hindi / Hinglish utterance into order events.
// Rule-based on purpose: numbers decide what gets cut, so they never go through an LLM.
(function (root) {
  'use strict';

  // ---------- Devanagari to Roman/digits ----------
  const DEV_DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };

  const DEV_NUMBERS = {
    'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'छः': 6, 'छे': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10,
    'ग्यारह': 11, 'बारह': 12, 'तेरह': 13, 'चौदह': 14, 'पंद्रह': 15, 'पन्द्रह': 15, 'सोलह': 16, 'सत्रह': 17, 'अठारह': 18, 'उन्नीस': 19, 'बीस': 20,
    'इक्कीस': 21, 'बाईस': 22, 'तेईस': 23, 'चौबीस': 24, 'पच्चीस': 25, 'छब्बीस': 26, 'सत्ताईस': 27, 'अट्ठाईस': 28, 'उनतीस': 29, 'तीस': 30,
    'इकतीस': 31, 'इकत्तीस': 31, 'बत्तीस': 32, 'तैंतीस': 33, 'चौंतीस': 34, 'चौतीस': 34, 'पैंतीस': 35, 'छत्तीस': 36, 'सैंतीस': 37, 'अड़तीस': 38, 'उनतालीस': 39, 'चालीस': 40,
    'इकतालीस': 41, 'बयालीस': 42, 'तैंतालीस': 43, 'चवालीस': 44, 'चौवालीस': 44, 'पैंतालीस': 45, 'छियालीस': 46, 'सैंतालीस': 47, 'अड़तालीस': 48, 'उनचास': 49, 'पचास': 50,
    'इक्यावन': 51, 'बावन': 52, 'तिरेपन': 53, 'चौवन': 54, 'पचपन': 55, 'छप्पन': 56, 'सत्तावन': 57, 'अट्ठावन': 58, 'उनसठ': 59, 'साठ': 60
  };

  const DEV_WORDS = {
    'साढ़े': 'saadhe', 'साढे': 'saadhe', 'सवा': 'sawa', 'पौने': 'paune', 'डेढ़': 'dedh', 'डेढ': 'dedh', 'ढाई': 'dhai', 'आधा': 'aadha',
    'सौ': 'sau', 'हज़ार': 'hazaar', 'हजार': 'hazaar',
    'चेस्ट': 'chest', 'सीना': 'seena', 'छाती': 'chhati', 'कमर': 'kamar', 'वेस्ट': 'waist', 'शोल्डर': 'shoulder', 'कंधा': 'kandha',
    'आर्महोल': 'armhole', 'बाजू': 'baju', 'बाज़ू': 'baju', 'स्लीव': 'sleeve', 'आस्तीन': 'aasteen', 'मोहरी': 'mohri', 'गोल': 'gol',
    'गला': 'gala', 'गले': 'gala', 'आगे': 'aage', 'पीछे': 'peeche', 'लंबाई': 'lambai', 'लम्बाई': 'lambai', 'लेंथ': 'length',
    'नया': 'naya', 'नई': 'naya', 'ऑर्डर': 'order', 'आर्डर': 'order', 'जी': 'ji', 'ब्लाउज': 'blouse', 'ब्लाउज़': 'blouse',
    'हो': 'ho', 'गया': 'gaya', 'ठीक': 'theek', 'है': 'hai', 'भेज': 'bhej', 'भेजो': 'bhejo', 'तैयार': 'taiyaar',
    'पुराना': 'purana', 'पुराने': 'purana', 'नाप': 'naap', 'निकालो': 'nikalo', 'बढ़ाओ': 'badhao', 'बढ़ा': 'badhao', 'घटाओ': 'ghatao', 'कम': 'kam', 'इंच': 'inch',
    'एडवांस': 'advance', 'डिलीवरी': 'delivery', 'सिलाई': 'silai', 'हां': 'haan', 'हाँ': 'haan', 'नहीं': 'nahi', 'ना': 'na',
    'गलत': 'galat', 'ग़लत': 'galat', 'दोबारा': 'dobara', 'बोलो': 'bolo', 'रुको': 'ruko', 'चलो': 'chalo', 'वापस': 'wapas',
    'का': 'ka', 'की': 'ki', 'के': 'ke', 'तो': 'toh', 'सही': 'sahi', 'बाकी': 'baaki', 'सेम': 'same',
    'सोमवार': 'somvaar', 'मंगलवार': 'mangalvaar', 'बुधवार': 'budhvaar', 'गुरुवार': 'guruvaar', 'शुक्रवार': 'shukravaar', 'शनिवार': 'shanivaar', 'रविवार': 'ravivaar',
    'कल': 'kal', 'परसों': 'parson',
    'डीप': 'deep', 'डोरी': 'dori', 'पाइपिंग': 'piping', 'लाइनिंग': 'lining', 'मैरून': 'maroon', 'कस्टमर': 'customer', 'दुकान': 'dukaan',
    'पैडिंग': 'padding', 'हुक': 'hooks', 'वाला': 'wala', 'वाली': 'wala', 'यू': 'u', 'वी': 'v', 'बोट': 'boat', 'स्क्वायर': 'square',
    'लाल': 'laal', 'सुनहरा': 'golden', 'गोल्डन': 'golden', 'काला': 'kaala', 'हरा': 'hara', 'नीला': 'neela', 'गुलाबी': 'gulabi',
    // Spellings Chrome's hi-IN recogniser produces for English and trade words
    'नए': 'naya', 'नये': 'naya', 'न्यू': 'new', 'ऑडर': 'order', 'आडर': 'order', 'ऑर्डर्स': 'order', 'शुरू': 'shuru', 'चालू': 'shuru',
    'आर्म': 'arm', 'होल': 'hole', 'आर्महोल्स': 'armhole', 'राउंड': 'round', 'फ्रंट': 'front', 'बैक': 'back', 'नेक': 'neck', 'स्लीव्स': 'sleeve',
    'चेस्ट्स': 'chest', 'बस्ट': 'bust', 'वेस्ट्स': 'waist', 'शोल्डर्स': 'shoulder', 'कंधे': 'kandha', 'लेंग्थ': 'length', 'लंबाई़': 'lambai',
    'एडवान्स': 'advance', 'एडवांस्ड': 'advance', 'डिलिवरी': 'delivery', 'ग्राहक': 'grahak', 'खत्म': 'khatam', 'बाद': 'baad', 'में': 'mein',
    'और': 'aur', 'प्लीज़': 'please', 'इंचेस': 'inch', 'इंचेज': 'inch', 'पॉइंट': 'point', 'दशमलव': 'point', 'हाफ': 'half', 'तैयाऱ': 'taiyaar', 'रेडी': 'ready'
  };

  // Chrome writes nukta letters two ways (ज़ as one code point or ज + ़) and mixes chandrabindu/anusvara.
  // Fold both sides to one form so "साढ़े", "ब्लाउज़", "बढ़ाओ" always match.
  function canon(s) { return String(s).normalize('NFC').replace(/़/g, '').replace(/ँ/g, 'ं'); }
  const DEVN = {}; Object.keys(DEV_NUMBERS).forEach(k => { DEVN[canon(k)] = DEV_NUMBERS[k]; });
  const DEVW = {}; Object.keys(DEV_WORDS).forEach(k => { DEVW[canon(k)] = DEV_WORDS[k]; });
  // Words that sit between a field name and its number ("peeche ka gala", "chest 34 inch") and carry no meaning for measurements
  const FILLER = new Set(['ka', 'ki', 'ke', 'ji', 'hai', 'inch', 'inches', 'aur', 'and', 'please', 'the', 'is', 'wala', 'wali', 'mein', 'h']);

  // ---------- Roman Hindi number words ----------
  const ROMAN_NUMBERS = {};
  const addNum = (value, ...words) => words.forEach(w => { ROMAN_NUMBERS[w] = value; });
  addNum(1, 'ek'); addNum(2, 'do'); addNum(3, 'teen', 'tin'); addNum(4, 'char', 'chaar'); addNum(5, 'paanch', 'panch', 'paach');
  addNum(6, 'chhe', 'chhah', 'che', 'chhah'); addNum(7, 'saat', 'sat'); addNum(8, 'aath', 'ath'); addNum(9, 'nau', 'no'); addNum(10, 'das');
  addNum(11, 'gyarah', 'gyaarah', 'gyara', 'gyaara'); addNum(12, 'barah', 'baarah', 'bara', 'baara'); addNum(13, 'terah', 'tera');
  addNum(14, 'chaudah', 'chaudha', 'chauda', 'choudah'); addNum(15, 'pandrah', 'pandra', 'pandhra'); addNum(16, 'solah', 'sola');
  addNum(17, 'satrah', 'satra'); addNum(18, 'atharah', 'athaarah', 'athara'); addNum(19, 'unnees', 'unnis', 'unees'); addNum(20, 'bees', 'bis');
  addNum(21, 'ikkees', 'ikkis'); addNum(22, 'baais', 'bais', 'baees'); addNum(23, 'teis', 'tees23', 'teees'); addNum(24, 'chaubees', 'chaubis');
  addNum(25, 'pachchees', 'pachis', 'pachees', 'pacchis'); addNum(26, 'chhabbees', 'chhabbis', 'chabbis'); addNum(27, 'sattaees', 'sattais');
  addNum(28, 'atthaees', 'atthais', 'athais'); addNum(29, 'untees', 'unatis', 'untis'); addNum(30, 'tees', 'tis');
  addNum(31, 'ikattees', 'iktees', 'ikattis', 'iktis', 'ikatees'); addNum(32, 'battees', 'battis', 'batees'); addNum(33, 'taintees', 'taintis', 'tentis');
  addNum(34, 'chautees', 'chautis', 'chauntis', 'chontis', 'chautees'); addNum(35, 'paintees', 'paintis', 'pentis'); addNum(36, 'chhattees', 'chattis', 'chhattis');
  addNum(37, 'saintees', 'saintis', 'sentis'); addNum(38, 'adtees', 'artees', 'artis', 'adtis'); addNum(39, 'untaalees', 'untalis', 'untalees');
  addNum(40, 'chaalees', 'chalees', 'chalis', 'chaalis'); addNum(41, 'iktaalees', 'iktalis'); addNum(42, 'bayaalees', 'bayalis');
  addNum(43, 'taintaalees', 'taitalis', 'tentalis'); addNum(44, 'chavaalees', 'chawalis', 'chauwalis'); addNum(45, 'paintaalees', 'paintalis', 'pentalis');
  addNum(46, 'chhiyaalees', 'chhiyalis', 'chiyalis'); addNum(47, 'saintaalees', 'saintalis', 'saintalees', 'sentalis'); addNum(48, 'adtaalees', 'artalis', 'adtalis');
  addNum(49, 'unchaas', 'unchas'); addNum(50, 'pachaas', 'pachas'); addNum(51, 'ikyaavan', 'ikyawan'); addNum(52, 'baavan', 'bawan');
  addNum(53, 'tirpan', 'trepan'); addNum(54, 'chauvan', 'chauwan'); addNum(55, 'pachpan'); addNum(56, 'chhappan', 'chappan');
  addNum(57, 'sattaavan', 'sattawan'); addNum(58, 'atthaavan', 'athawan'); addNum(59, 'unsath', 'unsaath'); addNum(60, 'saath', 'sath');
  addNum(61, 'iksath'); addNum(62, 'baasath', 'basath'); addNum(63, 'tirsath'); addNum(64, 'chaunsath'); addNum(65, 'painsath');
  addNum(66, 'chhiyaasath'); addNum(67, 'sadsath'); addNum(68, 'adsath'); addNum(69, 'unhattar'); addNum(70, 'sattar');
  addNum(71, 'ikhattar'); addNum(72, 'bahattar'); addNum(73, 'tihattar'); addNum(74, 'chauhattar'); addNum(75, 'pachhattar');
  addNum(76, 'chhihattar'); addNum(77, 'sathattar'); addNum(78, 'athattar'); addNum(79, 'unaasi'); addNum(80, 'assi');
  addNum(81, 'ikyaasi'); addNum(82, 'bayaasi'); addNum(83, 'tiraasi'); addNum(84, 'chauraasi'); addNum(85, 'pachaasi');
  addNum(86, 'chhiyaasi'); addNum(87, 'sattaasi'); addNum(88, 'atthaasi'); addNum(89, 'navaasi'); addNum(90, 'nabbe');
  addNum(91, 'ikyaanave'); addNum(92, 'baanave'); addNum(93, 'tiraanave'); addNum(94, 'chauraanave'); addNum(95, 'pachaanave');
  addNum(96, 'chhiyaanave'); addNum(97, 'sattaanave'); addNum(98, 'atthaanave'); addNum(99, 'ninyaanave'); addNum(100, 'sau100');
  // English, because tailors mix them in
  const EN_UNITS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
  const EN_TEENS = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
  const EN_TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60 };

  const FRACTION = { sawa: 0.25, savaa: 0.25, saadhe: 0.5, sadhe: 0.5, saade: 0.5, sade: 0.5, paune: -0.25, pone: -0.25, paune_: -0.25 };
  const WHOLE_FRACTION = { dedh: 1.5, dhai: 2.5, dhaai: 2.5, aadha: 0.5 };

  // ---------- Fields ----------
  const FIELDS = ['length', 'chest', 'waist', 'shoulder', 'armhole', 'sleeveLength', 'sleeveRound', 'neckFront', 'neckBack'];
  const FIELD_LABEL = {
    length: 'Lambai', chest: 'Chest', waist: 'Kamar', shoulder: 'Shoulder', armhole: 'Armhole',
    sleeveLength: 'Baju', sleeveRound: 'Mohri', neckFront: 'Gala aage', neckBack: 'Gala peeche'
  };
  const FIELD_LABEL_HI = {
    length: 'लंबाई', chest: 'चेस्ट', waist: 'कमर', shoulder: 'शोल्डर', armhole: 'आर्महोल',
    sleeveLength: 'बाजू', sleeveRound: 'मोहरी', neckFront: 'गला आगे', neckBack: 'गला पीछे'
  };
  // Adult blouse ranges in inches
  const RANGES = {
    length: [11, 22], chest: [26, 52], waist: [22, 50], shoulder: [11, 18], armhole: [12, 23],
    sleeveLength: [2, 24], sleeveRound: [8, 17], neckFront: [2, 11], neckBack: [1, 11]
  };
  // Multi-word aliases first; order matters
  const MULTI_ALIASES = [
    [['arm', 'hole'], 'armhole'], [['baju', 'round'], 'sleeveRound'],
    [['baju', 'gol'], 'sleeveRound'], [['sleeve', 'round'], 'sleeveRound'],
    [['gala', 'aage'], 'neckFront'], [['aage', 'gala'], 'neckFront'], [['front', 'neck'], 'neckFront'], [['gala', 'front'], 'neckFront'],
    [['gala', 'peeche'], 'neckBack'], [['peeche', 'gala'], 'neckBack'], [['back', 'neck'], 'neckBack'], [['gala', 'back'], 'neckBack']
  ];
  const SINGLE_ALIASES = {
    chest: 'chest', seena: 'chest', sina: 'chest', chhati: 'chest', chati: 'chest', bust: 'chest',
    kamar: 'waist', waist: 'waist',
    shoulder: 'shoulder', kandha: 'shoulder', teera: 'shoulder',
    armhole: 'armhole', armole: 'armhole',
    baju: 'sleeveLength', bajoo: 'sleeveLength', sleeve: 'sleeveLength', aasteen: 'sleeveLength',
    mohri: 'sleeveRound', mohari: 'sleeveRound',
    lambai: 'length', length: 'length', lenth: 'length',
    gala: 'neckFront'
  };
  // "aage" / "peeche" followed directly by a number are neck depths
  const POSITIONAL = { aage: 'neckFront', peeche: 'neckBack', piche: 'neckBack', peechhe: 'neckBack' };

  const SOUND_ALIKES = [[14, 34, 40], [15, 35, 50], [7, 16, 60], [3, 30], [19, 29, 39]];

  // ---------- Design vocabulary ----------
  const SHAPES = { deep: 'deep', u: 'U', v: 'V', round: 'round', gol: 'round', boat: 'boat', square: 'square' };
  const COLOURS = { maroon: 'maroon', laal: 'red', red: 'red', golden: 'golden', gold: 'golden', kaala: 'black', black: 'black', hara: 'green', green: 'green', neela: 'blue', blue: 'blue', gulabi: 'pink', pink: 'pink', white: 'white', safed: 'white' };

  const WEEKDAYS = { ravivaar: 0, sunday: 0, somvaar: 1, monday: 1, mangalvaar: 2, tuesday: 2, budhvaar: 3, wednesday: 3, guruvaar: 4, thursday: 4, shukravaar: 5, friday: 5, shanivaar: 6, saturday: 6 };

  // ---------- Normalise ----------
  function normalize(text) {
    let s = canon(String(text || ''));
    s = s.replace(/[०-९]/g, d => DEV_DIGITS[d]);
    s = s.replace(/(\d),(\d{3})/g, '$1$2');                    // "1,500" -> "1500"
    s = s.replace(/(\d+)\s*(?:point|पॉइंट|दशमलव)\s*(\d)/gi, '$1.$2'); // "31 point 5"
    s = s.replace(/[।॥,!?;:"'()]/g, ' ');           // danda and punctuation
    s = s.replace(/(\d)\.(\d)/g, '$1․$2');                // protect decimals
    s = s.replace(/\./g, ' ').replace(/․/g, '.');
    s = s.replace(/(\d)(?=[^\d\s.])/g, '$1 ').replace(/([^\d\s.])(?=\d)/g, '$1 '); // split "chest34"
    const tokens = s.toLowerCase().split(/\s+/).filter(Boolean).map(t => {
      if (DEVN[t] !== undefined) return String(DEVN[t]);
      if (DEVW[t]) return DEVW[t];
      return t;
    });
    return tokens;
  }

  // ---------- Numbers ----------
  function baseNumberAt(tokens, i) {
    const t = tokens[i];
    if (t === undefined) return null;
    if (/^\d+(\.\d+)?$/.test(t)) return { value: parseFloat(t), next: i + 1 };
    if (ROMAN_NUMBERS[t] !== undefined) return { value: ROMAN_NUMBERS[t], next: i + 1 };
    if (EN_TENS[t] !== undefined) {
      const u = EN_UNITS[tokens[i + 1]];
      return u ? { value: EN_TENS[t] + u, next: i + 2 } : { value: EN_TENS[t], next: i + 1 };
    }
    if (EN_TEENS[t] !== undefined) return { value: EN_TEENS[t], next: i + 1 };
    if (EN_UNITS[t] !== undefined) return { value: EN_UNITS[t], next: i + 1 };
    return null;
  }

  // Parses "saadhe ikattees", "31.5", "sawa 34", "dedh", "teen sau", "saadhe teen sau"
  function numberAt(tokens, i) {
    const t = tokens[i];
    if (t === undefined) return null;
    let n = null;
    if (FRACTION[t] !== undefined) {
      const b = baseNumberAt(tokens, i + 1);
      if (!b) return null;
      n = { value: b.value + FRACTION[t], next: b.next, words: tokens.slice(i, b.next) };
    } else if (WHOLE_FRACTION[t] !== undefined) {
      n = { value: WHOLE_FRACTION[t], next: i + 1 };
    } else {
      const b = baseNumberAt(tokens, i);
      if (!b) return null;
      n = b;
    }
    if (tokens[n.next] === 'sau') n = { value: n.value * 100, next: n.next + 1 };
    else if (tokens[n.next] === 'hazaar') n = { value: n.value * 1000, next: n.next + 1 };
    if (t === 'sau' && n === null) return { value: 100, next: i + 1 };
    return n;
  }

  // "sau" alone = 100
  function amountAt(tokens, i) {
    if (tokens[i] === 'sau') return { value: 100, next: i + 1 };
    return numberAt(tokens, i);
  }

  // ---------- Field scanning ----------
  function fieldAt(tokens, i) {
    for (const [words, field] of MULTI_ALIASES) {
      if (words.every((w, k) => tokens[i + k] === w)) return { field, next: i + words.length };
    }
    const t = tokens[i];
    if (SINGLE_ALIASES[t]) return { field: SINGLE_ALIASES[t], next: i + 1 };
    if (POSITIONAL[t]) {
      // only a neck depth when a number follows; "peeche deep U" is design
      if (numberAt(tokens, i + 1)) return { field: POSITIONAL[t], next: i + 1 };
    }
    return null;
  }

  function extractMeasurements(allTokens) {
    const tokens = allTokens.filter(t => !FILLER.has(t));
    const found = [];
    let pendingField = null;
    let i = 0;
    while (i < tokens.length) {
      const f = fieldAt(tokens, i);
      if (f) { pendingField = f.field; i = f.next; continue; }
      const n = numberAt(tokens, i);
      if (n && pendingField) {
        found.push({ field: pendingField, value: n.value });
        pendingField = null;
        i = n.next;
        continue;
      }
      i++;
    }
    return { found, danglingField: pendingField };
  }

  // ---------- Design ----------
  function extractDesign(tokens) {
    const tags = [];
    const has = w => tokens.includes(w);
    const shapeWords = [];
    tokens.forEach((t, i) => {
      if (SHAPES[t] && (t !== 'gol' || tokens[i - 1] !== 'baju')) shapeWords.push(SHAPES[t]);
    });
    if (shapeWords.length && (has('peeche') || has('back') || has('aage') || has('front') || has('neck') || has('gala') || shapeWords.includes('deep'))) {
      const side = has('aage') || has('front') ? 'Front' : 'Back';
      tags.push(side + ' ' + shapeWords.join(' '));
    }
    if (has('dori')) tags.push('Dori');
    const pipingIdx = tokens.indexOf('piping');
    if (pipingIdx >= 0) {
      const colour = tokens.map(t => COLOURS[t]).find(Boolean);
      tags.push('Piping' + (colour ? ' ' + colour : ''));
    }
    if (has('lining')) {
      if (has('customer')) tags.push("Lining customer's");
      else if (has('dukaan') || has('shop')) tags.push('Lining shop');
      else tags.push('Lining');
    }
    if (has('padding')) tags.push('Padding');
    if (has('hooks') || has('hook')) tags.push('Hooks');
    if (has('zip')) tags.push('Zip');
    return tags;
  }

  // ---------- Money and dates ----------
  function extractMoney(tokens) {
    const out = {};
    tokens.forEach((t, i) => {
      if (t === 'advance' || t === 'adwans') {
        const n = amountAt(tokens, i + 1);
        if (n) out.advance = n.value;
      }
      if (t === 'silai' || t === 'rate') {
        const n = amountAt(tokens, i + 1);
        if (n) out.rate = n.value;
      }
    });
    return out;
  }

  function extractDelivery(tokens, today) {
    const base = today ? new Date(today) : new Date();
    base.setHours(0, 0, 0, 0);
    for (const t of tokens) {
      if (WEEKDAYS[t] !== undefined) {
        const d = new Date(base);
        let add = (WEEKDAYS[t] - d.getDay() + 7) % 7;
        if (add === 0) add = 7;
        d.setDate(d.getDate() + add);
        return d;
      }
      if (t === 'kal') { const d = new Date(base); d.setDate(d.getDate() + 1); return d; }
      if (t === 'parson') { const d = new Date(base); d.setDate(d.getDate() + 2); return d; }
    }
    return null;
  }

  function extractPhone(tokens) {
    let digits = '';
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (/^\d+$/.test(t)) { digits += t; continue; }
      if ((t === 'double' || t === 'dabal') && tokens[i + 1] !== undefined) {
        const n = baseNumberAt(tokens, i + 1);
        if (n && n.value < 10) { digits += String(n.value).repeat(2); i = n.next - 1; continue; }
      }
      if (t === 'triple' && tokens[i + 1] !== undefined) {
        const n = baseNumberAt(tokens, i + 1);
        if (n && n.value < 10) { digits += String(n.value).repeat(3); i = n.next - 1; continue; }
      }
      const n = ROMAN_NUMBERS[t];
      if (n !== undefined && n < 10) digits += String(n);
      if (t === 'zero' || t === 'shunya') digits += '0';
    }
    return digits;
  }

  // ---------- Commands ----------
  function detectCommand(tokens, raw) {
    const s = ' ' + tokens.join(' ') + ' ';
    // "naya order Sunita ji blouse", "new order Sunita", "नए ऑर्डर सुनीता", "order shuru karo"
    const start = tokens.findIndex((t, i) => (t === 'order' && ['naya', 'new', 'nayi', 'nai'].includes(tokens[i - 1])) || (t === 'order' && tokens[i + 1] === 'shuru'));
    if (start >= 0) {
      const STOP = new Set(['ji', 'blouse', 'ka', 'ki', 'ke', 'shuru', 'karo', 'kariye', 'hai', 'order']);
      const nameParts = [];
      for (let i = start + 1; i < tokens.length && nameParts.length < 2; i++) {
        if (STOP.has(tokens[i])) { if (nameParts.length) break; continue; }
        if (/^\d/.test(tokens[i])) break;
        nameParts.push(tokens[i]);
      }
      return { name: 'newOrder', customer: titleCase(nameParts.join(' ')) || 'Grahak' };
    }
    const ready = s.match(/ order (\S+) (taiyaar|tayyar|ready) /);
    if (ready) {
      const n = numberAt(ready[1].split(' '), 0);
      if (n) return { name: 'ready', orderNo: n.value };
    }
    const rep = s.match(/ (.+?) (ji )?(ka|ki|ke) purana naap /);
    if (rep) {
      const adjust = [];
      const tks = tokens;
      for (let i = 0; i < tks.length; i++) {
        const f = fieldAt(tks, i);
        if (!f) continue;
        const n = numberAt(tks, f.next);
        if (!n) continue;
        const dir = tks.slice(n.next, n.next + 3).find(w => ['badhao', 'badha', 'zyada', 'ghatao', 'kam'].includes(w));
        if (dir) adjust.push({ field: f.field, delta: ['ghatao', 'kam'].includes(dir) ? -n.value : n.value });
      }
      return { name: 'repeat', customer: titleCase(rawName(raw, rep[1])), adjust };
    }
    if (/ (bhej do|bhej 2|bhejo|send) /.test(s)) return { name: 'send' };
    if (/ ho gaya /.test(s) || / ho gaye /.test(s) || s.trim() === 'done') return { name: 'done' };
    if (/ galat hai /.test(s)) return { name: 'wrong' };
    if (/ dobara bolo /.test(s)) return { name: 'repeatPrompt' };
    if (/^ ruko $/.test(s)) return { name: 'pause' };
    if (/^ chalo $/.test(s)) return { name: 'resume' };
    if (/^ wapas $/.test(s)) return { name: 'undo' };
    if (/^ (haan|ha|han|yes|haan ji|ji haan|sahi hai|theek hai) $/.test(s)) return { name: 'yes' };
    if (/^ (nahi|nahin|na|no) /.test(s)) return { name: 'no' };
    return null;
  }

  function rawName(raw, fallback) {
    // keep the customer name as spoken (Devanagari names stay Devanagari)
    const fromRaw = String(raw || '').match(/(?:नया ऑर्डर|नया आर्डर|naya order|new order)\s+([^\s,]+)/i);
    if (fromRaw) return fromRaw[1];
    const fromRep = String(raw || '').match(/^\s*([^\s,]+)\s+(?:ji|जी)?\s*(?:ka|ki|ke|का|की|के)\s/i);
    if (fromRep) return fromRep[1];
    return String(fallback || '').split(' ')[0];
  }
  function titleCase(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  // ---------- Checks ----------
  function inRange(field, v) { const r = RANGES[field]; return v >= r[0] && v <= r[1]; }

  // Returns null when the value is fine, otherwise a question to ask before saving
  function checkValue(field, value, order, lastSet) {
    const label = FIELD_LABEL[field];
    if (!inRange(field, value)) {
      const group = SOUND_ALIKES.find(g => g.includes(Math.round(value)));
      const alts = group ? group.filter(v => v !== Math.round(value) && inRange(field, v)) : [];
      if (alts.length === 1) return { field, heard: value, alternatives: alts, say: `${label} ${value} suna. ${alts[0]} toh nahi?`, sayHi: `${FIELD_LABEL_HI[field]} ${value} सुना। ${alts[0]} तो नहीं?` };
      if (alts.length > 1) return { field, heard: value, alternatives: alts, say: `${label}: ${alts.join(' ya ')}?`, sayHi: `${FIELD_LABEL_HI[field]}: ${alts.join(' या ')}?` };
      return { field, heard: value, alternatives: [], say: `${label} ${value} sambhav nahi. Phir se boliye.`, sayHi: `${FIELD_LABEL_HI[field]} ${value} सही नहीं लगता। फिर से बोलिए।` };
    }
    const m = Object.assign({}, order && order.measurements, { [field]: value });
    if ((field === 'waist' || field === 'chest') && m.waist && m.chest) {
      const diff = m.chest - m.waist;
      if (diff < 1 || diff > 8) return { field, heard: value, alternatives: [], confirmOnly: true, say: `Kamar ${m.waist}, chest ${m.chest}. Sahi hai?`, sayHi: `कमर ${m.waist}, चेस्ट ${m.chest}। सही है?` };
    }
    if (lastSet && lastSet[field] !== undefined && Math.abs(lastSet[field] - value) >= 1.5) {
      return { field, heard: value, alternatives: [], confirmOnly: true, say: `Pichhli baar ${lastSet[field]} tha, ab ${value} sahi hai?`, sayHi: `पिछली बार ${lastSet[field]} था, अब ${value} सही है?` };
    }
    return null;
  }

  // ---------- Speech helpers ----------
  function inchesToHindi(v) {
    const whole = Math.floor(v), frac = Math.round((v - whole) * 100);
    if (frac === 50) return `साढ़े ${whole}`;
    if (frac === 25) return `सवा ${whole}`;
    if (frac === 75) return `पौने ${whole + 1}`;
    return String(v);
  }
  function inchesToRoman(v) {
    const whole = Math.floor(v), frac = Math.round((v - whole) * 100);
    if (frac === 50) return `saadhe ${whole}`;
    if (frac === 25) return `sawa ${whole}`;
    if (frac === 75) return `paune ${whole + 1}`;
    return String(v);
  }

  // ---------- Main entry ----------
  // ctx: { expecting: 'phone' | 'answer' | null, askedField, today }
  function parse(text, ctx) {
    ctx = ctx || {};
    const tokens = normalize(text);
    const result = { raw: text, tokens, command: null, measurements: [], danglingField: null, bareNumber: null, design: [], money: {}, delivery: null, phone: null };
    if (!tokens.length) return result;
    result.command = detectCommand(tokens, text);
    if (ctx.expecting === 'phone') {
      const p = extractPhone(tokens);
      if (p.length >= 6) result.phone = p;
    }
    const meas = extractMeasurements(tokens);
    result.measurements = meas.found;
    if (meas.found.length) result.phone = null; // "chest 34 kamar 31" is measuring, not a phone number
    result.danglingField = meas.danglingField;
    if (!meas.found.length) {
      // a bare number answers the question just asked ("Armhole kitna?" -> "pandrah")
      const lead = tokens[0] === 'nahi' || tokens[0] === 'haan' ? 1 : 0;
      const n = numberAt(tokens, lead);
      if (n && n.next >= tokens.length - 1) result.bareNumber = n.value;
    }
    result.design = extractDesign(tokens);
    result.money = extractMoney(tokens);
    result.delivery = extractDelivery(tokens, ctx.today);
    return result;
  }

  const api = { parse, normalize, numberAt, checkValue, inchesToHindi, inchesToRoman, extractPhone, FIELDS, FIELD_LABEL, FIELD_LABEL_HI, RANGES, SOUND_ALIKES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NaapParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
