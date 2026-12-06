/* Qadam · logic.js (AI-2)
 * Sof funksiyalar: profil bilan solishtirish (evaluate), muddat holati, ariza holati, reja.
 * Brauzerda: window.QadamLogic. Node'da: require('./logic.js').
 * localStorage'ga TEGMAYDI — saqlashni app.js (AI-3) qiladi; bu yerda faqat oddiy obyektlar kiradi/chiqadi.
 *
 * Holatlar:  done (bajarilgan) · needed (bajarish kerak) · unknown (aniqlashtirish kerak)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QadamLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STATUS = { DONE: 'done', NEEDED: 'needed', UNKNOWN: 'unknown' };
  var EDUCATION = ['grade4', 'grade9', 'grade11', 'graduate'];
  var YESNO = ['yes', 'no'];
  var FIELD_LABEL = { education: 'ta’lim darajasi', schoolRecord: 'maktab shahodatnomasi', photo: 'foto', certificate: 'sertifikat' };
  var CONFIRMED = ['official', 'media'];   // 'unverified' = tasdiqlanmagan

  // ---------- yordamchilar ----------
  function blank(v) { return v === undefined || v === null || v === ''; }
  function todayISO(now) {
    var d = now instanceof Date ? now : (now ? new Date(now) : new Date());
    return d.toISOString().slice(0, 10);
  }
  function validValue(field, v) {
    if (field === 'education') return EDUCATION.indexOf(v) !== -1;
    return YESNO.indexOf(v) !== -1;
  }
  function srcOf(req) {
    var s = req && req.source;
    return s ? { label: s.label || null, url: s.url || null, year: s.year || null, confidence: s.confidence || req.confidence || null } : null;
  }
  function where(req) {
    var s = req.source && req.source.label;
    return s ? ' Manba: ' + s + '.' : '';
  }

  /** Profil to'liq bo'shmi (hech bir maydon to'ldirilmagan)? null/undefined ham bo'sh. */
  function isEmptyProfile(profile) {
    if (!profile || typeof profile !== 'object') return true;
    return ['education', 'schoolRecord', 'photo', 'certificate'].every(function (k) { return blank(profile[k]); });
  }

  // ---------- evaluate ----------
  function result(req, status, code, reason) {
    return {
      requirementId: req.id, label: req.label, field: req.field || null, kind: req.kind || 'profile',
      optional: !!req.optional, status: status, reasonCode: code, reason: reason,
      source: srcOf(req), confidence: req.confidence || null
    };
  }

  function evaluateOne(program, req, profile) {
    var cycle = program.admissionCycle;
    var cycles = (req.appliesTo && req.appliesTo.cycles) || ['*'];
    if (cycles.indexOf('*') === -1 && cycles.indexOf(cycle) === -1) {
      return result(req, STATUS.UNKNOWN, 'not-applicable', 'Bu talab ' + cycle + ' tsikli uchun tasdiqlanmagan — qoidani rasmiy manbadan tekshiring.' + where(req));
    }
    if (CONFIRMED.indexOf(req.confidence) === -1) {
      return result(req, STATUS.UNKNOWN, 'unverified-rule', 'Shart tasdiqlanmagan (unverified): rasmiy manbada tekshiring.' + where(req));
    }
    if (req.kind === 'action' || !req.field) {
      return result(req, STATUS.UNKNOWN, 'no-profile-field', 'Profilda bu harakat uchun maydon yo‘q: bajarilganini o‘zingiz belgilang.' + where(req));
    }
    var label = FIELD_LABEL[req.field] || req.field;
    var v = profile ? profile[req.field] : undefined;
    if (blank(v)) {
      return result(req, STATUS.UNKNOWN, 'profile-missing', 'Profilda “' + label + '” ko‘rsatilmagan — profilni to‘ldiring.');
    }
    if (!validValue(req.field, v)) {
      return result(req, STATUS.UNKNOWN, 'profile-invalid', 'Profildagi “' + label + '” qiymati tanilmadi (' + String(v) + ') — qayta tanlang.');
    }
    if (req.accepted.indexOf(v) !== -1) {
      return result(req, STATUS.DONE, 'match', 'Profil mos: ' + label + ' = ' + v + '.');
    }
    if (req.unclear && req.unclear.indexOf(v) !== -1) {
      return result(req, STATUS.UNKNOWN, 'value-unclear', 'Qiymat (' + v + ') shartga mos kelish-kelmasligi aniq emas: rasmiy manbada tekshiring.' + where(req));
    }
    if (req.optional) {
      return result(req, STATUS.UNKNOWN, 'optional-not-held', 'Ixtiyoriy shart: sertifikat bo‘lmasa ham topshirish mumkin; vazifa sifatida talab qilinmaydi.' + where(req));
    }
    var cond = req.conditional ? ' (shart faqat ma’lum ro‘yxatdan o‘tish usulida qo‘llanadi)' : '';
    return result(req, STATUS.NEEDED, 'mismatch', 'Kerak: “' + label + '” — mos qiymat: ' + req.accepted.join(' / ') + cond + '; profilda: ' + v + '.' + where(req));
  }

  /**
   * evaluate(program, profile) -> [{requirementId,label,field,status,reasonCode,reason,source,...}]
   * 'info' turidagi talablar baholanmaydi (ro'yxatga kirmaydi): ular program.requirements da qoladi.
   */
  function evaluate(program, profile) {
    if (!program || !Array.isArray(program.requirements)) return [];
    return program.requirements
      .filter(function (r) { return r && r.kind !== 'info'; })
      .map(function (r) { return evaluateOne(program, r, profile); });
  }

  function summarize(results, profile) {
    var s = { done: 0, needed: 0, unknown: 0, total: 0, emptyProfile: arguments.length > 1 ? isEmptyProfile(profile) : null };
    (results || []).forEach(function (r) { s[r.status]++; s.total++; });
    return s;
  }

  // ---------- muddat va ariza holati ----------
  /**
   * Talab/dastur muddati -> { state, date, from, cycle, label, archived, personal }.
   *  state: 'open' (tasdiqlangan kelajak sana) · 'closed' (tasdiqlangan, o'tgan) · 'unknown' ("Дата уточняется").
   * Arxiv sana (boshqa sikl) hech qachon 'open' bo'lmaydi: date = null, archive = {date,cycle}.
   * Shaxsiy muddat (personalDate) bor bo'lsa — alohida: state 'personal'.
   */
  function deadlineFor(program, req, now, personalDate) {
    var today = todayISO(now);
    var out = { state: 'unknown', date: null, from: null, cycle: program.admissionCycle, label: 'Sana aniqlanmoqda', archived: false, archive: null, personal: false };
    var d = req ? req.deadline : null;
    if (req && req.archivedDeadlines && req.archivedDeadlines.length) {
      var a = req.archivedDeadlines[0];
      out.archive = { date: a.date, cycle: a.cycle, label: a.label || null };
    }
    if (d && d.date && /^\d{4}-\d{2}-\d{2}$/.test(d.date) && d.cycle === program.admissionCycle && ['official', 'media'].indexOf(d.confidence) !== -1) {
      out.date = d.date; out.from = d.from || null; out.cycle = d.cycle; out.label = d.label || null;
      out.state = d.date < today ? 'closed' : 'open';
      out.archived = out.state === 'closed';
      return out;
    }
    if (personalDate && /^\d{4}-\d{2}-\d{2}$/.test(personalDate)) {
      out.state = 'personal'; out.date = personalDate; out.personal = true; out.label = 'Shaxsiy';
    }
    return out;
  }

  /** Dastur darajasidagi ariza holati: { state, canApply, url, label }. */
  function applicationState(program, now) {
    var today = todayISO(now);
    var url = null;
    if (program && typeof program.applicationUrl === 'string' && /^https:\/\//i.test(program.applicationUrl)) url = program.applicationUrl;
    var w = program && program.applicationWindow;
    var state = 'unknown';
    if (w && w.cycle === program.admissionCycle && w.close && ['official', 'media'].indexOf(w.confidence) !== -1) {
      state = w.close < today ? 'closed' : (w.open && w.open > today ? 'not-open' : 'open');
    }
    return {
      state: state,
      canApply: state !== 'closed' && !!url,
      url: state === 'closed' ? null : url,
      label: state === 'closed' ? 'Qabul yopilgan (' + program.admissionCycle + ', ' + w.close + ')'
        : state === 'unknown' ? 'Sana aniqlanmoqda' : (url ? 'Arizani topshirish' : 'Ariza manzili aniqlanmoqda'),
      portal: (program && program.applicationPortal) || null
    };
  }

  // ---------- reja ----------
  function planKey(program) {
    return [program.institutionId, program.id, program.admissionCycle].join('|');
  }

  /**
   * buildPlan(program, profile, existing, opts) -> plan (oddiy JSON, saqlashga tayyor)
   * existing — avvalgi plan yoki null: { manual:{taskId:{checked,at}}, personalDeadlines:{taskId:'YYYY-MM-DD'}, goal, userSubmitted }
   *  - vazifa ID = talab ID (barqaror); qayta yaratish dublikat bermaydi
   *  - qo'lda belgilar ID bo'yicha saqlanadi (vazifa vaqtincha yo'qolsa ham — yo'qotilmaydi)
   *  - avto holat (done/needed/unknown) profil bo'yicha qayta hisoblanadi; qo'lda belgi alohida maydon
   *  - ixtiyoriy (optional) va info talablar vazifa bo'lmaydi
   *  - userSubmitted — foydalanuvchi belgisi, rasmiy ariza holati emas (officialApplication alohida)
   */
  function buildPlan(program, profile, existing, opts) {
    opts = opts || {};
    var prev = existing && typeof existing === 'object' ? existing : {};
    var manual = shallowCopy(prev.manual), personal = shallowCopy(prev.personalDeadlines);
    var evals = {};
    evaluate(program, profile).forEach(function (e) { evals[e.requirementId] = e; });

    var seen = {}, tasks = [];
    (program.requirements || []).forEach(function (req) {
      if (!req || req.kind === 'info' || req.optional || seen[req.id]) return;
      seen[req.id] = true;
      var ev = evals[req.id];
      var m = manual[req.id] && manual[req.id].checked ? manual[req.id] : null;
      var dl = deadlineFor(program, req, opts.now, personal[req.id]);
      tasks.push({
        id: req.id, label: req.label, field: req.field || null,
        status: ev.status, reasonCode: ev.reasonCode, reason: ev.reason, source: ev.source,
        manual: m ? { checked: true, at: m.at || null } : null,
        done: ev.status === STATUS.DONE || !!m,
        doneBy: ev.status === STATUS.DONE ? 'profile' : (m ? 'user' : null),
        deadline: dl
      });
    });

    var plan = {
      key: planKey(program), institutionId: program.institutionId, programId: program.id, cycle: program.admissionCycle,
      goal: prev.goal === undefined ? null : prev.goal,
      tasks: tasks, manual: manual, personalDeadlines: personal,
      userSubmitted: prev.userSubmitted ? { checked: true, at: prev.userSubmitted.at || null, by: 'user' } : null,
      officialApplication: { state: 'not-integrated', note: 'Rasmiy portal bilan integratsiya yo‘q; foydalanuvchi belgisi rasmiy natija emas.' },
      application: applicationState(program, opts.now),
      createdAt: prev.createdAt || null, updatedAt: opts.at || prev.updatedAt || null
    };
    plan.progress = progress(plan);
    plan.nextDeadline = nextDeadline(plan, opts.now);
    return plan;
  }
  function shallowCopy(o) {
    var r = {};
    if (o && typeof o === 'object') Object.keys(o).forEach(function (k) { r[k] = o[k]; });
    return r;
  }

  /** Progress: bajarilgan / jami. Vazifalar yo'q -> tushunarli xabar. */
  function progress(plan) {
    var total = (plan.tasks || []).length;
    var done = (plan.tasks || []).filter(function (t) { return t.done; }).length;
    return {
      done: done, total: total, percent: total ? Math.round(done * 100 / total) : 0,
      message: total ? done + ' / ' + total + ' bajarildi' : 'Bu reja uchun vazifalar yo‘q'
    };
  }

  /** Eng yaqin TASDIQLANGAN (open) muddat; shaxsiy yoki arxiv sana hisobga olinmaydi. null bo'lishi mumkin. */
  function nextDeadline(plan, now) {
    var best = null;
    (plan.tasks || []).forEach(function (t) {
      if (t.done || !t.deadline || t.deadline.state !== 'open') return;
      if (!best || t.deadline.date < best.date) best = { taskId: t.id, date: t.deadline.date, cycle: t.deadline.cycle, label: t.deadline.label };
    });
    return best;
  }

  /** Qo'lda belgi: yangi plan qaytaradi (immutable). checked=false -> belgi olib tashlanadi. */
  function setManualMark(plan, taskId, checked, at) {
    var p = JSON.parse(JSON.stringify(plan));
    if (checked) p.manual[taskId] = { checked: true, at: at || null };
    else delete p.manual[taskId];
    return refresh(p);
  }
  function setPersonalDeadline(plan, taskId, isoDate) {
    var p = JSON.parse(JSON.stringify(plan));
    if (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) p.personalDeadlines[taskId] = isoDate;
    else delete p.personalDeadlines[taskId];
    return refresh(p);
  }
  function setUserSubmitted(plan, checked, at) {
    var p = JSON.parse(JSON.stringify(plan));
    p.userSubmitted = checked ? { checked: true, at: at || null, by: 'user' } : null;
    return p;
  }
  // manual/personal o'zgarganda vazifa maydonlarini qayta hisoblash uchun plan'ni dastur+profilsiz yangilaydi
  function refresh(p) {
    p.tasks.forEach(function (t) {
      var m = p.manual[t.id] && p.manual[t.id].checked ? p.manual[t.id] : null;
      t.manual = m ? { checked: true, at: m.at || null } : null;
      t.done = t.status === STATUS.DONE || !!m;
      t.doneBy = t.status === STATUS.DONE ? 'profile' : (m ? 'user' : null);
      if (t.deadline && t.deadline.state !== 'open' && t.deadline.state !== 'closed') {
        var pd = p.personalDeadlines[t.id];
        t.deadline = pd ? { state: 'personal', date: pd, from: null, cycle: t.deadline.cycle, label: 'Shaxsiy', archived: false, archive: t.deadline.archive || null, personal: true }
          : { state: 'unknown', date: null, from: null, cycle: t.deadline.cycle, label: 'Sana aniqlanmoqda', archived: false, archive: t.deadline.archive || null, personal: false };
      }
    });
    p.progress = progress(p);
    p.nextDeadline = nextDeadline(p);
    return p;
  }

  return {
    STATUS: STATUS, isEmptyProfile: isEmptyProfile, evaluate: evaluate, summarize: summarize,
    deadlineFor: deadlineFor, applicationState: applicationState,
    planKey: planKey, buildPlan: buildPlan, progress: progress, nextDeadline: nextDeadline,
    setManualMark: setManualMark, setPersonalDeadline: setPersonalDeadline, setUserSubmitted: setUserSubmitted
  };
});
