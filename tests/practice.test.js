// Ishga tushirish:  node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const P = require(path.join(__dirname, '..', 'practice.js'));

const allQuestions = (t) => t.blocks.flatMap((b) => b.questions);
const fullMarks = (t) => Object.fromEntries(allQuestions(t).map((q) => [q.id, q.answer]));
const isText = (v) => typeof v === 'string' ? v.length > 0 : !!(v && v.ru && v.uz);

test('uch test: universitet, litsey, Prezident maktablari', () => {
  assert.deepEqual(P.TESTS.map((t) => t.id), ['university', 'lyceum', 'presidential']);
});

test('savollar to‘g‘ri tuzilgan: noyob id, 4 variant, javob indeksi, RU+UZ matn', () => {
  const ids = new Set();
  for (const t of P.TESTS) {
    assert.ok(isText(t.title) && isText(t.audience) && isText(t.sampleNote));
    for (const s of t.sources) assert.match(s.url, /^https:\/\//);
    for (const q of allQuestions(t)) {
      assert.ok(!ids.has(q.id), q.id); ids.add(q.id);
      assert.equal(q.options.length, 4, q.id);
      assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4, q.id);
      assert.ok(isText(q.q) && isText(q.why) && q.options.every(isText), q.id);
      if (q.passage) assert.ok(P.PASSAGES[q.passage], q.id);
    }
  }
});

test('rasmiy shkala: OTM 189 (33+93+63), litsey 146 (62+62+22)', () => {
  const sum = (t) => Math.round(t.blocks.reduce((s, b) => s + b.weight * b.officialQuestions, 0) * 10) / 10;
  const uni = P.findTest('university'), ly = P.findTest('lyceum');
  assert.equal(sum(uni), 189); assert.equal(uni.official.maxScore, 189);
  assert.equal(uni.blocks.reduce((s, b) => s + b.officialQuestions, 0), 90);
  assert.equal(sum(ly), 146); assert.equal(ly.official.maxScore, 146);
  assert.equal(ly.blocks.reduce((s, b) => s + b.officialQuestions, 0), 60);
});

test('hammasi to‘g‘ri → maksimal taxmin; hammasi bo‘sh → 0', () => {
  for (const t of P.TESTS) {
    const full = P.score(t.id, fullMarks(t));
    assert.equal(full.correct, P.questionCount(t));
    assert.equal(full.percent, 100);
    if (t.official.maxScore) assert.equal(full.estimate, t.official.maxScore);
    else assert.equal(full.estimate, null);
    const empty = P.score(t.id, {});
    assert.equal(empty.correct, 0);
    assert.equal(empty.percent, 0);
    if (t.official.maxScore) assert.equal(empty.estimate, 0);
  }
});

test('blok bo‘yicha taxmin: faqat 1-mutaxassislik fani to‘g‘ri → 93 ball', () => {
  const uni = P.findTest('university');
  const p1 = uni.blocks.find((b) => b.id === 'profile1');
  const answers = Object.fromEntries(p1.questions.map((q) => [q.id, q.answer]));
  const r = P.score('university', answers);
  assert.equal(r.estimate, 93);
  assert.equal(r.blocks.find((b) => b.id === 'profile1').officialMax, 93);
});

test('Prezident maktablari: ball emas, fan bo‘yicha taxminiy to‘g‘ri javoblar', () => {
  const t = P.findTest('presidential');
  const math = t.blocks[0];
  const answers = { [math.questions[0].id]: math.questions[0].answer, [math.questions[1].id]: math.questions[1].answer, [math.questions[2].id]: math.questions[2].answer };
  const r = P.score('presidential', answers);
  assert.equal(r.blocks[0].estimatedCorrect, 20); // 3/6 × 40
  assert.equal(r.blocks[1].estimatedCorrect, 0);
});

test('noma’lum test va noto‘g‘ri javoblar', () => {
  assert.equal(P.score('nope', {}), null);
  assert.equal(P.score('lyceum', null).correct, 0);
  assert.equal(P.localize({ ru: 'a', uz: 'b' }, 'uz'), 'b');
  assert.equal(P.localize('x', 'uz'), 'x');
});
