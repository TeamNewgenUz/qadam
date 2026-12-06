/* Qadam · backend-sync.js (AI-3)
 * Ixtiyoriy backend rejimi uchun mantiq (DOM'ga ham, localStorage'ga ham tegmaydi): global `QadamBackend`; Node'da require().
 * Qoida: statik demo (localStorage, qadam.demo.v1) har doim ishlaydi. Backend yo'q / health ok emas -> mode 'local',
 * hech narsa o'zgarmaydi. Backend bor -> localStorage "optimistik kesh", server — doimiy saqlash.
 * Hamma operatsiyalar HECH QACHON reject qilinmaydi: {ok:true, data} yoki {ok:false, info:{kind,status,message,fields}}.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QadamBackend = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MSG_NETWORK = 'Сервер недоступен. Изменения сохранены в этом браузере.';
  var MSG_AUTH = 'Нужно войти в аккаунт. Изменения пока сохранены в этом браузере.';

  /** Server deadline.state -> UI data-deadline-kind (backend/docs/plans.md). */
  function deadlineKind(deadline) {
    if (!deadline) return 'unknown';
    if (deadline.state === 'open') return 'confirmed';
    if (deadline.state === 'closed') return 'closed';
    if (deadline.state === 'personal') return 'personal';
    return deadline.archive ? 'archived' : 'unknown';
  }

  /** QadamApiError (yoki boshqa) -> foydalanuvchiga qisqa ruscha xabar. kind: auth | validation | network | other */
  function errorInfo(err) {
    var status = err && typeof err.status === 'number' ? err.status : 0;
    var code = err && err.code ? String(err.code) : '';
    var message = err && typeof err.message === 'string' && err.message ? err.message : '';
    if (status === 401) return { kind: 'auth', status: 401, code: code, message: MSG_AUTH, serverMessage: message, fields: null };
    if (status === 422) {
      var fields = err.details && typeof err.details === 'object' ? (err.details.fields || err.details) : null;
      return { kind: 'validation', status: 422, code: code, message: message || 'Проверьте введённые данные.', fields: fields };
    }
    if (status === 0 || code === 'network_error' || code === 'bad_response') {
      return { kind: 'network', status: status, code: code, message: MSG_NETWORK, fields: null };
    }
    return { kind: 'other', status: status, code: code, message: message || 'Не удалось выполнить запрос.', fields: null };
  }

  /** Server rejasi -> localStorage'dagi saqlash shakli (app.js persistPlan bilan bir xil). */
  function planToStored(plan) {
    var us = plan && plan.userSubmitted;
    return {
      programId: plan.programId, cycle: plan.cycle,
      manual: plan.manual && typeof plan.manual === 'object' && !Array.isArray(plan.manual) ? plan.manual : {},
      personalDeadlines: plan.personalDeadlines && typeof plan.personalDeadlines === 'object' && !Array.isArray(plan.personalDeadlines) ? plan.personalDeadlines : {},
      userSubmitted: us ? { checked: true, at: us.at || null, by: 'user' } : null,
      createdAt: plan.createdAt || null, updatedAt: plan.updatedAt || null
    };
  }

  /** Yangi shakldagi yozuvmi (eski shakl {reqId: bool} dan farqli). */
  function isModernEntry(raw) {
    return !!(raw && typeof raw === 'object' && (raw.manual || raw.personalDeadlines || raw.userSubmitted || raw.createdAt || raw.programId));
  }

  /** state.plans -> {legacy: {<institutionId>: {reqId: bool}}, modernKeys: [key...]} */
  function splitPlans(plans) {
    var legacy = {}, modernKeys = [];
    Object.keys(plans || {}).forEach(function (key) {
      var raw = plans[key];
      if (isModernEntry(raw)) modernKeys.push(key);
      else if (raw && typeof raw === 'object' && key.indexOf('|') === -1) legacy[key] = raw;
    });
    return { legacy: legacy, modernKeys: modernKeys };
  }

  function hasProfile(profile) {
    return !!profile && Object.keys(profile).some(function (k) { return profile[k] !== '' && profile[k] !== null && profile[k] !== undefined; });
  }

  function createBackend(api) {
    var online = false, user = null;
    var chain = Promise.resolve();

    function wrap(fn) {
      var p;
      try { p = Promise.resolve(fn()); } catch (e) { p = Promise.reject(e); }
      return p.then(
        function (data) { return { ok: true, data: data }; },
        function (e) {
          var info = errorInfo(e);
          if (info.kind === 'auth') user = null;
          if (info.kind === 'network') online = false;   // tarmoq yo'q -> shu sessiyada brauzer rejimi (qayta ulanish: init())
          return { ok: false, info: info };
        }
      );
    }
    /** Yozishlar ketma-ket (tartib buzilmasin). */
    function queued(fn) {
      var run = chain.then(function () { return wrap(fn); });
      chain = run.then(function () {}, function () {});
      return run;
    }
    function idOf(u) { return u && u.id !== undefined && u.id !== null ? String(u.id) : ''; }

    var self = {
      isOnline: function () { return online; },
      user: function () { return user; },
      userId: function () { return idOf(user); },
      canWrite: function () { return online && !!user; },
      dropUser: function () { user = null; },

      /** health() -> me(). Hech qachon reject qilmaydi; online=false bo'lsa ilova eskicha ishlaydi. */
      init: function () {
        return Promise.resolve().then(function () { return api.health(); }).then(function (ok) { return !!ok; }, function () { return false; }).then(function (ok) {
          online = ok;
          if (!ok) return { online: false, user: null };
          return wrap(function () { return api.me(); }).then(function (r) {
            user = r.ok && r.data ? r.data : null;
            return { online: true, user: user };
          });
        });
      },

      signIn: function (email, password) { return wrap(function () { return api.login(email, password); }).then(function (r) { if (r.ok) user = r.data; return r; }); },
      signUp: function (email, password, name) { return wrap(function () { return api.register(email, password, name); }).then(function (r) { if (r.ok) user = r.data; return r; }); },
      signOut: function () { return wrap(function () { return api.logout(); }).then(function (r) { if (r.ok) user = null; return r; }); },

      /** Tekshiruv hisobi (anonim ham mumkin). Yozish navbatiga kirmaydi. */
      evaluate: function (body) { return wrap(function () { return api.evaluate(body); }); },

      // ---- yozish (navbat bilan) ----
      saveProfile: function (profile) { return queued(function () { return api.profile.put(profile); }); },
      putPlan: function (key, program) { return queued(function () { return api.plans.put(key, { programId: program.id, cycle: program.admissionCycle }); }); },
      mark: function (key, taskId, checked, at) { return queued(function () { return api.plans.mark(key, taskId, checked, at); }); },
      personalDeadline: function (key, taskId, date) { return queued(function () { return api.plans.personalDeadline(key, taskId, date); }); },
      submitted: function (key, checked) { return queued(function () { return api.plans.submitted(key, checked); }); },
      removePlan: function (key) { return queued(function () { return api.plans.remove(key); }); },

      /** Server holati: {profile, plans[]} (GET /api/profile + GET /api/plans). */
      pull: function () {
        return wrap(function () {
          return Promise.all([api.profile.get(), api.plans.list()]).then(function (r) { return { profile: r[0], plans: r[1] }; });
        });
      },

      /**
       * Mahalliy holatni serverga yuborish (bir marta / "dirty" bo'lganda). Idempotent.
       * local: {profile, selected, plans}; modern: [{key, programId, cycle, entry}] (app.js hisoblaydi: yangi shakldagi rejalar);
       * opts.forceProfile: serverdagi profilni mahalliy bilan almashtirish (dirty tiklash).
       * -> {ok:true, data:{imported, skipped:[...], replayed:n}} yoki {ok:false, info}
       */
      push: function (local, modern, opts) {
        opts = opts || {};
        return queued(function () {
          var parts = splitPlans(local.plans);
          var payload = { profile: local.profile || {}, selected: local.selected || '', plans: parts.legacy };
          var out = { imported: null, skipped: [], replayed: 0 };
          var step = Promise.resolve();
          step = step.then(function () { return api.importLocalState(payload); }).then(function (res) {
            out.imported = res && res.imported ? res.imported : null;
            if (res && Array.isArray(res.skipped)) out.skipped = out.skipped.concat(res.skipped);
          });
          if (opts.forceProfile && hasProfile(local.profile)) step = step.then(function () { return api.profile.put(local.profile); });
          (modern || []).forEach(function (m) {
            var e = m.entry || {};
            function ignore422(p) {
              return p.catch(function (err) {
                if (err && err.status === 422) { out.skipped.push({ planKey: m.key, reason: 'invalid_entry' }); return null; }
                throw err;
              });
            }
            step = step.then(function () { return api.plans.put(m.key, { programId: m.programId, cycle: m.cycle }); }).then(function () {
              var seq = Promise.resolve();
              Object.keys(e.manual || {}).forEach(function (taskId) {
                var mk = e.manual[taskId];
                if (mk && mk.checked) seq = seq.then(function () { return ignore422(api.plans.mark(m.key, taskId, true, mk.at || undefined)); });
              });
              Object.keys(e.personalDeadlines || {}).forEach(function (taskId) {
                var d = e.personalDeadlines[taskId];
                if (typeof d === 'string' && d) seq = seq.then(function () { return ignore422(api.plans.personalDeadline(m.key, taskId, d)); });
              });
              if (e.userSubmitted) seq = seq.then(function () { return ignore422(api.plans.submitted(m.key, true)); });
              return seq;
            }).then(function () { out.replayed++; }, function (err) {
              if (err && err.status === 422) { out.skipped.push({ planKey: m.key, reason: 'invalid_entry' }); return null; }
              throw err;
            });
          });
          return step.then(function () { return out; });
        });
      }
    };
    return self;
  }

  return {
    createBackend: createBackend,
    deadlineKind: deadlineKind,
    errorInfo: errorInfo,
    planToStored: planToStored,
    isModernEntry: isModernEntry,
    splitPlans: splitPlans,
    hasProfile: hasProfile,
    MSG_NETWORK: MSG_NETWORK,
    MSG_AUTH: MSG_AUTH
  };
});
