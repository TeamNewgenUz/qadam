#!/usr/bin/env node
/* BE-3 · paritet fixture generatori.
 * logic.js/data.js (frontend, qoidalar manbai) -> backend/tests/fixtures/evaluate-cases.json
 * PHP testlari (backend/tests/Plans) shu faylni o'qib, Evaluator/PlanBuilder natijasini JS bilan solishtiradi.
 * Ishga tushirish (repo ildizidan):  node backend/tools/gen-fixtures.js
 * logic.js yoki data.js o'zgarsa — qayta ishga tushiring va natijani commit qiling.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', '..');
const D = require(path.join(root, 'data.js'));
const L = require(path.join(root, 'logic.js'));
const RAW = require(path.join(root, 'akademik_litseylar_uz.json'));
const clone = (o) => JSON.parse(JSON.stringify(o));

const NOW = '2026-12-06';
const AT = '2026-12-06T10:00:00Z';
const norm = D.normalizeLyceums(RAW);
const progs = D.flattenPrograms(norm.institutions);
const byId = (id) => clone(progs.find((p) => p.id === id));
const next = (p, cycle) => clone(D.programForCycle(p, cycle, RAW));
const demo = D.demoInstitutions();

const P = byId('AL-01:3910002');            // haqiqiy, 2026/2027 (yopiq)
const PN = next(P, '2027/2028');            // keyingi sikl: sana noma'lum
const FRA = byId('AL-27:3940000:fransuz-tili');
const DEMO_PM = clone(demo[0].programs[0]);  // 4 talab, shu jumladan tasdiqlanmagan
const DEMO_UN = clone(demo[2].programs[0]);

const cases = [];
function add(name, program, profile, o) {
  o = o || {};
  const now = o.now || NOW;
  const c = { name, program, profile, now, at: AT, existing: o.existing === undefined ? null : o.existing };
  c.expectEvaluate = L.evaluate(program, profile).map((r) => pick(r));
  const plan = L.createPlan(program, profile, c.existing, { now, at: AT });
  c.expectPlan = plan;
  cases.push(c);
}
function pick(r) {
  return { id: r.id, label: r.label, field: r.field, kind: r.kind, optional: r.optional, status: r.status, reasonCode: r.reasonCode, reason: r.reason, source: r.source };
}

// --- profil variantlari (haqiqiy dastur) ---
const full = { grade: 'grade9', schoolRecord: 'yes', photo: 'yes', certificate: 'yes' };
add('bo‘sh profil {}', P, {});
add('profil null', P, null);
add('profil bo‘sh qatorlar', P, { grade: '', schoolRecord: '', photo: '', certificate: '' });
add('hammasi mos', P, full);
for (const g of ['grade4', 'grade9', 'grade11', 'graduate', 'bogus']) add('grade=' + g, P, { grade: g });
add('eski kalit education=grade9', P, { education: 'grade9' });
for (const v of ['yes', 'no', 'maybe']) add('schoolRecord=' + v, P, { grade: 'grade9', schoolRecord: v });
for (const v of ['yes', 'no', 'maybe']) add('photo=' + v, P, { grade: 'grade9', photo: v });
for (const v of ['yes', 'no', 'maybe']) add('certificate=' + v, P, { certificate: v });
add('done+needed+unknown aralash', P, { grade: 'grade9', schoolRecord: 'no', photo: '' });
add('boshqa dastur (3940000 fransuz)', FRA, full);

// --- keyingi sikl (2027/2028): sana noma'lum, arxiv alohida ---
add('2027/2028 bo‘sh profil', PN, {});
add('2027/2028 grade9', PN, { grade: 'grade9', schoolRecord: 'yes' });
add('2027/2028 grade11', PN, { grade: 'grade11' });
add('2027/2028 shaxsiy muddat', PN, { grade: 'grade9' }, { existing: { personalDeadlines: { 'apply-portal': '2027-06-01', 'entrance-test': 'noto‘g‘ri' } } });

// --- muddatlar: yopiq / ochiq / hali ochilmagan ---
const open = clone(P);
open.requirements.find((r) => r.id === 'apply-portal').deadline.date = '2026-12-31';
open.requirements.find((r) => r.id === 'entrance-test').deadline.date = '2026-12-20';
open.applicationWindow = { cycle: '2026/2027', open: '2026-11-01', close: '2026-12-31', confidence: 'official' };
open.applicationUrl = 'https://my.edu.uz/apply';
add('muddat ochiq (apply 12-31, test 12-20)', open, { grade: 'grade9' });
add('muddat ochiq, keyin o‘tgan', open, { grade: 'grade9' }, { now: '2027-01-05' });
const notOpen = clone(open); notOpen.applicationWindow.open = '2026-12-20';
add('ariza oynasi hali ochilmagan', notOpen, { grade: 'grade9' });
const httpUrl = clone(open); httpUrl.applicationUrl = 'http://insecure.example/apply';
add('http ariza havolasi rad etiladi', httpUrl, {});
const unconfirmedWin = clone(P); unconfirmedWin.applicationWindow.confidence = 'unverified';
add('ariza oynasi unverified', unconfirmedWin, {});

// --- demo va tasdiqlanmagan shartlar ---
add('demo PM: done/done/needed/unknown', DEMO_PM, { grade: 'grade4', schoolRecord: 'yes', photo: 'no', certificate: 'yes' });
add('demo PM bo‘sh', DEMO_PM, {});
add('demo UN grade11', DEMO_UN, { grade: 'grade11', schoolRecord: 'yes' });
add('demo UN graduate', DEMO_UN, { grade: 'graduate' });

// --- eski (Qadam_Source) uslubidagi talablar: confidence/scope yo'q ---
const legacy = { id: 'LEG:1', institutionId: 'LEG', admissionCycle: '2027/2028', requirements: [
  { id: 'grade', field: 'grade', accepted: ['grade9'], label: 'Окончить 9-й класс' },
  { id: 'photo', field: 'photo', accepted: ['yes'], label: 'Подготовить фото' }] };
add('eski uslub: needed/unknown', legacy, { grade: 'grade4', photo: '' });
add('eski uslub: done', legacy, { grade: 'grade9', photo: 'yes' });

// --- sintetik: scope mos emas, unverified, bo'sh va takroriy talablar ---
const scoped = clone(P); scoped.admissionCycle = '2028/2029';
add('scope mos emas (2028/2029)', scoped, { grade: 'grade9', schoolRecord: 'yes' });
const unver = clone(P); unver.requirements.find((r) => r.id === 'grade').confidence = 'unverified';
add('talab unverified', unver, { grade: 'grade9' });
const noReq = { id: 'X:1', institutionId: 'X', admissionCycle: '2027/2028', requirements: [] };
add('talablar yo‘q', noReq, {}); 
const onlyOpt = { id: 'X:2', institutionId: 'X', admissionCycle: '2027/2028', requirements: clone(P.requirements.filter((r) => r.id === 'certificate' || r.kind === 'info')) };
add('faqat ixtiyoriy/info talablar', onlyOpt, { certificate: 'yes' });
const dup = clone(P); dup.requirements.push(clone(P.requirements.find((r) => r.id === 'photo')));
add('takroriy talab ID (dublikat vazifa yo‘q)', dup, { photo: 'yes' });
const zero = clone(P); zero.quota = { total: 0, cycle: '2026/2027', byLanguage: null, isZero: true, confidence: 'official' };
add('nol kvotali dastur', zero, { grade: 'grade9' });
const noWindow = clone(P); noWindow.applicationWindow = null;
add('applicationWindow yo‘q', noWindow, {});

// --- reja: qo'lda belgilar, shaxsiy muddat, userSubmitted, goal ---
const prof = { grade: 'grade9', schoolRecord: 'no' };
add('qo‘lda belgi (test)', P, prof, { existing: { manual: { 'entrance-test': { checked: true, at: AT } } } });
add('qo‘lda belgi + profil done ustidan', P, prof, { existing: { manual: { grade: { checked: true, at: AT }, 'school-record': { checked: true, at: AT } } } });
add('checked:false belgi hisobga olinmaydi', P, prof, { existing: { manual: { 'entrance-test': { checked: false } } } });
add('noma’lum taskId belgisi saqlanadi (yetim)', P, prof, { existing: { manual: { 'yoq-task': { checked: true, at: AT } } } });
add('userSubmitted + goal', P, prof, { existing: { userSubmitted: { checked: true, at: AT, by: 'user' }, goal: 'AL-01 ga kirish', createdAt: '2026-12-01T00:00:00Z' } });
add('ochiq muddat: nextDeadline eng yaqin', open, { grade: 'grade9' }, { existing: { manual: { 'apply-portal': { checked: true, at: AT } } } });
add('shaxsiy muddat ochiq muddatni ustiga yozmaydi', open, {}, { existing: { personalDeadlines: { 'apply-portal': '2026-12-10' } } });
add('profil o‘zgardi: grade11, belgi qoladi', P, { grade: 'grade11', schoolRecord: 'yes' }, { existing: { manual: { 'school-record': { checked: true, at: AT } } } });

const out = { generatedBy: 'backend/tools/gen-fixtures.js', source: ['data.js', 'logic.js'], count: cases.length, cases };
const file = path.join(root, 'backend', 'tests', 'fixtures', 'evaluate-cases.json');
fs.writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
console.log('yozildi:', path.relative(root, file), '—', cases.length, 'holat,', (fs.statSync(file).size / 1024).toFixed(0), 'KB');
