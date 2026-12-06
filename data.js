/* Qadam · data.js (AI-2)
 * Katalog ma'lumoti: akademik_litseylar_uz.json -> normallashgan muassasa/dastur kartochkalari.
 * Brauzerda: window.QadamData. Node'da: require('./data.js').
 * Sof funksiyalar; DOM va localStorage'ga tegmaydi. Matnlar o'zbekcha (lotin).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QadamData = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SOURCE_URL = 'akademik_litseylar_uz.json';
  var CYCLE_DATA = '2026/2027';   // JSON dagi yakunlangan sikl (kvotalar shu yilga tegishli)
  var CYCLE_NEXT = '2027/2028';   // keyingi sikl: faqat umumiy qoidalar e'lon qilingan
  var CATEGORIES = ['lyceum', 'presidential', 'university'];
  var KNOWN_LYCEUM_FIELDS = ['id', 'name', 'region', 'city', 'attached_to', 'address', 'location_note',
    'website_university', 'website_lyceum', 'languages_of_instruction', 'seats_total_2026',
    'seats_by_language_2026', 'seats_2025', 'directions', 'profile_subjects', 'passing_scores_by_year',
    'duration_years', 'entrance_exam_ref'];
  var KNOWN_DIRECTION_FIELDS = ['name', 'code', 'block', 'exam_subjects', 'seats_total', 'seats_by_language',
    'target_foreign_language'];
  var LANGS = ['o‘zbek', 'rus', 'qoraqalpoq'];

  // ---------- umumiy yordamchilar ----------
  var APOS_RE = /[‘’‚‛ʻʼʹˈ`´′‵＇]/g;

  /** Qidiruv uchun: kichik harf + barcha apostrof turlari -> ' + ortiqcha bo'shliqlar olib tashlanadi. */
  function foldText(s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(APOS_RE, "'").toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function slug(s) {
    return foldText(s).replace(/'/g, '').replace(/[^a-z0-9Ѐ-ӿ]+/g, '-').replace(/^-+|-+$/g, '');
  }
  function isNum(n) { return typeof n === 'number' && isFinite(n); }
  function isObj(o) { return o !== null && typeof o === 'object' && !Array.isArray(o); }
  function str(v) { return typeof v === 'string' && v.trim() ? v.trim() : null; }
  /** Faqat https: manzil o'tadi; boshqasi (http, javascript:, data: ...) -> null. */
  function safeHttpsUrl(u) {
    if (typeof u !== 'string') return null;
    var s = u.trim();
    if (!/^https:\/\/[^\s<>"']+$/i.test(s)) return null;
    return s;
  }
  function unknownKeys(obj, known) {
    return Object.keys(obj).filter(function (k) { return known.indexOf(k) === -1; });
  }

  // ---------- manbalar va qoidalar (JSON national_rules asosida) ----------
  function buildSourceIndex(raw) {
    var idx = { quota: null, regulation: null, order: null, exam2027: null };
    var list = Array.isArray(raw && raw.sources) ? raw.sources : [];
    list.forEach(function (s) {
      if (!isObj(s)) return;
      var u = safeHttpsUrl(s.url);
      if (/KVOTA_2026/.test(s.url || '')) idx.quota = { label: s.title || 'Kvota 2026/2027', url: u, year: CYCLE_DATA, confidence: 'official', kind: 'quota' };
      if (/lex\.uz\/uz\/docs\/-6973011/.test(s.url || '')) idx.regulation = { label: 'VMQ-320 (05.06.2024) — qabul nizomi', url: u, year: null, confidence: 'official', kind: 'regulation' };
      if (/gov\.uz\/oz\/edu\/news\/view\/171278/.test(s.url || '')) idx.order = { label: 'OTV vaziri buyrug‘i 220-son (26.05.2026) — 2026/2027 qabul parametrlari', url: u, year: CYCLE_DATA, confidence: 'official', kind: 'order' };
      if (/talimxabarlari\.uz\/82680/.test(s.url || '')) idx.exam2027 = { label: 'Test tuzilmasi 2027/2028 (OTV e’lonini qayta yozgan)', url: u, year: CYCLE_NEXT, confidence: 'media', kind: 'exam' };
    });
    // manba topilmasa ham yorliq saqlanadi (url: null) — "tasdiqlangan havola yo'q" ko'rinadi
    idx.quota = idx.quota || { label: 'Kvota 2026/2027 (OTV)', url: null, year: CYCLE_DATA, confidence: 'official', kind: 'quota' };
    idx.regulation = idx.regulation || { label: 'VMQ-320 (05.06.2024)', url: null, year: null, confidence: 'official', kind: 'regulation' };
    idx.order = idx.order || { label: 'OTV buyrug‘i 220-son (26.05.2026)', url: null, year: CYCLE_DATA, confidence: 'official', kind: 'order' };
    idx.exam2027 = idx.exam2027 || { label: 'Test tuzilmasi 2027/2028', url: null, year: CYCLE_NEXT, confidence: 'media', kind: 'exam' };
    return idx;
  }

  /**
   * Dastur talablari. Sikl bo'yicha quriladi: arxiv sana (2026 oynasi) keyingi sikl uchun deadline bo'lmaydi.
   * kind: 'profile' (profil maydoni bilan tekshiriladi) | 'action' (harakat, profil maydoni yo'q) | 'info' (faqat ma'lumot).
   * deadline: faqat shu siklga tegishli tasdiqlangan sana yoki null; archivedDeadlines — boshqa sikl sanalari.
   */
  function buildRequirements(raw, src, cycle) {
    var nr = (raw && raw.national_rules) || {};
    var app = nr.application || {};
    var exam = nr.entrance_exam || {};
    var win = parseWindow(app.window_2026);
    var examDates = exam.dates_2026 || null;
    var isDataCycle = cycle === CYCLE_DATA;
    var reqs = [];

    reqs.push({
      id: 'edu-grade9', kind: 'profile', label: '9-sinf bitiruvchisi bo‘lish',
      field: 'education', accepted: ['grade9'], unclear: ['graduate'], optional: false,
      appliesTo: { cycles: ['*'], note: 'VMQ-320 doimiy nizomi (2024): umumiy o‘rta ta’lim maktabining 9-sinf bitiruvchisi' },
      source: src.regulation, confidence: 'official', deadline: null, archivedDeadlines: [],
      note: nr.who_can_apply || null
    });
    reqs.push({
      id: 'school-record', kind: 'profile', label: '9-sinf elektron shahodatnomasi',
      field: 'schoolRecord', accepted: ['yes'], optional: false,
      appliesTo: { cycles: [CYCLE_DATA], note: '2026/2027 arizasi tartibi; keyingi sikl uchun qayta tasdiqlanmagan' },
      source: src.order, confidence: 'official', deadline: null, archivedDeadlines: [],
      note: 'Tizimdan avtomatik olinadi (' + (listOrEmpty(app.auto_pulled_data)[1] || '9-sinf elektron shahodatnomasi') + '); minimal GPA sharti yo‘q.'
    });
    reqs.push({
      id: 'photo', kind: 'profile', label: '3,5×4,5 foto',
      field: 'photo', accepted: ['yes'], optional: false, conditional: true,
      appliesTo: { cycles: [CYCLE_DATA], note: 'Guvohnoma bilan ro‘yxatdan o‘tganda talab qilinadi (ID-karta bilan emas)' },
      source: src.order, confidence: 'official', deadline: null, archivedDeadlines: [],
      note: listOrEmpty(app.applicant_provides)[0] || null
    });
    reqs.push({
      id: 'certificate', kind: 'profile', label: 'Chet tili/fan sertifikati (ixtiyoriy)',
      field: 'certificate', accepted: ['yes'], optional: true,
      appliesTo: { cycles: ['*'], note: 'VMQ-320, 2-ilova: mos fan bo‘yicha maksimal ball (chet tili uchun kamida B1)' },
      source: src.regulation, confidence: 'official', deadline: null, archivedDeadlines: [],
      note: 'Majburiy emas: yo‘qligi “kerak” holatiga o‘tkazilmaydi.'
    });
    reqs.push({
      id: 'apply-portal', kind: 'action',
      label: 'my.edu.uz orqali ariza topshirish (ko‘pi bilan ' + (isNum(app.max_lyceums) ? app.max_lyceums : 3) + ' litsey, bir xil ta’lim tili)',
      field: null, accepted: [], optional: false,
      appliesTo: { cycles: ['*'], note: 'Ariza oynasi va tartib faqat 2026/2027 uchun e’lon qilingan; keyingi sikl uchun tasdiqlanmagan' },
      source: src.order, confidence: isDataCycle ? 'official' : 'unverified',
      deadline: isDataCycle && win ? { date: win.close, from: win.open, cycle: CYCLE_DATA, confidence: 'official', label: 'Ariza oynasi ' + CYCLE_DATA } : null,
      archivedDeadlines: !isDataCycle && win ? [{ date: win.close, from: win.open, cycle: CYCLE_DATA, label: 'Ariza oynasi ' + CYCLE_DATA + ' (arxiv)' }] : [],
      note: app.rule || null
    });
    reqs.push({
      id: 'entrance-test', kind: 'action', label: 'Kirish test sinovidan o‘tish (60 savol, maks. 146 ball)',
      field: null, accepted: [], optional: false,
      appliesTo: { cycles: [CYCLE_DATA, CYCLE_NEXT], note: 'Tuzilma 2026/2027 va 2027/2028 uchun bir xil; sanalar faqat 2026/2027 uchun' },
      source: isDataCycle ? src.order : src.exam2027, confidence: isDataCycle ? 'official' : 'media',
      deadline: isDataCycle && examDates ? { date: '2026-07-25', from: '2026-07-24', cycle: CYCLE_DATA, confidence: 'official', label: 'Test sinovi ' + examDates } : null,
      archivedDeadlines: !isDataCycle && examDates ? [{ date: '2026-07-25', from: '2026-07-24', cycle: CYCLE_DATA, label: 'Test sinovi ' + CYCLE_DATA + ' (arxiv)' }] : [],
      note: null
    });
    // faqat ma'lumot — hech qachon vazifa bo'lmaydi
    reqs.push({
      id: 'info-passing-scores', kind: 'info', label: 'O‘tish ballari', field: null, accepted: [], optional: true,
      appliesTo: { cycles: ['*'], note: '' }, source: null, confidence: 'unverified', deadline: null, archivedDeadlines: [],
      note: 'Litsey × yo‘nalish bo‘yicha o‘tish ballari ochiq manbada yo‘q (null). Prognoz berilmaydi.'
    });

    return reqs.filter(function (r) {
      var c = r.appliesTo.cycles;
      return c.indexOf('*') !== -1 || c.indexOf(cycle) !== -1;
    });
  }
  function listOrEmpty(a) { return Array.isArray(a) ? a : []; }
  /** "2026-06-10 … 2026-07-10" -> {open, close} | null */
  function parseWindow(s) {
    if (typeof s !== 'string') return null;
    var m = s.match(/(\d{4}-\d{2}-\d{2})\D+(\d{4}-\d{2}-\d{2})/);
    return m ? { open: m[1], close: m[2] } : null;
  }

  // ---------- normalizatsiya ----------
  function normalizeQuota(value, byLang, year, confidence) {
    var v = isNum(value) && value >= 0 ? value : null;   // 0 = e'lon qilingan nol; null = ma'lumot yo'q
    var bl = null;
    if (isObj(byLang)) {
      bl = {};
      LANGS.forEach(function (l) { bl[l] = isNum(byLang[l]) && byLang[l] >= 0 ? byLang[l] : null; });
    }
    return { value: v, year: year, byLanguage: bl, isZero: v === 0, confidence: v === null ? 'unverified' : confidence };
  }
  function langsWithSeats(byLang) {
    if (!byLang) return [];
    return LANGS.filter(function (l) { return isNum(byLang[l]) && byLang[l] > 0; });
  }

  function normalizeDirection(d, inst, src, warnings) {
    var code = str(d && d.code), name = str(d && d.name);
    if (!isObj(d) || !code || !name) return { skip: 'yo‘nalishda code yoki name yo‘q' };
    var target = str(d.target_foreign_language);
    var id = inst.id + ':' + code + (target ? ':' + slug(target) : '');
    var subjects = Array.isArray(d.exam_subjects) ? d.exam_subjects.filter(function (x) { return str(x); }) : [];
    if (!subjects.length) warnings.push(id + ': fanlar ro‘yxati bo‘sh');
    var quota = normalizeQuota(d.seats_total, d.seats_by_language, CYCLE_DATA, 'official');
    if (quota.value === null) warnings.push(id + ': kvota ma’lumoti yo‘q (null)');
    var langs = langsWithSeats(quota.byLanguage);
    return {
      program: {
        id: id, institutionId: inst.id, institutionName: inst.name, category: inst.category,
        region: inst.region, city: inst.city, dataMode: inst.dataMode,
        code: code, name: name, block: str(d.block), targetForeignLanguage: target,
        languages: langs, language: langs.length === 1 ? langs[0] : null,
        subjects: subjects, quota: quota,
        admissionCycle: CYCLE_DATA, cycleState: 'closed',
        deadline: null, applicationUrl: null, applicationPortal: 'my.edu.uz',
        sources: [src.quota, src.regulation].filter(Boolean),
        requirements: null, // pastda to'ldiriladi
        unknown: unknownKeys(d, KNOWN_DIRECTION_FIELDS)
      }
    };
  }

  /**
   * raw (JSON obyekti) -> { institutions, skipped, warnings, unknownFields, stats }.
   * Hech qachon exception tashlamaydi (faqat raw umuman yaroqsiz bo'lsa — CatalogError).
   */
  function normalizeLyceums(raw) {
    if (!isObj(raw) || !Array.isArray(raw.lyceums)) {
      throw makeError('CATALOG_INVALID', 'Fayl tuzilmasi noto‘g‘ri: lyceums[] topilmadi');
    }
    var src = buildSourceIndex(raw);
    var win = parseWindow(((raw.national_rules || {}).application || {}).window_2026);
    var skipped = [], warnings = [], seen = {}, institutions = [];
    var unknownFields = { lyceum: {}, direction: {} };
    var programsSkipped = 0;

    raw.lyceums.forEach(function (l, i) {
      if (!isObj(l)) { skipped.push({ index: i, id: null, reason: 'yozuv obyekt emas' }); return; }
      var id = str(l.id), name = str(l.name);
      if (!id || !name) { skipped.push({ index: i, id: id, reason: 'id yoki name yo‘q' }); return; }
      if (seen[id]) { skipped.push({ index: i, id: id, reason: 'dublikat ID (birinchisi saqlandi)' }); return; }
      seen[id] = true;
      unknownKeys(l, KNOWN_LYCEUM_FIELDS).forEach(function (k) { unknownFields.lyceum[k] = (unknownFields.lyceum[k] || 0) + 1; });

      var inst = {
        id: id, category: 'lyceum', name: name,
        region: str(l.region), city: str(l.city), dataMode: 'catalog',
        attachedTo: str(l.attached_to), address: str(l.address), locationNote: str(l.location_note),
        websiteUniversity: safeHttpsUrl(l.website_university),   // biriktirilgan OTM sayti
        websiteLyceum: safeHttpsUrl(l.website_lyceum),           // litseyning o‘z sayti
        applicationUrl: null,                                    // ariza havolasi — alohida (tasdiqlanmagan)
        languages: Array.isArray(l.languages_of_instruction) ? l.languages_of_instruction.slice() : [],
        seats: normalizeQuota(l.seats_total_2026, l.seats_by_language_2026, CYCLE_DATA, 'official'),
        seatsPrevious: normalizeQuota(l.seats_2025, null, '2025/2026', 'official'),
        durationYears: isNum(l.duration_years) ? l.duration_years : null,
        passingScores: l.passing_scores_by_year === undefined ? null : l.passing_scores_by_year,
        sources: [src.quota],
        programs: []
      };
      if (l.website_university && !inst.websiteUniversity) warnings.push(id + ': website_university https emas — rad etildi');
      if (l.website_lyceum && !inst.websiteLyceum) warnings.push(id + ': website_lyceum https emas — rad etildi');

      var dirs = l.directions;
      if (!Array.isArray(dirs) || !dirs.length) warnings.push(id + ': directions[] bo‘sh yoki yo‘q — litsey dasturlarsiz saqlandi');
      var progSeen = {}, sum = 0;
      (Array.isArray(dirs) ? dirs : []).forEach(function (d) {
        if (isObj(d)) unknownKeys(d, KNOWN_DIRECTION_FIELDS).forEach(function (k) { unknownFields.direction[k] = (unknownFields.direction[k] || 0) + 1; });
        var r = normalizeDirection(d, inst, src, warnings);
        if (r.skip) { programsSkipped++; skipped.push({ index: i, id: id, reason: r.skip }); return; }
        var p = r.program;
        if (progSeen[p.id]) { programsSkipped++; skipped.push({ index: i, id: p.id, reason: 'dublikat dastur kaliti (birinchisi saqlandi)' }); return; }
        progSeen[p.id] = true;
        p.requirements = buildRequirements(raw, src, CYCLE_DATA);
        p.deadline = win ? win.close : null;           // shu sikl (2026/2027) oynasi; sikl yopiq -> holat logic.js da
        p.applicationWindow = win ? { cycle: CYCLE_DATA, open: win.open, close: win.close, confidence: 'official' } : null;
        if (p.quota.value !== null) sum += p.quota.value;
        inst.programs.push(p);
      });
      if (inst.programs.length && inst.seats.value !== null && sum !== inst.seats.value) {
        warnings.push(id + ': yo‘nalishlar yig‘indisi (' + sum + ') litsey jami (' + inst.seats.value + ') bilan mos emas');
      }
      institutions.push(inst);
    });

    var progCount = institutions.reduce(function (n, x) { return n + x.programs.length; }, 0);
    return {
      institutions: institutions, skipped: skipped, warnings: warnings, unknownFields: unknownFields,
      stats: {
        rawLyceums: raw.lyceums.length, loadedLyceums: institutions.length,
        skippedLyceums: skipped.filter(function (s) { return s.reason.indexOf('yo‘nalish') === -1 && s.reason.indexOf('dastur') === -1; }).length,
        programs: progCount, skippedPrograms: programsSkipped
      },
      meta: { cycle: CYCLE_DATA, nextCycle: CYCLE_NEXT, preparedOn: (raw.meta && raw.meta.prepared_on) || null, confidenceLegend: (raw.meta && raw.meta.confidence_legend) || null }
    };
  }

  /** Dasturni boshqa sikl uchun variantga aylantiradi. Eski kvota/sana yangi siklga O'TMAYDI. */
  function programForCycle(program, cycle, rawForRules) {
    if (!program || program.admissionCycle === cycle) return program;
    if (program.dataMode === 'demo') { var d = JSON.parse(JSON.stringify(program)); d.admissionCycle = cycle; return d; }
    var copy = JSON.parse(JSON.stringify(program));
    copy.admissionCycle = cycle;
    copy.previousQuota = program.quota;                     // ma'lumot uchun, arxiv
    copy.quota = { value: null, year: cycle, byLanguage: null, isZero: false, confidence: 'unverified' };
    copy.deadline = null; copy.applicationWindow = null; copy.applicationUrl = null;
    copy.cycleState = 'unknown';
    var src = buildSourceIndex(rawForRules || {});
    copy.requirements = buildRequirements(rawForRules || {}, src, cycle);
    return copy;
  }

  // ---------- demo yozuvlar (prezident maktablari, universitetlar) ----------
  var DEMO_NOTICE = 'DEMO — haqiqiy ma’lumot emas';
  function demoReq(id, label, field, accepted, extra) {
    var r = { id: id, kind: 'profile', label: label, field: field, accepted: accepted, optional: false,
      appliesTo: { cycles: ['*'], note: 'demo' }, source: { label: DEMO_NOTICE, url: null, year: null, confidence: 'unverified', kind: 'demo' },
      confidence: 'official', deadline: null, archivedDeadlines: [], note: DEMO_NOTICE };
    for (var k in (extra || {})) r[k] = extra[k];
    return r;
  }
  function demoProgram(inst, code, name, cycle, reqs, subjects) {
    return {
      id: inst.id + ':' + code, institutionId: inst.id, institutionName: inst.name, category: inst.category,
      region: inst.region, city: inst.city, dataMode: 'demo', code: code, name: name, block: null,
      targetForeignLanguage: null, languages: [], language: null, subjects: subjects || [],
      quota: { value: null, year: null, byLanguage: null, isZero: false, confidence: 'unverified' },
      admissionCycle: cycle, cycleState: 'unknown', deadline: null, applicationUrl: null, applicationPortal: null,
      sources: [{ label: DEMO_NOTICE, url: null, year: null, confidence: 'unverified', kind: 'demo' }],
      requirements: reqs, unknown: [], demoNotice: DEMO_NOTICE
    };
  }
  function demoInstitution(id, category, name, region, city, progs) {
    var inst = { id: id, category: category, name: name, region: region, city: city, dataMode: 'demo',
      attachedTo: null, address: null, locationNote: null, websiteUniversity: null, websiteLyceum: null,
      applicationUrl: null, languages: [], seats: normalizeQuota(null, null, null, 'unverified'),
      seatsPrevious: normalizeQuota(null, null, null, 'unverified'), durationYears: null, passingScores: null,
      sources: [], programs: [], demoNotice: DEMO_NOTICE };
    inst.programs = progs.map(function (p) { return demoProgram(inst, p[0], p[1], CYCLE_NEXT, p[2], p[3]); });
    return inst;
  }
  /** Prezident maktablari va universitetlar uchun belgilangan namunalar (dataMode: 'demo'). */
  function demoInstitutions() {
    var eduG9 = function () { return demoReq('demo-edu', '9-sinf bitiruvchisi bo‘lish (demo)', 'education', ['grade9']); };
    var eduG11 = function () { return demoReq('demo-edu', '11-sinf bitiruvchisi bo‘lish (demo)', 'education', ['grade11', 'graduate']); };
    var rec = function () { return demoReq('demo-school-record', 'Maktab shahodatnomasi (demo)', 'schoolRecord', ['yes']); };
    var photo = function () { return demoReq('demo-photo', 'Foto (demo)', 'photo', ['yes']); };
    var unconf = function () {
      return demoReq('demo-unverified', 'Maxsus shart — tasdiqlanmagan (demo)', 'certificate', ['yes'],
        { confidence: 'unverified', note: DEMO_NOTICE + ': tasdiqlanmagan shart, “aniqlashtirish” holatini ko‘rsatish uchun' });
    };
    return [
      demoInstitution('DEMO-PM-01', 'presidential', 'Demo: Prezident maktabi (namuna 1)', 'Toshkent shahri', 'Toshkent',
        [['DEMO-A', 'Umumiy yo‘nalish (demo)', [eduG9(), rec(), photo(), unconf()], ['Matematika', 'Ingliz tili']]]),
      demoInstitution('DEMO-PM-02', 'presidential', 'Demo: Prezident maktabi (namuna 2)', 'Samarqand viloyati', 'Samarqand',
        [['DEMO-A', 'Umumiy yo‘nalish (demo)', [eduG9(), rec(), photo()], ['Matematika', 'Ona tili']]]),
      demoInstitution('DEMO-UN-01', 'university', 'Demo: Universitet (namuna 1)', 'Toshkent shahri', 'Toshkent',
        [['DEMO-BAK', 'Bakalavriat (demo)', [eduG11(), rec(), photo(), unconf()], ['Matematika', 'Fizika']]]),
      demoInstitution('DEMO-UN-02', 'university', 'Demo: Universitet (namuna 2)', 'Farg‘ona viloyati', 'Farg‘ona',
        [['DEMO-BAK', 'Bakalavriat (demo)', [eduG11(), rec()], ['Tarix', 'Ingliz tili']]]),
    ];
  }

  // ---------- yuklash ----------
  function makeError(code, message, retry) {
    var e = new Error(message);
    e.name = 'CatalogError'; e.code = code; e.retry = retry || null;
    return e;
  }

  /**
   * Katalogni yuklaydi: JSON (HTTP orqali) + demo. Muvaffaqiyatsizlikda CatalogError (retry() bilan) rad etiladi;
   * demo ma'lumot haqiqiy katalog o'rniga JIM qo'yilmaydi.
   * opts: { url, fetchImpl, includeDemo (default true), raw (tayyor JSON — testlar uchun) }
   */
  function loadCatalog(opts) {
    opts = opts || {};
    var url = opts.url || SOURCE_URL;
    var f = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
    var retry = function () { return loadCatalog(opts); };
    var done = function (raw) {
      var res;
      try { res = normalizeLyceums(raw); } catch (e) { e.retry = retry; throw e; }
      var demo = opts.includeDemo === false ? [] : demoInstitutions();
      res.rawMeta = raw.meta || null;
      res.real = res.institutions;
      res.demo = demo;
      res.institutions = res.real.concat(demo);
      res.retry = retry;
      res.forCycle = function (program, cycle) { return programForCycle(program, cycle, raw); };
      return res;
    };
    if (opts.raw) {
      try { return Promise.resolve(done(opts.raw)); } catch (e) { return Promise.reject(e); }
    }
    if (!f) return Promise.reject(makeError('CATALOG_NO_FETCH', 'Brauzer fetch() ni qo‘llamaydi', retry));
    return Promise.resolve().then(function () { return f(url, { cache: 'no-cache' }); })
      .then(function (r) {
        if (!r || !r.ok) throw makeError('CATALOG_HTTP', 'Katalog yuklanmadi (HTTP ' + (r && r.status) + '). Statik HTTP-server orqali oching (file:// ishlamaydi).', retry);
        return r.json().catch(function () { throw makeError('CATALOG_PARSE', 'Katalog fayli buzilgan (JSON o‘qilmadi)', retry); });
      })
      .then(done, function (e) {
        if (e && e.name === 'CatalogError') { e.retry = e.retry || retry; throw e; }
        throw makeError('CATALOG_NETWORK', 'Katalogni yuklab bo‘lmadi: ' + (e && e.message ? e.message : e), retry);
      });
  }

  // ---------- filtr va qidiruv ----------
  /** Kategoriya + region + matn kesishmasi (AND). Nomlar asl yozuvida qaytadi. */
  function filterInstitutions(list, f) {
    f = f || {};
    var q = foldText(f.query), reg = f.region ? foldText(f.region) : '';
    return (list || []).filter(function (inst) {
      if (f.category && inst.category !== f.category) return false;
      if (f.dataMode && inst.dataMode !== f.dataMode) return false;
      if (reg && foldText(inst.region) !== reg) return false;
      if (!q) return true;
      var hay = [inst.name, inst.attachedTo, inst.region, inst.city, inst.id];
      (inst.programs || []).forEach(function (p) { hay.push(p.name, p.code); });
      return foldText(hay.join(' | ')).indexOf(q) !== -1;
    });
  }
  /** Dasturlar bo'yicha qidiruv (kartochka darajasi). */
  function filterPrograms(list, f) {
    f = f || {};
    var q = foldText(f.query);
    var out = [];
    filterInstitutions(list, { category: f.category, region: f.region, dataMode: f.dataMode }).forEach(function (inst) {
      inst.programs.forEach(function (p) {
        if (f.language && p.languages.indexOf(f.language) === -1) return;
        if (q && foldText([inst.name, p.name, p.code, inst.city, inst.attachedTo].join(' | ')).indexOf(q) === -1) return;
        out.push(p);
      });
    });
    return out;
  }
  function listRegions(list, category) {
    var seen = {}, out = [];
    (list || []).forEach(function (i) {
      if (category && i.category !== category) return;
      if (i.region && !seen[i.region]) { seen[i.region] = true; out.push(i.region); }
    });
    return out.sort(function (a, b) { return a.localeCompare(b, 'uz'); });
  }
  function countByCategory(list) {
    var c = { lyceum: 0, presidential: 0, university: 0 };
    (list || []).forEach(function (i) { if (c[i.category] !== undefined) c[i.category]++; });
    return c;
  }
  function flattenPrograms(list) {
    return (list || []).reduce(function (a, i) { return a.concat(i.programs || []); }, []);
  }
  function findInstitution(list, id) {
    for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function findProgram(list, programId) {
    var all = flattenPrograms(list);
    for (var i = 0; i < all.length; i++) if (all[i].id === programId) return all[i];
    return null;
  }

  return {
    SOURCE_URL: SOURCE_URL, CYCLE_DATA: CYCLE_DATA, CYCLE_NEXT: CYCLE_NEXT, CATEGORIES: CATEGORIES, DEMO_NOTICE: DEMO_NOTICE,
    foldText: foldText, slug: slug, safeHttpsUrl: safeHttpsUrl,
    normalizeLyceums: normalizeLyceums, programForCycle: programForCycle, buildRequirements: buildRequirements,
    buildSourceIndex: buildSourceIndex, demoInstitutions: demoInstitutions, loadCatalog: loadCatalog,
    filterInstitutions: filterInstitutions, filterPrograms: filterPrograms, listRegions: listRegions,
    countByCategory: countByCategory, flattenPrograms: flattenPrograms, findInstitution: findInstitution, findProgram: findProgram
  };
});
