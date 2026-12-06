// Ishga tushirish:  node --test tests/        (Node 18+; tashqi paket kerak emas)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const D = require(path.join(__dirname, '..', 'data.js'));
const L = require(path.join(__dirname, '..', 'logic.js'));
const RAW = require(path.join(__dirname, '..', 'akademik_litseylar_uz.json'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const NOW = '2026-12-06';

const norm = D.normalizeLyceums(RAW);
const progs = D.flattenPrograms(norm.institutions);
const prog = (id) => progs.find((p) => p.id === id);

// ---------- normalizatsiya ----------
test('69 litsey / 259 dastur yuklanadi, hech narsa o‘tkazib yuborilmaydi', () => {
  assert.equal(norm.stats.loadedLyceums, 69);
  assert.equal(norm.stats.programs, 259);
  assert.equal(norm.skipped.length, 0);
  assert.deepEqual(norm.unknownFields, { lyceum: {}, direction: {} });
  assert.equal(new Set(progs.map((p) => p.id)).size, 259);
});
test('ID, kod, o‘zbekcha nom, region, fanlar, kvota yili saqlanadi', () => {
  const i = D.findInstitution(norm.institutions, 'AL-01');
  assert.equal(i.name, 'Oʻzbekiston xalqaro islomshunoslik akademiyasi akademik litseyi'); // asl apostrof
  assert.equal(i.region, 'Toshkent shahri');
  const p = prog('AL-01:3910002');
  assert.equal(p.code, '3910002');
  assert.deepEqual(p.subjects, ['Matematika', 'Xorijiy til']);
  assert.equal(p.quota.value, 52);
  assert.equal(p.quota.year, '2026/2027');
});
test('bir xil kod ikki muassasada -> kalit muassasa ID ni o‘z ichiga oladi', () => {
  const a = prog('AL-01:3910002'), b = progs.find((p) => p.code === '3910002' && p.institutionId !== 'AL-01');
  assert.ok(b); assert.notEqual(a.id, b.id); assert.ok(b.id.startsWith(b.institutionId + ':'));
});
test('bir muassasa ichida takroriy kod (3940000) chet tili bilan ajratiladi', () => {
  const ids = D.findInstitution(norm.institutions, 'AL-08').programs.filter((p) => p.code === '3940000').map((p) => p.id);
  assert.equal(ids.length, 6); assert.equal(new Set(ids).size, 6);
  assert.ok(ids.includes('AL-08:3940000:ingliz-tili'));
});
test('veb-saytlar alohida maydonlar; ariza havolasi tasdiqlanmagan -> null', () => {
  const i = D.findInstitution(norm.institutions, 'AL-01');
  assert.equal(i.websiteUniversity, 'https://iiau.uz'); assert.equal(i.websiteLyceum, null);
  assert.equal(prog('AL-01:3910002').applicationUrl, null);
  assert.equal(D.safeHttpsUrl('javascript:alert(1)'), null);
  assert.equal(D.safeHttpsUrl('http://x.uz'), null);
});
test('bo‘sh massiv/maydon, dublikat ID, nol kvota, null kvota', () => {
  const raw = clone(RAW);
  raw.lyceums = [
    { id: 'T-1', name: 'Test 1', region: null, directions: [] },                       // bo'sh directions
    { id: 'T-2', name: 'Test 2', directions: [
        { name: 'Nol', code: '1', exam_subjects: ['A', 'B'], seats_total: 0, seats_by_language: { 'o‘zbek': 0, rus: 0, qoraqalpoq: 0 } },
        { name: 'Yo‘q', code: '2', exam_subjects: [], seats_total: null },
        { name: 'Kodsiz', exam_subjects: [] }] },                                          // o'tkaziladi
    { id: 'T-2', name: 'Dublikat' },                                                       // o'tkaziladi
    { name: 'IDsiz' }, null, 'matn'                                                        // o'tkaziladi
  ];
  const r = D.normalizeLyceums(raw);
  assert.equal(r.stats.loadedLyceums, 2);
  assert.equal(r.skipped.length, 5);   // 1 yo'nalish + 1 dublikat + 3 yaroqsiz yozuv
  const t1 = r.institutions[0]; assert.deepEqual(t1.programs, []); assert.equal(t1.region, null);
  const [nol, yoq] = r.institutions[1].programs;
  assert.equal(nol.quota.value, 0); assert.equal(nol.quota.isZero, true);     // nol saqlanadi
  assert.equal(yoq.quota.value, null); assert.equal(yoq.quota.isZero, false); assert.equal(yoq.quota.confidence, 'unverified');
  assert.deepEqual(nol.languages, []);
});
test('lyceums[] yo‘q bo‘lsa aniq xato', () => {
  assert.throws(() => D.normalizeLyceums({}), (e) => e.code === 'CATALOG_INVALID');
});

// ---------- katalog va filtr ----------
test('loadCatalog: haqiqiy va demo alohida, demo dataMode=demo', async () => {
  const c = await D.loadCatalog({ raw: RAW });
  assert.equal(c.real.length, 69); assert.ok(c.demo.length >= 4);
  assert.ok(c.demo.every((i) => i.dataMode === 'demo' && i.demoNotice && i.programs.every((p) => p.dataMode === 'demo')));
  assert.ok(c.real.every((i) => i.dataMode === 'catalog'));
  assert.deepEqual(D.countByCategory(c.institutions), { lyceum: 69, presidential: 2, university: 2 });
});
test('yuklash xatosi: aniq xato + retry; demo jim qo‘yilmaydi', async () => {
  let calls = 0;
  const fetchImpl = async () => (++calls === 1 ? { ok: false, status: 404 } : { ok: true, json: async () => RAW });
  await assert.rejects(D.loadCatalog({ fetchImpl }), (e) => {
    assert.equal(e.code, 'CATALOG_HTTP'); assert.equal(typeof e.retry, 'function'); return true;
  });
  const again = await D.loadCatalog({ fetchImpl });
  assert.equal(again.real.length, 69);
  await assert.rejects(D.loadCatalog({ fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }), (e) => e.code === 'CATALOG_NETWORK' && !!e.retry);
  await assert.rejects(D.loadCatalog({ fetchImpl: async () => ({ ok: true, json: async () => { throw new SyntaxError('x'); } }) }), (e) => e.code === 'CATALOG_PARSE');
});
test('qidiruv: registrsiz va apostroflar unifikatsiyasi; nom asl yozuvda', () => {
  const all = norm.institutions;
  const a = D.filterInstitutions(all, { query: "o'zbekiston xalqaro" });      // ' bilan
  const b = D.filterInstitutions(all, { query: 'OʻZBEKISTON XALQARO' });         // ʻ bilan, katta harf
  const c = D.filterInstitutions(all, { query: 'o‘zbekiston xalqaro' });        // ‘ bilan
  assert.ok(a.length >= 1); assert.deepEqual(a.map((x) => x.id), b.map((x) => x.id)); assert.deepEqual(a.map((x) => x.id), c.map((x) => x.id));
  assert.equal(a.find((x) => x.id === 'AL-01').name.includes('Oʻzbekiston'), true);
  assert.equal(D.foldText('Farg‘ona'), D.foldText("FARG'ONA"));
});
test('filtr: kategoriya + region + matn kesishadi; bo‘sh natija mumkin', async () => {
  const c = await D.loadCatalog({ raw: RAW });
  const t = D.filterInstitutions(c.institutions, { category: 'lyceum', region: 'Toshkent shahri' });
  assert.equal(t.length, 24);
  const q = D.filterInstitutions(c.institutions, { category: 'lyceum', region: 'Toshkent shahri', query: 'islomshunoslik' });
  assert.ok(q.length >= 1 && q.length < 24);
  assert.equal(D.filterInstitutions(c.institutions, { category: 'presidential', region: 'Navoiy viloyati' }).length, 0);
  assert.equal(D.filterInstitutions(c.institutions, { query: 'mavjud-emas-xyz' }).length, 0);
  assert.ok(D.listRegions(c.institutions, 'lyceum').length === 14);
});

// ---------- evaluate ----------
const P = prog('AL-01:3910002');
const st = (res, id) => res.find((r) => r.requirementId === id).status;

test('evaluate: done / needed / unknown bitta profilda', () => {
  const res = L.evaluate(P, { education: 'grade9', schoolRecord: 'no', photo: '' });
  assert.equal(st(res, 'edu-grade9'), 'done');
  assert.equal(st(res, 'school-record'), 'needed');
  assert.equal(st(res, 'photo'), 'unknown');
  assert.ok(res.every((r) => r.reason && 'source' in r));
  assert.ok(res.find((r) => r.requirementId === 'school-record').source.url.startsWith('https://'));
  assert.ok(!res.some((r) => r.kind === 'info'));
});
test('evaluate: bo‘sh profil — hammasi unknown; null/undefined xato bermaydi', () => {
  for (const pr of [null, undefined, {}, { education: '', photo: null }]) {
    const res = L.evaluate(P, pr);
    assert.ok(res.length > 0 && res.every((r) => r.status === 'unknown'));
    assert.equal(L.summarize(res, pr).emptyProfile, true);
  }
});
test('evaluate: grade11 -> needed; graduate -> unknown (aniq emas); noto‘g‘ri qiymat -> unknown', () => {
  assert.equal(st(L.evaluate(P, { education: 'grade11' }), 'edu-grade9'), 'needed');
  assert.equal(st(L.evaluate(P, { education: 'graduate' }), 'edu-grade9'), 'unknown');
  const bad = L.evaluate(P, { education: 'grade9', photo: 'maybe' });
  assert.equal(bad.find((r) => r.requirementId === 'photo').reasonCode, 'profile-invalid');
});
test('evaluate: tasdiqlanmagan shart hech qachon done/needed bo‘lmaydi', () => {
  const demo = D.demoInstitutions()[0].programs[0];
  const res = L.evaluate(demo, { education: 'grade9', schoolRecord: 'yes', photo: 'no', certificate: 'yes' });
  const u = res.find((r) => r.requirementId === 'demo-unverified');
  assert.equal(u.status, 'unknown'); assert.equal(u.reasonCode, 'unverified-rule');
  assert.deepEqual(res.map((r) => r.status).sort(), ['done', 'done', 'needed', 'unknown']);   // demo: uch holat ham ko‘rinadi
});
test('ixtiyoriy sertifikat: yo‘qligi “needed” emas', () => {
  assert.equal(st(L.evaluate(P, { certificate: 'no' }), 'certificate'), 'unknown');
  assert.equal(st(L.evaluate(P, { certificate: 'yes' }), 'certificate'), 'done');
});

// ---------- yil, muddat, ariza ----------
test('2026/2027: sana o‘tgan -> closed (aniq), ariza o‘chirilgan', () => {
  const req = P.requirements.find((r) => r.id === 'apply-portal');
  const d = L.deadlineFor(P, req, NOW);
  assert.equal(d.state, 'closed'); assert.equal(d.date, '2026-07-10'); assert.equal(d.cycle, '2026/2027');
  const a = L.applicationState(P, NOW);
  assert.equal(a.state, 'closed'); assert.equal(a.canApply, false); assert.equal(a.url, null);
});
test('2027/2028: eski kvota va sana O‘TMAYDI; sana noma’lum = null; arxiv alohida', async () => {
  const c = await D.loadCatalog({ raw: RAW });
  const n = c.forCycle(P, '2027/2028');
  assert.equal(n.admissionCycle, '2027/2028'); assert.equal(n.quota.value, null); assert.equal(n.deadline, null);
  assert.equal(n.previousQuota.value, 52); assert.equal(n.previousQuota.year, '2026/2027');
  assert.equal(L.applicationState(n, NOW).state, 'unknown');
  const req = n.requirements.find((r) => r.id === 'apply-portal');
  const d = L.deadlineFor(n, req, NOW);
  assert.equal(d.state, 'unknown'); assert.equal(d.date, null);
  assert.equal(d.archive.cycle, '2026/2027');            // arxiv ko‘rinadi, lekin faol emas
  assert.equal(L.evaluate(n, { education: 'grade9' }).find((r) => r.requirementId === 'apply-portal').status, 'unknown');
  assert.equal(L.buildPlan(n, {}, null, { now: NOW }).nextDeadline, null);
});
test('noma’lum sana: shaxsiy muddat “personal”, tasdiqlangan emas', () => {
  const n = { ...clone(P), admissionCycle: '2027/2028', deadline: null, applicationWindow: null };
  const req = n.requirements.find((r) => r.id === 'apply-portal');
  const d = L.deadlineFor(n, req, NOW, '2027-06-01');
  assert.equal(d.state, 'personal'); assert.equal(d.personal, true);
});
test('tasdiqlangan ochiq sana: open va nextDeadline', () => {
  const p = clone(P); p.requirements.find((r) => r.id === 'apply-portal').deadline.date = '2026-12-31';
  assert.equal(L.deadlineFor(p, p.requirements.find((r) => r.id === 'apply-portal'), NOW).state, 'open');
  const plan = L.buildPlan(p, {}, null, { now: NOW });
  assert.equal(plan.nextDeadline.date, '2026-12-31');
});

// ---------- reja ----------
test('reja: qayta yaratish dublikat bermaydi, qo‘lda belgilar saqlanadi', () => {
  const profile = { education: 'grade9', schoolRecord: 'no' };
  let plan = L.buildPlan(P, profile, null, { now: NOW });
  const ids = plan.tasks.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!ids.includes('certificate') && !ids.includes('info-passing-scores'));
  plan = L.setManualMark(plan, 'entrance-test', true, '2026-12-06T10:00:00Z');
  plan = L.setManualMark(plan, 'school-record', true);
  const again = L.buildPlan(P, profile, plan, { now: NOW });
  assert.deepEqual(again.tasks.map((t) => t.id), ids);
  assert.equal(again.tasks.find((t) => t.id === 'entrance-test').manual.checked, true);
  assert.equal(again.tasks.find((t) => t.id === 'entrance-test').doneBy, 'user');
  assert.equal(again.progress.done, 3);                       // edu(auto) + 2 qo'lda
  assert.equal(again.key, 'AL-01|AL-01:3910002|2026/2027');
});
test('reja: profil o‘zgarsa avto holat qayta hisoblanadi, qo‘lda belgi qoladi', () => {
  let plan = L.buildPlan(P, { education: 'grade9', schoolRecord: 'no' }, null, { now: NOW });
  plan = L.setManualMark(plan, 'school-record', true);
  const upd = L.buildPlan(P, { education: 'grade11', schoolRecord: 'yes' }, plan, { now: NOW });
  const edu = upd.tasks.find((t) => t.id === 'edu-grade9'), rec = upd.tasks.find((t) => t.id === 'school-record');
  assert.equal(edu.status, 'needed'); assert.equal(edu.done, false);
  assert.equal(rec.status, 'done'); assert.equal(rec.manual.checked, true);   // ikkalasi ham ko'rinadi
});
test('reja: belgi olib tashlanadi; boshqa sikl/dastur belgilari mustaqil', async () => {
  const c = await D.loadCatalog({ raw: RAW });
  let p1 = L.buildPlan(P, {}, null, { now: NOW });
  p1 = L.setManualMark(p1, 'entrance-test', true);
  assert.equal(L.setManualMark(p1, 'entrance-test', false).manual['entrance-test'], undefined);
  const next = L.buildPlan(c.forCycle(P, '2027/2028'), {}, null, { now: NOW });
  assert.notEqual(next.key, p1.key); assert.equal(next.manual['entrance-test'], undefined);
  const other = L.buildPlan(prog('AL-01:3930002'), {}, null, { now: NOW });
  assert.notEqual(other.key, p1.key);
});
test('reja: vazifasiz plan — tushunarli xabar; ariza belgisi alohida', () => {
  const empty = L.buildPlan({ id: 'X:1', institutionId: 'X', admissionCycle: '2027/2028', requirements: [] }, {}, null, { now: NOW });
  assert.equal(empty.progress.total, 0); assert.match(empty.progress.message, /vazifalar yo‘q/);
  const p = L.setUserSubmitted(L.buildPlan(P, {}, null, { now: NOW }), true, 'bugun');
  assert.equal(p.userSubmitted.by, 'user'); assert.equal(p.officialApplication.state, 'not-integrated');
  assert.equal(p.progress.done, 0);                          // belgi progressni o'zgartirmaydi
});
test('karta -> evaluate qo‘lda tuzatishsiz (katalogdan to‘g‘ridan-to‘g‘ri)', async () => {
  const c = await D.loadCatalog({ raw: RAW });
  const card = D.findProgram(c.institutions, 'AL-27:3940000:fransuz-tili');
  assert.ok(card);
  const s = L.summarize(L.evaluate(card, { education: 'grade9', schoolRecord: 'yes', photo: 'yes' }));
  assert.equal(s.needed, 0); assert.ok(s.done >= 3);
  JSON.parse(JSON.stringify(card));                          // localStorage uchun seriyalanadi
});
