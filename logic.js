/* Qadam · logic.js (AI-2)
 * Sof funksiyalar: profil bilan solishtirish (evaluate), muddat/ariza holati, reja.
 * Brauzerda: eski global nomlar (STORAGE_KEY, loadState, evaluate, buildPlan, planSteps, formatDeadline —
 * docs/05_CONTRACT_FREEZE.md) + window.QadamLogic (yangi API). Node'da: require('./logic.js').
 * localStorage'ga faqat loadState(storage) orqali TEGADI (o'qish); saqlashni app.js (AI-3) qiladi.
 * Matnlar RUS tilida (interfeys shunday).
 *
 * Holatlar:  done (выполнено) · needed (нужно выполнить) · unknown (нужно уточнить)
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QadamLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STORAGE_KEY = 'qadam.demo.v1';
  var STATUS = { DONE: 'done', NEEDED: 'needed', UNKNOWN: 'unknown' };
  var GRADES = ['grade4', 'grade9', 'grade11', 'graduate'];
  var YESNO = ['yes', 'no'];
  var PROFILE_KEYS = ['grade', 'schoolRecord', 'photo', 'certificate'];
  var FIELD_LABEL = { grade: 'уровень образования', schoolRecord: 'документ об образовании', photo: 'фото', certificate: 'сертификат' };
  var VALUE_LABEL = { grade4: 'окончен 4-й класс', grade9: 'окончен 9-й класс', grade11: 'окончен 11-й класс', graduate: 'окончен лицей или колледж', yes: 'готово', no: 'пока нет' };
  var CONFIRMED = ['official', 'media'];   // 'unverified' = не подтверждено
  var TBD = 'Дата уточняется';

  // ---------- yordamchilar ----------
  function blank(v) { return v === undefined || v === null || v === ''; }
  function isISO(d) { return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d); }
  function todayISO(now) {
    var d = now instanceof Date ? now : (now ? new Date(now) : new Date());
    return d.toISOString().slice(0, 10);
  }
  function validValue(field, v) { return field === 'grade' ? GRADES.indexOf(v) !== -1 : YESNO.indexOf(v) !== -1; }
  function valueText(v) { return VALUE_LABEL[v] || String(v); }
  function srcOf(req) {
    var s = req && req.source;
    return s ? { label: s.label || null, url: s.url || null, year: s.year || null, confidence: s.confidence || req.confidence || null } : null;
  }
  function where(req) {
    var s = req.source && req.source.label;
    return s ? ' Источник: ' + s + '.' : '';
  }
  /** Profil maydoni: yangi kalit `grade`; eski nom `education` ham o'qiladi. */
  function profileValue(profile, field) {
    if (!profile || typeof profile !== 'object') return undefined;
    var v = profile[field];
    if (blank(v) && field === 'grade') v = profile.education;
    return v;
  }
  /** Profil to'liq bo'shmi (hech bir maydon to'ldirilmagan)? null/undefined ham bo'sh. */
  function isEmptyProfile(profile) {
    return PROFILE_KEYS.every(function (k) { return blank(profileValue(profile, k)); });
  }

  // ---------- evaluate ----------
  function result(req, status, code, reason) {
    var out = {};
    for (var k in req) out[k] = req[k];                      // id, field, accepted, label, ... (kontrakt: asl maydonlar saqlanadi)
    out.status = status; out.reasonCode = code; out.reason = reason; out.source = srcOf(req);
    return out;
  }
  function cycleOf(subject) {
    if (!subject) return null;
    if (subject.admissionCycle) return subject.admissionCycle;
    var p = subject.programs && subject.programs[0];
    return p ? p.admissionCycle : null;
  }

  function evaluateOne(cycle, req, profile) {
    var sc = (req.scope && req.scope.cycles) || ['*'];
    if (cycle && sc.indexOf('*') === -1 && sc.indexOf(cycle) === -1) {
      return result(req, STATUS.UNKNOWN, 'not-applicable', 'Это условие не подтверждено для цикла ' + cycle + ': проверьте правило в официальном источнике.' + where(req));
    }
    // eski kartochkalarda confidence yo'q -> tasdiqlangan deb olinadi; aniq 'unverified' -> baholanmaydi
    if (req.confidence !== undefined && CONFIRMED.indexOf(req.confidence) === -1) {
      return result(req, STATUS.UNKNOWN, 'unverified-rule', 'Условие не подтверждено (unverified): проверьте его в официальном источнике.' + where(req));
    }
    if (req.kind === 'action' || !req.field) {
      return result(req, STATUS.UNKNOWN, 'no-profile-field', 'В профиле нет поля для этого действия — отметьте выполнение вручную.' + where(req));
    }
    var label = FIELD_LABEL[req.field] || req.field;
    var v = profileValue(profile, req.field);
    if (blank(v)) return result(req, STATUS.UNKNOWN, 'profile-missing', 'В профиле не указано «' + label + '» — заполните профиль.');
    if (!validValue(req.field, v)) return result(req, STATUS.UNKNOWN, 'profile-invalid', 'Значение «' + label + '» в профиле не распознано (' + String(v) + ') — выберите заново.');
    if (req.accepted.indexOf(v) !== -1) return result(req, STATUS.DONE, 'match', 'Профиль подходит: ' + label + ' — ' + valueText(v) + '.');
    if (req.unclear && req.unclear.indexOf(v) !== -1) {
      return result(req, STATUS.UNKNOWN, 'value-unclear', 'Неясно, подходит ли значение «' + valueText(v) + '» для этого условия: уточните в официальном источнике.' + where(req));
    }
    if (req.optional) {
      return result(req, STATUS.UNKNOWN, 'optional-not-held', 'Необязательное условие: можно подавать и без него, задачей оно не считается.' + where(req));
    }
    var cond = req.conditional ? ' (условие действует только при определённом способе регистрации)' : '';
    return result(req, STATUS.NEEDED, 'mismatch', 'Нужно выполнить: «' + label + '» — подходит: ' + req.accepted.map(valueText).join(' / ') + cond + '; в профиле: ' + valueText(v) + '.' + where(req));
  }

  /**
   * evaluate(programOrInstitution, profile) -> [{...требование, status, reason, source, reasonCode}]
   * Argument: dastur (program) YOKI eski kartochka (institution) — ikkalasida `requirements` bor.
   * 'info' talablar baholanmaydi (ro'yxatga kirmaydi). Bo'sh/null profil — xato emas, hammasi unknown.
   */
  function evaluate(subject, profile) {
    if (!subject || !Array.isArray(subject.requirements)) return [];
    var cycle = cycleOf(subject);
    return subject.requirements
      .filter(function (r) { return r && r.kind !== 'info'; })
      .map(function (r) { return evaluateOne(cycle, r, profile); });
  }

  function summarize(results, profile) {
    var s = { done: 0, needed: 0, unknown: 0, total: 0, emptyProfile: arguments.length > 1 ? isEmptyProfile(profile) : null };
    (results || []).forEach(function (r) { s[r.status]++; s.total++; });
    return s;
  }

  // ---------- muddat va ariza holati ----------
  /**
   * Talab muddati -> { state, date, from, cycle, label, archived, archive, personal }.
   *  state: 'open' (tasdiqlangan kelajak sana) · 'closed' (tasdiqlangan, o'tgan) · 'unknown' («Дата уточняется») · 'personal' («Личный»).
   * Arxiv sana (boshqa sikl) hech qachon 'open' bo'lmaydi: date = null, `archive` da alohida ko'rsatiladi.
   */
  function deadlineFor(program, req, now, personalDate) {
    var today = todayISO(now);
    var out = { state: 'unknown', date: null, from: null, cycle: program.admissionCycle, label: TBD, archived: false, archive: null, personal: false };
    var d = req ? req.deadline : null;
    if (req && req.archivedDeadlines && req.archivedDeadlines.length) {
      var a = req.archivedDeadlines[0];
      out.archive = { date: a.date, cycle: a.cycle, label: a.label || null };
    }
    if (d && isISO(d.date) && d.cycle === program.admissionCycle && CONFIRMED.indexOf(d.confidence) !== -1) {
      out.date = d.date; out.from = d.from || null; out.cycle = d.cycle; out.label = d.label || null;
      out.state = d.date < today ? 'closed' : 'open';
      out.archived = out.state === 'closed';
      return out;
    }
    if (isISO(personalDate)) { out.state = 'personal'; out.date = personalDate; out.personal = true; out.label = 'Личный'; }
    return out;
  }

  /** Dastur darajasidagi ariza holati: { state: closed|open|not-open|unknown, canApply, url, label, portal }. */
  function applicationState(program, now) {
    var today = todayISO(now);
    var url = program && typeof program.applicationUrl === 'string' && /^https:\/\//i.test(program.applicationUrl) ? program.applicationUrl : null;
    var w = program && program.applicationWindow;
    var state = 'unknown';
    if (w && w.cycle === program.admissionCycle && isISO(w.close) && CONFIRMED.indexOf(w.confidence) !== -1) {
      state = w.close < today ? 'closed' : (isISO(w.open) && w.open > today ? 'not-open' : 'open');
    }
    var label = state === 'closed' ? 'Приём закрыт (' + program.admissionCycle + ', до ' + w.close + ')'
      : state === 'unknown' ? TBD
      : (url ? 'Перейти к подаче' : 'Адрес подачи уточняется');
    return { state: state, canApply: state !== 'closed' && !!url, url: state === 'closed' ? null : url, label: label, portal: (program && program.applicationPortal) || null };
  }

  /** Eski formatDeadline: 'YYYY-MM-DD' -> matn; null/noto'g'ri -> «Дата уточняется». */
  function formatDeadline(date) {
    if (!isISO(date)) return TBD;
    var day = new Date(date + 'T00:00:00Z');
    if (isNaN(day.getTime())) return TBD;
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(day);
  }

  // ---------- eski reja API (frozen): plans[institutionId] = {requirementId: boolean} ----------
  function planned(subject) {
    return (subject.requirements || []).filter(function (r) { return r && r.kind !== 'info' && !r.optional; });
  }
  /** buildPlan(institution|program, existing) -> {[requirementId]: boolean}; qo'lda belgilar saqlanadi, dublikat yo'q. */
  function buildPlan(subject, existing) {
    var prev = existing && typeof existing === 'object' ? existing : {};
    var out = {};
    planned(subject).forEach(function (r) { out[r.id] = prev[r.id] === true; });
    return out;
  }
  /** planSteps(subject, profile, overrides) -> shartlar + done. Ixtiyoriy shartlar vazifa emas. */
  function planSteps(subject, profile, overrides) {
    var ov = overrides && typeof overrides === 'object' ? overrides : {};
    var ids = {};
    planned(subject).forEach(function (r) { ids[r.id] = true; });
    return evaluate(subject, profile).filter(function (r) { return ids[r.id]; }).map(function (r) {
      var o = {}; for (var k in r) o[k] = r[k];
      o.done = ov[r.id] === true || r.status === STATUS.DONE;
      return o;
    });
  }
  /** Eski saqlangan holat: buzilgan JSON -> bo'sh holat. (AI-3 dagi asl versiya bilan bir xil xatti-harakat.) */
  function loadState(storage, onInvalid) {
    var empty = { profile: {}, selected: '', plans: {} };
    var raw;
    try {
      var store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      raw = store ? store.getItem(STORAGE_KEY) : null;
    } catch (e) {
      return empty;
    }
    if (raw === null || raw === undefined) return empty;
    var saved;
    try {
      saved = JSON.parse(raw);
    } catch (e) {
      if (typeof onInvalid === 'function') onInvalid();
      return empty;
    }
    if (!saved || typeof saved.profile !== 'object' || !saved.profile || typeof saved.plans !== 'object' || !saved.plans) {
      if (typeof onInvalid === 'function') onInvalid();
      return empty;
    }
    return saved;
  }

  // ---------- yangi reja: dastur + sikl bo'yicha ----------
  function planKey(program) { return [program.institutionId, program.id, program.admissionCycle].join('|'); }
  function shallowCopy(o) {
    var r = {};
    if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { r[k] = o[k]; });
    return r;
  }

  /**
   * createPlan(program, profile, existing, opts) -> plan (oddiy JSON, saqlashga tayyor). Kalit: planKey(program).
   * existing — avvalgi plan yoki null: { manual:{taskId:{checked,at}}, personalDeadlines:{taskId:'YYYY-MM-DD'}, goal, userSubmitted }
   *  - vazifa ID = talab ID (barqaror); qayta yaratish dublikat bermaydi
   *  - qo'lda belgilar ID bo'yicha saqlanadi (vazifa vaqtincha yo'qolsa ham yo'qotilmaydi)
   *  - avto holat profil bo'yicha qayta hisoblanadi; qo'lda belgi alohida maydon (manual) va ko'rinib turadi
   *  - ixtiyoriy (optional) va info talablar vazifa bo'lmaydi
   *  - userSubmitted — foydalanuvchi belgisi; rasmiy ariza holati (officialApplication) alohida
   */
  function createPlan(program, profile, existing, opts) {
    opts = opts || {};
    var prev = existing && typeof existing === 'object' ? existing : {};
    var manual = shallowCopy(prev.manual), personal = shallowCopy(prev.personalDeadlines);
    var evals = {};
    evaluate(program, profile).forEach(function (e) { evals[e.id] = e; });

    var seen = {}, tasks = [];
    planned(program).forEach(function (req) {
      if (seen[req.id]) return;
      seen[req.id] = true;
      var ev = evals[req.id];
      var m = manual[req.id] && manual[req.id].checked ? manual[req.id] : null;
      tasks.push({
        id: req.id, label: req.label, field: req.field || null,
        status: ev.status, reasonCode: ev.reasonCode, reason: ev.reason, source: ev.source,
        manual: m ? { checked: true, at: m.at || null } : null,
        done: ev.status === STATUS.DONE || !!m,
        doneBy: ev.status === STATUS.DONE ? 'profile' : (m ? 'user' : null),
        deadline: deadlineFor(program, req, opts.now, personal[req.id])
      });
    });

    var plan = {
      key: planKey(program), institutionId: program.institutionId, programId: program.id, cycle: program.admissionCycle,
      goal: prev.goal === undefined ? null : prev.goal,
      tasks: tasks, manual: manual, personalDeadlines: personal,
      userSubmitted: prev.userSubmitted ? { checked: true, at: prev.userSubmitted.at || null, by: 'user' } : null,
      officialApplication: { state: 'not-integrated', note: 'Интеграции с официальным порталом нет; отметка пользователя не является ответом портала.' },
      application: applicationState(program, opts.now),
      createdAt: prev.createdAt || opts.at || null, updatedAt: opts.at || prev.updatedAt || null
    };
    plan.progress = progress(plan);
    plan.nextDeadline = nextDeadline(plan);
    return plan;
  }

  /** Progress: bajarilgan / jami. Vazifalar yo'q -> tushunarli xabar. */
  function progress(plan) {
    var total = (plan.tasks || []).length;
    var done = (plan.tasks || []).filter(function (t) { return t.done; }).length;
    return { done: done, total: total, percent: total ? Math.round(done * 100 / total) : 0, message: total ? done + ' из ' + total + ' выполнено' : 'В этом плане пока нет задач' };
  }

  /** Eng yaqin TASDIQLANGAN (open) muddat; shaxsiy yoki arxiv sana hisobga olinmaydi. null bo'lishi mumkin. */
  function nextDeadline(plan) {
    var best = null;
    (plan.tasks || []).forEach(function (t) {
      if (t.done || !t.deadline || t.deadline.state !== 'open') return;
      if (!best || t.deadline.date < best.date) best = { taskId: t.id, date: t.deadline.date, cycle: t.deadline.cycle, label: t.deadline.label };
    });
    return best;
  }

  function refresh(p) {
    p.tasks.forEach(function (t) {
      var m = p.manual[t.id] && p.manual[t.id].checked ? p.manual[t.id] : null;
      t.manual = m ? { checked: true, at: m.at || null } : null;
      t.done = t.status === STATUS.DONE || !!m;
      t.doneBy = t.status === STATUS.DONE ? 'profile' : (m ? 'user' : null);
      if (t.deadline && t.deadline.state !== 'open' && t.deadline.state !== 'closed') {
        var pd = p.personalDeadlines[t.id], arch = t.deadline.archive || null;
        t.deadline = isISO(pd)
          ? { state: 'personal', date: pd, from: null, cycle: t.deadline.cycle, label: 'Личный', archived: false, archive: arch, personal: true }
          : { state: 'unknown', date: null, from: null, cycle: t.deadline.cycle, label: TBD, archived: false, archive: arch, personal: false };
      }
    });
    p.progress = progress(p);
    p.nextDeadline = nextDeadline(p);
    return p;
  }
  function clonePlan(plan) { return JSON.parse(JSON.stringify(plan)); }
  /** Qo'lda belgi: yangi plan qaytaradi (immutable). checked=false -> belgi olib tashlanadi. */
  function setManualMark(plan, taskId, checked, at) {
    var p = clonePlan(plan);
    if (checked) p.manual[taskId] = { checked: true, at: at || null }; else delete p.manual[taskId];
    return refresh(p);
  }
  function setPersonalDeadline(plan, taskId, isoDate) {
    var p = clonePlan(plan);
    if (isISO(isoDate)) p.personalDeadlines[taskId] = isoDate; else delete p.personalDeadlines[taskId];
    return refresh(p);
  }
  function setUserSubmitted(plan, checked, at) {
    var p = clonePlan(plan);
    p.userSubmitted = checked ? { checked: true, at: at || null, by: 'user' } : null;
    return p;
  }

  return {
    // eski (frozen) nomlar
    STORAGE_KEY: STORAGE_KEY, loadState: loadState, evaluate: evaluate, buildPlan: buildPlan, planSteps: planSteps, formatDeadline: formatDeadline,
    // yangi
    STATUS: STATUS, isEmptyProfile: isEmptyProfile, summarize: summarize, deadlineFor: deadlineFor, applicationState: applicationState,
    planKey: planKey, createPlan: createPlan, progress: progress, nextDeadline: nextDeadline,
    setManualMark: setManualMark, setPersonalDeadline: setPersonalDeadline, setUserSubmitted: setUserSubmitted
  };
});

// Eski (frozen) global nomlar — app.js to'g'ridan-to'g'ri ishlatadi (classic <script>).
var _qadamLogic = (typeof module === 'object' && module.exports) ? module.exports : QadamLogic;
const STORAGE_KEY = _qadamLogic.STORAGE_KEY;
const loadState = _qadamLogic.loadState;
const evaluate = _qadamLogic.evaluate;
const buildPlan = _qadamLogic.buildPlan;
const planSteps = _qadamLogic.planSteps;
const formatDeadline = _qadamLogic.formatDeadline;
