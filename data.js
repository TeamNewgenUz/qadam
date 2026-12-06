/* Qadam · data.js (AI-2)
 * Katalog ma'lumoti: akademik_litseylar_uz.json -> normallashgan muassasa/dastur kartochkalari.
 * Brauzerda: window.QadamData + eski global nomlar (categories, institutions, profileFields — docs/05_CONTRACT_FREEZE.md).
 * Node'da: require('./data.js'). DOM va localStorage'ga tegmaydi.
 * Foydalanuvchiga ko'rinadigan matnlar RUS tilida (interfeys shunday); muassasa nomlari/fanlar asl (o'zbek) yozuvida.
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
   * Dastur talablari (ID lar eski nomlar bilan mos: grade, school-record, photo, certificate).
   * Sikl bo'yicha quriladi: arxiv sana (2026 oynasi) keyingi sikl uchun deadline bo'lmaydi.
   * kind: 'profile' (profil maydoni bilan tekshiriladi) | 'action' (harakat, profil maydoni yo'q) | 'info' (faqat ma'lumot).
   * deadline: faqat SHU siklga tegishli tasdiqlangan sana yoki null; archivedDeadlines — boshqa sikl sanalari.
   * scope: { cycles: ['*' | '2026/2027' ...], note } — qoida qaysi tsiklga tegishli.
   */
  function buildRequirements(raw, src, cycle) {
    var nr = (raw && raw.national_rules) || {};
    var app = nr.application || {};
    var exam = nr.entrance_exam || {};
    var win = parseWindow(app.window_2026);
    var examDates = exam.dates_2026 || null;
    var isDataCycle = cycle === CYCLE_DATA;
    var maxL = isNum(app.max_lyceums) ? app.max_lyceums : 3;
    var reqs = [];

    reqs.push({
      id: 'grade', kind: 'profile', label: 'Окончить 9-й класс',
      field: 'grade', accepted: ['grade9'], unclear: ['graduate'], optional: false,
      scope: { cycles: ['*'], note: 'Постоянное положение ПКМ-320 (2024): выпускник 9 класса общеобразовательной школы' },
      source: src.regulation, confidence: 'official', deadline: null, archivedDeadlines: [],
      note: 'Принимаются выпускники 9 класса текущего года; возрастного ограничения в источнике нет.'
    });
    reqs.push({
      id: 'school-record', kind: 'profile', label: 'Подготовить документ об образовании (электронное свидетельство 9 класса)',
      field: 'schoolRecord', accepted: ['yes'], optional: false,
      scope: { cycles: [CYCLE_DATA], note: 'Порядок подачи 2026/2027; для следующего цикла не подтверждён' },
      source: src.order, confidence: 'official', deadline: null, archivedDeadlines: [],
      note: 'Свидетельство подтягивается из системы автоматически; минимального балла аттестата в документах нет.'
    });
    reqs.push({
      id: 'photo', kind: 'profile', label: 'Подготовить фото 3,5×4,5 для заявки',
      field: 'photo', accepted: ['yes'], optional: false, conditional: true,
      scope: { cycles: [CYCLE_DATA], note: 'Требуется при регистрации по свидетельству о рождении (не по ID-карте)' },
      source: src.order, confidence: 'official', deadline: null, archivedDeadlines: [],
      note: 'Условие применяется только при регистрации по свидетельству о рождении.'
    });
    reqs.push({
      id: 'certificate', kind: 'profile', label: 'Языковой или предметный сертификат (по желанию)',
      field: 'certificate', accepted: ['yes'], optional: true,
      scope: { cycles: ['*'], note: 'ПКМ-320, приложение 2: максимальный балл по соответствующему предмету (для иностранного языка — от B1)' },
      source: src.regulation, confidence: 'official', deadline: null, archivedDeadlines: [],
      note: 'Необязательно: отсутствие сертификата не считается невыполненным условием.'
    });
    reqs.push({
      id: 'apply-portal', kind: 'action',
      label: 'Подать заявку через my.edu.uz (не более ' + maxL + ' лицеев, один язык обучения)',
      field: null, accepted: [], optional: false,
      scope: { cycles: ['*'], note: 'Окно подачи и порядок опубликованы только для 2026/2027; для следующего цикла не подтверждены' },
      source: src.order, confidence: isDataCycle ? 'official' : 'unverified',
      deadline: isDataCycle && win ? { date: win.close, from: win.open, cycle: CYCLE_DATA, confidence: 'official', label: 'Окно подачи ' + CYCLE_DATA } : null,
      archivedDeadlines: !isDataCycle && win ? [{ date: win.close, from: win.open, cycle: CYCLE_DATA, label: 'Окно подачи ' + CYCLE_DATA + ' (архив)' }] : [],
      note: app.rule || null
    });
    reqs.push({
      id: 'entrance-test', kind: 'action', label: 'Пройти вступительный тест (60 вопросов, максимум 146 баллов)',
      field: null, accepted: [], optional: false,
      scope: { cycles: [CYCLE_DATA, CYCLE_NEXT], note: 'Структура теста одинакова для 2026/2027 и 2027/2028; даты известны только для 2026/2027' },
      source: isDataCycle ? src.order : src.exam2027, confidence: isDataCycle ? 'official' : 'media',
      deadline: isDataCycle && examDates ? { date: '2026-07-25', from: '2026-07-24', cycle: CYCLE_DATA, confidence: 'official', label: 'Тест ' + examDates } : null,
      archivedDeadlines: !isDataCycle && examDates ? [{ date: '2026-07-25', from: '2026-07-24', cycle: CYCLE_DATA, label: 'Тест ' + CYCLE_DATA + ' (архив)' }] : [],
      note: null
    });
    // faqat ma'lumot — hech qachon vazifa bo'lmaydi
    reqs.push({
      id: 'info-passing-scores', kind: 'info', label: 'Проходные баллы', field: null, accepted: [], optional: true,
      scope: { cycles: ['*'], note: '' }, source: null, confidence: 'unverified', deadline: null, archivedDeadlines: [],
      note: 'Проходные баллы по лицею и направлению в открытых источниках не найдены (null). Прогноза зачисления нет.'
    });

    return reqs.filter(function (r) {
      var c = r.scope.cycles;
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
    return { total: v, cycle: year, byLanguage: bl, isZero: v === 0, confidence: v === null ? 'unverified' : confidence };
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
    if (quota.total === null) warnings.push(id + ': kvota ma’lumoti yo‘q (null)');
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
      throw makeError('CATALOG_INVALID', 'Структура файла каталога неверна: нет массива lyceums[]');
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
        p.deadline = null;                              // freeze: faqat FAOL tasdiqlangan sana; 2026/2027 oynasi yopilgan -> applicationWindow da
        p.applicationWindow = win ? { cycle: CYCLE_DATA, open: win.open, close: win.close, confidence: 'official' } : null;   // arxiv: logic.applicationState() -> closed
        if (p.quota.total !== null) sum += p.quota.total;
        inst.programs.push(p);
      });
      if (inst.programs.length && inst.seats.total !== null && sum !== inst.seats.total) {
        warnings.push(id + ': yo‘nalishlar yig‘indisi (' + sum + ') litsey jami (' + inst.seats.total + ') bilan mos emas');
      }
      institutions.push(withCompat(inst));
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
    copy.quota = { total: null, cycle: cycle, byLanguage: null, isZero: false, confidence: 'unverified' };
    copy.deadline = null; copy.applicationWindow = null; copy.applicationUrl = null;
    copy.cycleState = 'unknown';
    var src = buildSourceIndex(rawForRules || {});
    copy.requirements = buildRequirements(rawForRules || {}, src, cycle);
    return copy;
  }

  // ---------- demo yozuvlar (prezident maktablari, universitetlar) ----------
  var DEMO_NOTICE = 'ДЕМО — не реальные данные';
  var DEMO_SOURCE = { label: DEMO_NOTICE, url: null, year: null, confidence: 'unverified' };
  function demoReq(id, label, field, accepted, extra) {
    var r = { id: id, kind: 'profile', label: label, field: field, accepted: accepted, optional: false, demo: true,
      scope: { cycles: ['*'], note: 'демо' }, source: DEMO_SOURCE,
      confidence: 'official', deadline: null, archivedDeadlines: [], note: DEMO_NOTICE };
    for (var k in (extra || {})) r[k] = extra[k];
    return r;
  }
  function demoProgram(inst, code, name, cycle, reqs, subjects) {
    return {
      id: inst.id + ':' + code, institutionId: inst.id, institutionName: inst.name, category: inst.category,
      region: inst.region, city: inst.city, dataMode: 'demo', code: code, name: name, block: null,
      targetForeignLanguage: null, languages: [], language: null, subjects: subjects || [],
      quota: { total: null, cycle: null, byLanguage: null, isZero: false, confidence: 'unverified' },
      admissionCycle: cycle, cycleState: 'unknown', deadline: null, applicationUrl: null, applicationPortal: null,
      applicationWindow: null, sources: [DEMO_SOURCE],
      requirements: reqs, unknown: [], demoNotice: DEMO_NOTICE
    };
  }
  function demoInstitution(id, category, name, region, city, progs) {
    var inst = { id: id, category: category, name: name, region: region, city: city, dataMode: 'demo',
      attachedTo: null, address: null, locationNote: null, websiteUniversity: null, websiteLyceum: null,
      applicationUrl: null, languages: [], seats: normalizeQuota(null, null, null, 'unverified'),
      seatsPrevious: normalizeQuota(null, null, null, 'unverified'), durationYears: null, passingScores: null,
      sources: [DEMO_SOURCE], programs: [], demoNotice: DEMO_NOTICE };
    inst.programs = progs.map(function (p) { return demoProgram(inst, p[0], p[1], CYCLE_NEXT, p[2], p[3]); });
    return withCompat(inst);
  }
  /** Prezident maktablari va universitetlar uchun belgilangan namunalar (dataMode: 'demo'). */
  function demoInstitutions() {
    var gr4 = function () { return demoReq('grade', 'Окончить 4-й класс (демо)', 'grade', ['grade4']); };
    var gr11 = function () { return demoReq('grade', 'Завершить среднее образование (демо)', 'grade', ['grade11', 'graduate']); };
    var rec = function (t) { return demoReq('school-record', t, 'schoolRecord', ['yes']); };
    var photo = function () { return demoReq('photo', 'Подготовить фото для заявки (демо)', 'photo', ['yes']); };
    var cert = function () {
      return demoReq('certificate', 'Языковой сертификат (демо, условие не подтверждено)', 'certificate', ['yes'],
        { confidence: 'unverified', note: DEMO_NOTICE + ': неподтверждённое условие — показывает статус «Нужно уточнить»' });
    };
    return [
      demoInstitution('DEMO-PM-01', 'presidential', 'Демо: Президентская школа (образец 1)', 'Toshkent shahri', 'Toshkent',
        [['DEMO-A', 'Математика и английский язык (демо)', [gr4(), rec('Подготовить табель успеваемости (демо)'), photo(), cert()], ['Matematika', 'Ingliz tili']]]),
      demoInstitution('DEMO-PM-02', 'presidential', 'Демо: Президентская школа (образец 2)', 'Samarqand viloyati', 'Samarqand',
        [['DEMO-A', 'Общий профиль (демо)', [gr4(), rec('Подготовить табель успеваемости (демо)'), photo()], ['Matematika', 'Ona tili']]]),
      demoInstitution('DEMO-UN-01', 'university', 'Демо: Университет (образец 1)', 'Toshkent shahri', 'Toshkent',
        [['DEMO-BAK', 'Компьютерные науки (демо)', [gr11(), rec('Подготовить аттестат или диплом (демо)'), cert()], ['Matematika', 'Fizika']]]),
      demoInstitution('DEMO-UN-02', 'university', 'Демо: Университет (образец 2)', 'Farg‘ona viloyati', 'Farg‘ona',
        [['DEMO-BAK', 'Гуманитарный профиль (демо)', [gr11(), rec('Подготовить аттестат или диплом (демо)'), photo()], ['Tarix', 'Ingliz tili']]]),
    ];
  }

  /** Eski (Qadam_Source) tekis maydonlar: program, description, deadline, requirements — birinchi dasturni aks ettiradi. */
  function withCompat(inst) {
    var p = inst.programs && inst.programs[0];
    inst.program = p ? p.name : null;
    inst.description = p && p.subjects.length ? p.subjects.join(', ') : null;
    inst.deadline = p ? p.deadline : null;
    inst.requirements = p ? p.requirements : [];
    return inst;
  }

  // ---------- yuklash ----------
  function makeError(code, message, retry) {
    var e = new Error(message);
    e.name = 'CatalogError'; e.code = code; e.retry = retry || null;
    return e;
  }

  // Eski global `institutions` massivi O'RNIDA to'ldiriladi (app.js havolasi buzilmasin).
  // Boshlang'ich holat: faqat demo kartochkalar (status.state === 'demo-only') — haqiqiy katalog yuklanmagan.
  var institutionsList = demoInstitutions();
  var status = { state: 'demo-only', error: null, stats: null, loadedAt: null };
  function applyToGlobal(list) {
    institutionsList.length = 0;
    list.forEach(function (i) { institutionsList.push(i); });
  }

  /**
   * Katalogni yuklaydi: JSON (HTTP orqali) + demo. Muvaffaqiyatsizlikda CatalogError (code, message, retry()) rad etiladi;
   * demo ma'lumot haqiqiy katalog o'rniga JIM qo'yilmaydi: status.state = 'error', institutions o'zgarmaydi (demo-only).
   * opts: { url, fetchImpl, includeDemo (default true), raw (tayyor JSON), apply (default true: global institutions ni to'ldirish) }
   */
  function loadCatalog(opts) {
    opts = opts || {};
    var url = opts.url || SOURCE_URL;
    var f = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
    var retry = function () { return loadCatalog(opts); };
    var fail = function (e) {
      if (opts.apply !== false) { status.state = 'error'; status.error = { code: e.code, message: e.message }; }
      e.retry = e.retry || retry;
      throw e;
    };
    var done = function (raw) {
      var res = normalizeLyceums(raw);
      var demo = opts.includeDemo === false ? [] : demoInstitutions();
      res.rawMeta = raw.meta || null;
      res.real = res.institutions;
      res.demo = demo;
      res.institutions = res.real.concat(demo);
      res.retry = retry;
      res.forCycle = function (program, cycle) { return programForCycle(program, cycle, raw); };
      if (opts.apply !== false) {
        applyToGlobal(res.institutions);
        status.state = 'loaded'; status.error = null; status.stats = res.stats; status.loadedAt = new Date().toISOString();
      }
      return res;
    };
    if (opts.raw) {
      try { return Promise.resolve(done(opts.raw)); } catch (e) { return Promise.reject((function () { try { fail(e); } catch (x) { return x; } })()); }
    }
    if (!f) return Promise.reject((function () { try { fail(makeError('CATALOG_NO_FETCH', 'Браузер не поддерживает fetch()', retry)); } catch (x) { return x; } })());
    return Promise.resolve().then(function () { return f(url, { cache: 'no-cache' }); })
      .then(function (r) {
        if (!r || !r.ok) throw makeError('CATALOG_HTTP', 'Каталог не загрузился (HTTP ' + (r && r.status) + '). Откройте сайт через статический HTTP-сервер (file:// не работает).', retry);
        return r.json().catch(function () { throw makeError('CATALOG_PARSE', 'Файл каталога повреждён: JSON не прочитан', retry); });
      })
      .then(done)
      .catch(function (e) {
        if (!(e && e.name === 'CatalogError')) e = makeError('CATALOG_NETWORK', 'Не удалось загрузить каталог: ' + (e && e.message ? e.message : e), retry);
        return fail(e);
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

  var categories = [
    { id: 'lyceum', name: 'Академические лицеи', symbol: '▱' },
    { id: 'presidential', name: 'Президентские школы', symbol: '✧' },
    { id: 'university', name: 'Университеты', symbol: '◈' }
  ];
  var profileFields = [
    { key: 'grade', label: 'Уровень образования', options: [
      ['', 'Выберите уровень'], ['grade4', 'Окончен 4-й класс'], ['grade9', 'Окончен 9-й класс'],
      ['grade11', 'Окончен 11-й класс'], ['graduate', 'Окончен лицей или колледж']
    ] },
    { key: 'schoolRecord', label: 'Документ об образовании' },
    { key: 'photo', label: 'Фото для заявки' },
    { key: 'certificate', label: 'Языковой сертификат' }
  ];

  return {
    categories: categories, institutions: institutionsList, profileFields: profileFields, status: status,
    SOURCE_URL: SOURCE_URL, CYCLE_DATA: CYCLE_DATA, CYCLE_NEXT: CYCLE_NEXT, CATEGORIES: CATEGORIES, DEMO_NOTICE: DEMO_NOTICE,
    foldText: foldText, slug: slug, safeHttpsUrl: safeHttpsUrl,
    normalizeLyceums: normalizeLyceums, programForCycle: programForCycle, buildRequirements: buildRequirements,
    buildSourceIndex: buildSourceIndex, demoInstitutions: demoInstitutions, loadCatalog: loadCatalog,
    filterInstitutions: filterInstitutions, filterPrograms: filterPrograms, listRegions: listRegions,
    countByCategory: countByCategory, flattenPrograms: flattenPrograms, findInstitution: findInstitution, findProgram: findProgram
  };
});

// Eski (frozen) global nomlar — app.js ularni to'g'ridan-to'g'ri ishlatadi (classic <script>).
// `institutions` — QadamData.institutions bilan BIR XIL massiv; loadCatalog() uni joyida to'ldiradi.
var _qadamData = (typeof module === 'object' && module.exports) ? module.exports : QadamData;
const categories = _qadamData.categories;
const institutions = _qadamData.institutions;
const profileFields = _qadamData.profileFields;
