/* Qadam · ai.js — ИИ-помощник: аналитика результатов (docs/07_AI_CONTRACT.md §2) и клиент /api/ai/*.
 * DOM'ga ham, localStorage'ga ham tegmaydi. Brauzerda: window.QadamAI; Node'da: require('./ai.js').
 * Analitika — sof funksiyalar, AI'siz va har doim ishlaydi. Client — ixtiyoriy (backend bo'lsa).
 * AI matni faqat textContent bilan chiqariladi (app.js); bu modul HTML qaytarmaydi.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QadamAI = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var HISTORY_LIMIT = 200;      // state.practiceHistory
  var ANALYZE_LIMIT = 50;       // POST /api/ai/analyze
  var CHAT_LIMIT = 20;          // POST /api/ai/chat: xabarlar soni
  var MESSAGE_LIMIT = 2000;     // har xabar uzunligi
  var WEAK = 0.6, STRONG = 0.8, BLOCK_LIMIT = 5;
  var TRACKS = ['university', 'lyceum', 'presidential'];
  var DISCLAIMER = 'Ответ ИИ может содержать ошибки. Сверяйтесь с официальными источниками.';

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function str(v, max) {
    if (typeof v !== 'string') return '';
    var s = v.trim();
    return max && s.length > max ? s.slice(0, max) : s;
  }
  function clampInt(v, lo, hi) { return Math.min(hi, Math.max(lo, Math.round(v))); }
  function time(value) { var ms = Date.parse(value); return isFinite(ms) ? ms : NaN; }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  /* ---------- natijalar: tozalash va tarix ---------- */

  /** Bitta natija (analyze/results shakli) -> toza nusxa yoki null. */
  function cleanResult(r) {
    if (!r || typeof r !== 'object') return null;
    var testId = str(r.testId, 120);
    if (!testId || !isNum(r.correct) || !isNum(r.total) || r.total < 0 || r.correct < 0) return null;
    var takenAt = str(r.takenAt, 40);
    if (!takenAt || !isFinite(time(takenAt))) return null;
    var percent = isNum(r.percent) ? r.percent : (r.total ? Math.round((r.correct / r.total) * 100) : 0);
    var out = { testId: testId, percent: clampInt(percent, 0, 100), correct: Math.round(r.correct), total: Math.round(r.total), blocks: [], takenAt: takenAt };
    var title = str(r.title, 160);
    if (title) out.title = title;
    if (TRACKS.indexOf(r.track) !== -1) out.track = r.track;
    if (Array.isArray(r.blocks)) {
      r.blocks.forEach(function (b) {
        if (!b || typeof b !== 'object') return;
        var id = str(b.id, 80);
        if (!id || !isNum(b.correct) || !isNum(b.total) || b.total < 0 || b.correct < 0) return;
        var block = { id: id, correct: Math.round(b.correct), total: Math.round(b.total) };
        var bt = str(b.title, 160);
        if (bt) block.title = bt;
        out.blocks.push(block);
      });
    }
    return out;
  }

  function resultKey(r) { return r.testId + '|' + r.takenAt; }

  /** Saqlangan tarix -> toza ro'yxat (eskisidan yangisiga), dublikatsiz, ≤ 200 (yangilari qoladi). */
  function cleanHistory(list) {
    if (!Array.isArray(list)) return [];
    var seen = {}, out = [];
    list.forEach(function (item) {
      var r = cleanResult(item);
      if (!r || seen[resultKey(r)]) return;
      seen[resultKey(r)] = true;
      out.push(r);
    });
    out.sort(function (a, b) { return time(a.takenAt) - time(b.takenAt); });
    return out.length > HISTORY_LIMIT ? out.slice(out.length - HISTORY_LIMIT) : out;
  }

  /** Tarixga natijalar qo'shish (dublikat testId+takenAt qo'shilmaydi). Yangi massiv qaytaradi. */
  function addResults(history, results) {
    return cleanHistory((Array.isArray(history) ? history : []).concat(Array.isArray(results) ? results : [results]));
  }

  /** Eski state.practice ({[testId]: {date, correct, total, percent}}) — tarixda yo'q bo'lsa, bloksiz natija sifatida. */
  function withLegacy(history, practice) {
    var list = cleanHistory(history);
    if (!practice || typeof practice !== 'object') return list;
    var known = {};
    list.forEach(function (r) { known[r.testId] = true; });
    var extra = [];
    Object.keys(practice).forEach(function (id) {
      var p = practice[id];
      if (known[id] || !p) return;
      extra.push({ testId: id, correct: p.correct, total: p.total, percent: p.percent, blocks: [], takenAt: p.date });
    });
    return extra.length ? addResults(list, extra) : list;
  }

  /* ---------- §2 analitika ---------- */

  /** results -> {attempts, averagePercent, bestPercent, byTest, weakBlocks, strongBlocks} (docs/07 §2). */
  function analytics(results) {
    var list = [];
    (Array.isArray(results) ? results : []).forEach(function (item, index) {
      var r = cleanResult(item);
      if (r) list.push({ r: r, t: time(r.takenAt), i: index });
    });
    // Xronologik tartib; vaqt teng bo'lsa — kirish tartibi.
    list.sort(function (a, b) { return a.t - b.t || a.i - b.i; });

    var out = { attempts: list.length, averagePercent: 0, bestPercent: 0, byTest: [], weakBlocks: [], strongBlocks: [] };
    if (!list.length) return out;

    var sum = 0, best = 0, tests = {}, order = [], blocks = {}, blockOrder = [];
    list.forEach(function (entry) {
      var r = entry.r;
      sum += r.percent;
      if (r.percent > best) best = r.percent;
      var t = tests[r.testId];
      if (!t) {
        t = tests[r.testId] = { testId: r.testId, title: r.title || '', attempts: 0, best: 0, first: r.percent, last: r.percent, lastAt: entry.t };
        order.push(r.testId);
      }
      t.attempts++;
      if (r.percent > t.best) t.best = r.percent;
      t.last = r.percent;
      t.lastAt = entry.t;
      if (r.title) t.title = r.title;
      r.blocks.forEach(function (b) {
        var key = r.testId + '\u0000' + b.id;
        var agg = blocks[key];
        if (!agg) { agg = blocks[key] = { testId: r.testId, blockId: b.id, title: b.title || '', correct: 0, total: 0 }; blockOrder.push(key); }
        agg.correct += b.correct;
        agg.total += b.total;
        if (b.title) agg.title = b.title;
      });
    });
    out.averagePercent = Math.round(sum / list.length);
    out.bestPercent = best;
    out.byTest = order.map(function (id) {
      var t = tests[id];
      return { testId: t.testId, title: t.title, attempts: t.attempts, best: t.best, last: t.last, first: t.first, trend: t.last - t.first, lastAt: t.lastAt };
    }).sort(function (a, b) { return b.lastAt - a.lastAt || cmp(a.testId, b.testId); })
      .map(function (t) { delete t.lastAt; return t; });

    var all = blockOrder.map(function (key) {
      var b = blocks[key];
      return { testId: b.testId, blockId: b.blockId, title: b.title, share: b.total ? b.correct / b.total : 0, correct: b.correct, total: b.total };
    }).filter(function (b) { return b.total > 0; });
    var tie = function (a, b) { return cmp(a.testId, b.testId) || cmp(a.blockId, b.blockId); };
    out.weakBlocks = all.filter(function (b) { return b.share < WEAK; })
      .sort(function (a, b) { return a.share - b.share || tie(a, b); }).slice(0, BLOCK_LIMIT);
    out.strongBlocks = all.filter(function (b) { return b.share >= STRONG; })
      .sort(function (a, b) { return b.share - a.share || tie(a, b); }).slice(0, BLOCK_LIMIT);
    return out;
  }

  /** Trend -> {kind: 'up'|'down'|'flat'|'single', icon, delta}. UI matnni o'zi tarjima qiladi. */
  function trendInfo(test) {
    if (!test || test.attempts < 2) return { kind: 'single', icon: 'horizontal_rule', delta: 0 };
    if (test.trend > 0) return { kind: 'up', icon: 'trending_up', delta: test.trend };
    if (test.trend < 0) return { kind: 'down', icon: 'trending_down', delta: test.trend };
    return { kind: 'flat', icon: 'trending_flat', delta: 0 };
  }

  /* ---------- AI-testlar ---------- */

  var TRANSLIT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l',
    м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
    ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h' };

  /**
   * "Математика", "Ingliz tili" -> "matematika", "ingliz-tili" (testId va blok id uchun).
   * Faqat [a-z0-9-]: server testId ni /^[A-Za-z0-9._:-]{1,64}$/ bilan tekshiradi (backend Practice\Analytics).
   */
  function slug(value) {
    var src = str(value, 80).toLowerCase().replace(/[‘’ʻʼ`']/g, '');
    var s = '';
    for (var i = 0; i < src.length; i++) {
      var ch = src.charAt(i);
      s += Object.prototype.hasOwnProperty.call(TRANSLIT, ch) ? TRANSLIT[ch] : ch;
    }
    s = s.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
    if (s) return s;
    if (!src) return 'subject';
    var h = 5381;   // lotin/kirilldan boshqa yozuv: barqaror xesh
    for (var j = 0; j < src.length; j++) h = ((h * 33) ^ src.charCodeAt(j)) >>> 0;
    return 'subject-' + h.toString(36);
  }

  /** Bir xil yo'nalish+fan bo'yicha AI-testlar analitikada bitta qatorda (trend ko'rinadi). */
  function aiTestId(track, subject) {
    return 'ai-' + (TRACKS.indexOf(track) !== -1 ? track : 'mixed') + '-' + slug(subject);
  }

  /** Server bergan test -> brauzer tekshiruvi (server ham tekshiradi). Yaroqsiz savollar tashlanadi; < 3 -> null. */
  function cleanAiTest(test) {
    if (!test || typeof test !== 'object' || !Array.isArray(test.questions)) return null;
    var ids = {};
    var questions = [];
    test.questions.forEach(function (q, index) {
      if (!q || typeof q !== 'object') return;
      var text = str(q.q, 1000), why = str(q.why, 1500);
      if (!text || !Array.isArray(q.options) || q.options.length !== 4) return;
      var options = q.options.map(function (o) { return str(o, 400); });
      if (options.some(function (o) { return !o; })) return;
      if (!(q.answer === 0 || q.answer === 1 || q.answer === 2 || q.answer === 3)) return;
      var id = str(q.id, 40) || 'q' + (index + 1);
      if (ids[id]) id = id + '-' + (index + 1);
      ids[id] = true;
      questions.push({ id: id, q: text, options: options, answer: q.answer, why: why });
    });
    if (questions.length < 3) return null;
    var subject = str(test.subject, 80);
    return {
      id: str(test.id, 80), track: TRACKS.indexOf(test.track) !== -1 ? test.track : '',
      subject: subject, difficulty: str(test.difficulty, 10), lang: test.lang === 'uz' ? 'uz' : 'ru',
      title: str(test.title, 160) || subject, questions: questions
    };
  }

  /** AI-test javoblari -> tarix natijasi (blok = fan). */
  function scoreAiTest(test, answers, takenAt) {
    var given = answers && typeof answers === 'object' ? answers : {};
    var correct = 0;
    test.questions.forEach(function (q) { if (given[q.id] === q.answer) correct++; });
    var total = test.questions.length;
    var subject = test.subject || test.title;
    var result = {
      testId: aiTestId(test.track, subject),
      title: subject, percent: total ? Math.round((correct / total) * 100) : 0, correct: correct, total: total,
      blocks: [{ id: slug(subject), title: subject, correct: correct, total: total }],
      takenAt: takenAt || new Date().toISOString()
    };
    if (test.track) result.track = test.track;
    return result;
  }

  /** Generator formasi -> POST /api/ai/practice/generate kirishi (yoki {error: field}). */
  function generatePayload(form) {
    form = form || {};
    var subject = str(form.subject, 80);
    if (!subject) return { error: 'subject' };
    if (TRACKS.indexOf(form.track) === -1) return { error: 'track' };
    var count = Number(form.count);
    var body = { track: form.track, subject: subject, count: isNum(count) ? clampInt(count, 3, 10) : 5 };
    if (['easy', 'medium', 'hard'].indexOf(form.difficulty) !== -1) body.difficulty = form.difficulty;
    body.lang = form.lang === 'uz' ? 'uz' : 'ru';
    if (str(form.provider)) body.provider = str(form.provider);
    return body;
  }

  /* ---------- suhbat ---------- */

  /** Lenta -> POST /api/ai/chat messages: faqat user/assistant, xatosiz, oxirgi 20 ta, har biri ≤ 2000, oxirgisi user. */
  function chatMessages(log) {
    var list = (Array.isArray(log) ? log : []).filter(function (m) {
      return m && (m.role === 'user' || m.role === 'assistant') && !m.error && typeof m.content === 'string' && m.content.trim();
    }).map(function (m) { return { role: m.role, content: m.content.trim().slice(0, MESSAGE_LIMIT) }; });
    while (list.length && list[list.length - 1].role !== 'user') list.pop();
    list = list.slice(-CHAT_LIMIT);
    while (list.length && list[0].role !== 'user') list.shift();   // suhbat user bilan boshlansin
    return list;
  }

  function chatPayload(log, opts) {
    opts = opts || {};
    var body = { messages: chatMessages(log), lang: opts.lang === 'uz' ? 'uz' : 'ru' };
    if (str(opts.provider)) body.provider = str(opts.provider);
    if (str(opts.programId)) {
      body.programId = str(opts.programId);
      if (str(opts.cycle)) body.cycle = str(opts.cycle);
    }
    return body;
  }

  /**
   * Tayyor savollar (ruscha manba; UI t() bilan tarjima qiladi).
   * ctx: {category?, programName?, institutionName?, weakBlock?}
   * -> [{text, values?}]
   */
  function suggestions(ctx) {
    ctx = ctx || {};
    var list = [];
    if (ctx.programName) {
      list.push({ text: 'Какие требования у программы «{program}»?', values: { program: ctx.programName } });
      list.push({ text: 'Сравни мои шансы на «{program}» с другими вариантами', values: { program: ctx.programName } });
    }
    if (ctx.category === 'university') list.push({ text: 'Как готовиться к DTM?' });
    list.push({ text: 'Какие документы нужны в лицей?' });
    if (ctx.category !== 'university') list.push({ text: 'Как готовиться к DTM?' });
    if (!ctx.programName) list.push({ text: 'Сравни мои шансы: академический лицей или Президентская школа?' });
    if (ctx.weakBlock) list.push({ text: 'Как подтянуть тему «{block}»?', values: { block: ctx.weakBlock } });
    var seen = {};
    return list.filter(function (s) { if (seen[s.text]) return false; seen[s.text] = true; return true; }).slice(0, 5);
  }

  /* ---------- tahlil ---------- */

  /** Tarix -> POST /api/ai/analyze kirishi: oxirgi ≤ 50 natija (+ maqsad). */
  function analyzePayload(history, opts) {
    opts = opts || {};
    var results = cleanHistory(history).slice(-ANALYZE_LIMIT);
    var body = { results: results, lang: opts.lang === 'uz' ? 'uz' : 'ru' };
    if (opts.goal && str(opts.goal.programId)) {
      body.goal = { programId: str(opts.goal.programId) };
      if (str(opts.goal.cycle)) body.goal.cycle = str(opts.goal.cycle);
    }
    if (str(opts.provider)) body.provider = str(opts.provider);
    return body;
  }

  /** analyze javobi -> xavfsiz shakl (faqat satrlar; ro'yxatlar ≤ 6). */
  function cleanAnalysis(data) {
    if (!data || typeof data !== 'object') return null;
    var list = function (v) { return (Array.isArray(v) ? v : []).map(function (s) { return str(s, 600); }).filter(Boolean).slice(0, 6); };
    var plan = (Array.isArray(data.plan) ? data.plan : []).map(function (p) {
      return p && typeof p === 'object' ? { step: str(p.step, 400), why: str(p.why, 600) } : { step: str(p, 400), why: '' };
    }).filter(function (p) { return p.step; }).slice(0, 6);
    var summary = str(data.summary, 3000);
    if (!summary && !plan.length) return null;
    return { summary: summary, strengths: list(data.strengths), weaknesses: list(data.weaknesses), plan: plan,
      provider: str(data.provider, 40), model: str(data.model, 80) };
  }

  /* ---------- status va xatolar ---------- */

  /** GET /api/ai/status javobi -> {enabled, defaultProvider, providers:[{id,label,model,configured}], limits}. */
  function cleanStatus(data) {
    if (!data || typeof data !== 'object') return null;
    var providers = (Array.isArray(data.providers) ? data.providers : []).map(function (p) {
      return p && typeof p === 'object' && str(p.id) ? { id: str(p.id, 40), label: str(p.label, 60) || str(p.id, 40), model: str(p.model, 80), configured: p.configured === true } : null;
    }).filter(Boolean);
    var enabled = data.enabled === true && providers.some(function (p) { return p.configured; });
    var def = str(data.defaultProvider, 40);
    var configured = providers.filter(function (p) { return p.configured; });
    if (!configured.some(function (p) { return p.id === def; })) def = configured.length ? configured[0].id : '';
    var limits = data.limits && typeof data.limits === 'object' ? data.limits : {};
    return { enabled: enabled, defaultProvider: def, providers: providers,
      limits: { perHour: isNum(limits.perHour) ? limits.perHour : null, signedIn: limits.signedIn === true } };
  }

  /**
   * Xato -> foydalanuvchi uchun ruscha shablon (UI t(text, values) qiladi).
   * {status, code, retryAfter (soniya)} -> {kind, text, values, retry}
   */
  function errorMessage(err) {
    var status = err && isNum(err.status) ? err.status : 0;
    var code = err && err.code ? String(err.code) : '';
    if (status === 503 || code === 'ai_unavailable') return { kind: 'unavailable', text: 'ИИ не настроен на сервере', values: {}, retry: false };
    if (status === 429 || code === 'rate_limited') {
      var sec = err && isNum(err.retryAfter) && err.retryAfter > 0 ? err.retryAfter : 3600;
      return { kind: 'rate', text: 'Лимит запросов, попробуйте через {n} мин', values: { n: Math.max(1, Math.ceil(sec / 60)) }, retry: false };
    }
    if (status === 502 || code === 'ai_upstream_error' || code === 'ai_bad_output') {
      return { kind: 'upstream', text: 'Сервис ИИ не ответил, попробуйте ещё раз', values: {}, retry: true };
    }
    if (status === 422 || code === 'validation_failed') return { kind: 'validation', text: 'Проверьте введённые данные.', values: {}, retry: false };
    if (status === 0 || code === 'network_error' || code === 'bad_response') {
      return { kind: 'network', text: 'Сервер недоступен. Проверьте подключение и повторите.', values: {}, retry: true };
    }
    return { kind: 'other', text: 'Не удалось выполнить запрос.', values: {}, retry: true };
  }

  /* ---------- fetch-klient (api.js da AI endpointlari yo'q) ---------- */

  function AiError(status, code, message, details, retryAfter) {
    this.name = 'AiError';
    this.status = status;
    this.code = code;
    this.message = message;
    this.details = details || null;
    this.retryAfter = retryAfter;
  }
  AiError.prototype = Object.create(Error.prototype);
  AiError.prototype.constructor = AiError;

  /**
   * createClient({baseUrl, fetchImpl}) — same-origin, credentials, X-CSRF-Token (GET /api/auth/csrf),
   * 403 csrf_failed -> token bir marta yangilanadi va so'rov qayta yuboriladi.
   */
  function createClient(opts) {
    opts = opts || {};
    var base = (opts.baseUrl || '').replace(/\/+$/, '');
    var csrf = null, csrfPending = null;

    function impl() {
      var f = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
      if (!f) throw new AiError(0, 'network_error', 'fetch() is not available');
      return f;
    }
    function raw(method, path, body, headers) {
      var init = { method: method, credentials: 'same-origin', headers: headers || {} };
      init.headers.Accept = 'application/json';
      if (body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
      var p;
      try { p = Promise.resolve(impl()(base + path, init)); } catch (e) { p = Promise.reject(e); }
      return p.then(function (res) {
        return res.text().then(function (text) {
          var json = null;
          if (text) { try { json = JSON.parse(text); } catch (e) { json = undefined; } }
          return { res: res, json: json };
        });
      }, function (e) {
        if (e instanceof AiError) throw e;
        throw new AiError(0, 'network_error', 'network');
      });
    }
    function retryAfter(res, json) {
      var h = res && res.headers && typeof res.headers.get === 'function' ? res.headers.get('Retry-After') : null;
      var n = h !== null && h !== undefined && h !== '' ? Number(h) : NaN;
      if (isFinite(n)) return n;
      var d = json && json.error && json.error.details;
      return d && isNum(d.retryAfter) ? d.retryAfter : undefined;
    }
    function toError(r) {
      var e = r.json && r.json.error;
      if (e && typeof e === 'object') return new AiError(r.res.status, String(e.code || 'error'), String(e.message || ''), e.details, retryAfter(r.res, r.json));
      return new AiError(r.res.status, r.json === undefined ? 'bad_response' : 'error', 'HTTP ' + r.res.status, null, retryAfter(r.res, r.json));
    }
    function token(force) {
      if (csrf && !force) return Promise.resolve(csrf);
      if (csrfPending && !force) return csrfPending;
      csrfPending = raw('GET', '/api/auth/csrf').then(function (r) {
        if (!r.res.ok || !r.json || !r.json.data || typeof r.json.data.token !== 'string') throw toError(r);
        csrf = r.json.data.token;
        return csrf;
      }).then(function (t) { csrfPending = null; return t; }, function (e) { csrfPending = null; throw e; });
      return csrfPending;
    }
    function finish(r) {
      if (!r.res.ok) throw toError(r);
      if (!r.json || typeof r.json !== 'object' || !('data' in r.json)) throw new AiError(r.res.status, 'bad_response', 'bad response');
      return r.json.data;
    }
    function request(method, path, body) {
      if (method === 'GET') return raw('GET', path).then(finish);
      var send = function (t) { return raw(method, path, body, { 'X-CSRF-Token': t }); };
      return token(false).then(send).then(function (r) {
        if (r.res.status === 403 && r.json && r.json.error && r.json.error.code === 'csrf_failed') {
          csrf = null;
          return token(true).then(send).then(finish);
        }
        return finish(r);
      });
    }

    return {
      /**
       * Hech qachon rad etilmaydi: {state, status|null}. state:
       * enabled | disabled (provayder sozlanmagan) | unsupported (server bor, AI moduli yo'q: JSON 404) |
       * offline (server yo'q: tarmoq xatosi, HTML/bo'sh javob — statik sayt) | error (5xx).
       */
      status: function () {
        return raw('GET', '/api/ai/status').then(function (r) {
          if (r.json === undefined || r.json === null) return { state: 'offline', status: null };
          if (r.res.status === 404) return { state: 'unsupported', status: null };
          if (!r.res.ok) return { state: 'error', status: null };
          var s = cleanStatus(r.json.data);
          if (!s) return { state: 'offline', status: null };
          return { state: s.enabled ? 'enabled' : 'disabled', status: s };
        }, function () { return { state: 'offline', status: null }; });
      },
      chat: function (body) { return request('POST', '/api/ai/chat', body); },
      generate: function (body) { return request('POST', '/api/ai/practice/generate', body); },
      analyze: function (body) { return request('POST', '/api/ai/analyze', body); },
      saveResult: function (result) { return request('POST', '/api/practice/results', result); },
      listResults: function () { return request('GET', '/api/practice/results'); },
      /** Kirish/chiqishdan keyin (sessiya o'zgardi) — token yangidan olinadi. */
      resetCsrf: function () { csrf = null; }
    };
  }

  return {
    HISTORY_LIMIT: HISTORY_LIMIT, ANALYZE_LIMIT: ANALYZE_LIMIT, CHAT_LIMIT: CHAT_LIMIT, MESSAGE_LIMIT: MESSAGE_LIMIT,
    WEAK: WEAK, STRONG: STRONG, TRACKS: TRACKS, DISCLAIMER: DISCLAIMER,
    cleanResult: cleanResult, cleanHistory: cleanHistory, addResults: addResults, withLegacy: withLegacy,
    analytics: analytics, trendInfo: trendInfo,
    slug: slug, aiTestId: aiTestId, cleanAiTest: cleanAiTest, scoreAiTest: scoreAiTest, generatePayload: generatePayload,
    chatMessages: chatMessages, chatPayload: chatPayload, suggestions: suggestions,
    analyzePayload: analyzePayload, cleanAnalysis: cleanAnalysis, cleanStatus: cleanStatus, errorMessage: errorMessage,
    AiError: AiError, createClient: createClient
  };
});
