'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../public/parser.js');

const measure = text => Object.fromEntries(P.parse(text).measurements.map(m => [m.field, m.value]));

test('reads the Activity 1 measuring line', () => {
  assert.deepStrictEqual(measure('Chest chautees, kamar saadhe ikattees, shoulder chaudah, baju gyarah, gala aage saat, peeche nau'),
    { chest: 34, waist: 31.5, shoulder: 14, sleeveLength: 11, neckFront: 7, neckBack: 9 });
});

test('mixed digits, English and Devanagari mean the same', () => {
  assert.deepStrictEqual(measure('chest 34'), { chest: 34 });
  assert.deepStrictEqual(measure('chest thirty four'), { chest: 34 });
  assert.deepStrictEqual(measure('seena chautis'), { chest: 34 });
  assert.deepStrictEqual(measure('चेस्ट चौंतीस, कमर साढ़े 31'), { chest: 34, waist: 31.5 });
  assert.deepStrictEqual(measure('चेस्ट ३४'), { chest: 34 });
});

test('fractions', () => {
  assert.deepStrictEqual(measure('kamar sawa chautees'), { waist: 34.25 });
  assert.deepStrictEqual(measure('armhole paune aath'), { armhole: 7.75 });
  assert.deepStrictEqual(measure('baju gol dedh'), { sleeveRound: 1.5 });
});

test('peeche plus a number is back neck, peeche plus a shape is design', () => {
  assert.deepStrictEqual(measure('gala peeche nau'), { neckBack: 9 });
  const r = P.parse('Peeche deep U, dori wala, maroon piping, lining customer ki');
  assert.deepStrictEqual(r.measurements, []);
  assert.deepStrictEqual(r.design, ['Back deep U', 'Dori', 'Piping maroon', "Lining customer's"]);
});

test('a misheard shoulder offers the sound-alike', () => {
  const q = P.checkValue('shoulder', 40, { measurements: {} });
  assert.deepStrictEqual(q.alternatives, [14]);
  assert.match(q.say, /Shoulder 40 suna\. 14 toh nahi\?/);
});

test('in-range values pass, impossible ones are questioned', () => {
  assert.strictEqual(P.checkValue('chest', 34, { measurements: {} }), null);
  assert.ok(P.checkValue('chest', 90, { measurements: {} }));
});

test('kamar must sit 1-8 inches under chest', () => {
  assert.ok(P.checkValue('waist', 40, { measurements: { chest: 34 } }));
  assert.strictEqual(P.checkValue('waist', 31.5, { measurements: { chest: 34 } }), null);
});

test('commands', () => {
  assert.strictEqual(P.parse('Naya order, Sunita ji, blouse').command.name, 'newOrder');
  assert.strictEqual(P.parse('Naya order, Sunita ji, blouse').command.customer, 'Sunita');
  assert.strictEqual(P.parse('Theek hai, bhej do').command.name, 'send');
  assert.deepStrictEqual(P.parse('Order saintalees taiyaar').command, { name: 'ready', orderNo: 47 });
  const rep = P.parse('Sunita ji ka purana naap nikalo, kamar ek inch badhao').command;
  assert.strictEqual(rep.name, 'repeat');
  assert.deepStrictEqual(rep.adjust, [{ field: 'waist', delta: 1 }]);
  assert.strictEqual(P.parse('ho gaya').command.name, 'done');
  assert.strictEqual(P.parse('haan').command.name, 'yes');
});

test('money and phone', () => {
  assert.deepStrictEqual(P.parse('Delivery shukravaar, advance teen sau').money, { advance: 300 });
  assert.deepStrictEqual(P.parse('silai paanch sau').money, { rate: 500 });
  assert.strictEqual(P.parse('98 76 54 32 10', { expecting: 'phone' }).phone, '9876543210');
  assert.strictEqual(P.parse('nau aath double saat chhe paanch chaar teen do ek', { expecting: 'phone' }).phone, '9877654321');
});

test('delivery weekday is the next one', () => {
  const monday = new Date('2026-11-30T10:00:00');
  const d = P.parse('delivery shukravaar', { today: monday }).delivery;
  assert.strictEqual(d.getDate(), 4);
  assert.strictEqual(d.getMonth(), 11);
});

test('Chrome hi-IN transcripts: both nukta forms match', () => {
  const decomposed = 'कमर साढ़े 31';   // ढ + nukta, as Chrome often writes it
  const precomposed = 'कमर साढ़े 31';         // ढ़ as one code point
  assert.deepStrictEqual(measure(decomposed), { waist: 31.5 });
  assert.deepStrictEqual(measure(precomposed), { waist: 31.5 });
  assert.strictEqual(P.parse('नया ऑर्डर सुनीता जी ब्लाउज़').command.name, 'newOrder');
  assert.strictEqual(P.parse('नया ऑर्डर सुनीता जी ब्लाउज़').command.customer, 'सुनीता');
});

test('Chrome hi-IN transcripts: real-world phrasing', () => {
  assert.deepStrictEqual(measure('चेस्ट 34 कमर साढ़े 31 शोल्डर 14'), { chest: 34, waist: 31.5, shoulder: 14 });
  assert.deepStrictEqual(measure('आर्म होल 15'), { armhole: 15 });
  assert.deepStrictEqual(measure('पीछे का गला 9'), { neckBack: 9 });
  assert.deepStrictEqual(measure('चेस्ट 34 इंच'), { chest: 34 });
  assert.deepStrictEqual(measure('कमर 31 point 5'), { waist: 31.5 });
  assert.deepStrictEqual(measure('बाजू गोल 12'), { sleeveRound: 12 });
  assert.strictEqual(P.parse('नए ऑर्डर सुनीता').command.name, 'newOrder');
  assert.strictEqual(P.parse('new order').command.customer, 'Grahak');
  assert.strictEqual(P.parse('हो गया').command.name, 'done');
  assert.strictEqual(P.parse('ठीक है भेज दो').command.name, 'send');
});

test('a bare number answers the asked field', () => {
  assert.strictEqual(P.parse('pandrah').bareNumber, 15);
  assert.strictEqual(P.parse('haan, chaudah').bareNumber, 14);
});
