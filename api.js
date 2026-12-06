/* Qadam · api.js (BE-3)
 * Backend (PHP) uchun fetch-klient. Classic <script>: global `QadamApi`; Node'da require('./api.js').
 * DOM'ga tegmaydi, localStorage'ga tegmaydi, HTML qaytarmaydi — faqat JSON ma'lumot (innerHTML ga qo'ymang).
 *
 * Backend o'chiq bo'lsa sayt avvalgidek brauzer (localStorage) rejimida ishlaydi:
 *   if (await QadamApi.health()) { ...API rejimi... } else { ...brauzer rejimi... }
 * health() HECH QACHON rad etilmaydi (tarmoq xatosi, 404, buzuq javob -> false).
 * Boshqa metodlar muvaffaqiyatsizlikda faqat QadamApiError bilan rad etiladi
 *   { status (0 = tarmoq), code, message (ruscha), details }.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QadamApi = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function QadamApiError(status, code, message, details) {
    this.name = 'QadamApiError';
    this.status = status;
    this.code = code;
    this.message = message;
    this.details = details || null;
    if (typeof Error.captureStackTrace === 'function') Error.captureStackTrace(this, QadamApiError);
  }
  QadamApiError.prototype = Object.create(Error.prototype);
  QadamApiError.prototype.constructor = QadamApiError;

  var UNSAFE = { POST: 1, PUT: 1, PATCH: 1, DELETE: 1 };

  /**
   * createClient({ baseUrl: '' (bir xil origin), fetchImpl })
   * Odatda tayyor `QadamApi` (default client) ishlatiladi; createClient — testlar va maxsus baseUrl uchun.
   */
  function createClient(opts) {
    opts = opts || {};
    var base = (opts.baseUrl || '').replace(/\/+$/, '');
    var csrfToken = null;
    var csrfPending = null;
    function f() {
      var impl = opts.fetchImpl || (typeof fetch === 'function' ? fetch : null);
      if (!impl) throw new QadamApiError(0, 'network_error', 'Браузер не поддерживает fetch().');
      return impl;
    }
    function enc(v) { return encodeURIComponent(String(v)); }
    function qs(params) {
      var parts = [];
      Object.keys(params || {}).forEach(function (k) {
        var v = params[k];
        if (v !== undefined && v !== null && v !== '') parts.push(enc(k) + '=' + enc(v));
      });
      return parts.length ? '?' + parts.join('&') : '';
    }

    function rawFetch(method, path, body, headers) {
      var init = { method: method, credentials: 'same-origin', headers: headers || {} };
      if (body !== undefined) {
        init.headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(body);
      }
      init.headers.Accept = 'application/json';
      var p;
      try { p = Promise.resolve(f()(base + path, init)); } catch (e) { p = Promise.reject(e); }
      return p.then(
        function (res) {
          return res.text().then(function (text) {
            var json = null;
            if (text) { try { json = JSON.parse(text); } catch (e) { json = undefined; } }
            return { res: res, json: json };
          });
        },
        function (e) {
          if (e instanceof QadamApiError) throw e;
          throw new QadamApiError(0, 'network_error', 'Сервер недоступен. Проверьте подключение и повторите.');
        }
      );
    }

    function toError(r) {
      var e = r.json && r.json.error;
      if (e && typeof e === 'object') return new QadamApiError(r.res.status, String(e.code || 'error'), String(e.message || 'Ошибка запроса.'), e.details);
      return new QadamApiError(r.res.status, r.json === undefined ? 'bad_response' : 'error', 'Сервер вернул неожиданный ответ (HTTP ' + r.res.status + ').');
    }

    function getCsrf(force) {
      if (csrfToken && !force) return Promise.resolve(csrfToken);
      if (csrfPending && !force) return csrfPending;
      csrfPending = rawFetch('GET', '/api/auth/csrf').then(function (r) {
        if (!r.res.ok || !r.json || !r.json.data || typeof r.json.data.token !== 'string') throw toError(r);
        csrfToken = r.json.data.token;
        return csrfToken;
      }).then(function (t) { csrfPending = null; return t; }, function (e) { csrfPending = null; throw e; });
      return csrfPending;
    }

    /** Umumiy so'rov: {data, meta} ni qaytaradi; CSRF avtomatik, bir marta yangilab qayta urinadi. */
    function request(method, path, body, retried) {
      var unsafe = !!UNSAFE[method];
      var go = function (token) {
        var headers = {};
        if (unsafe && token) headers['X-CSRF-Token'] = token;
        return rawFetch(method, path, body, headers);
      };
      var start = unsafe ? getCsrf(false).then(go) : go(null);
      return start.then(function (r) {
        if (r.res.status === 403 && r.json && r.json.error && r.json.error.code === 'csrf_failed' && unsafe && !retried) {
          csrfToken = null;
          return getCsrf(true).then(go).then(function (r2) { return finish(r2); });
        }
        return finish(r);
      });
    }
    function finish(r) {
      if (!r.res.ok) throw toError(r);
      if (!r.json || typeof r.json !== 'object' || !('data' in r.json)) throw new QadamApiError(r.res.status, 'bad_response', 'Сервер вернул неожиданный ответ.');
      return r.json;
    }
    function data(method, path, body) { return request(method, path, body).then(function (j) { return j.data; }); }
    function authChanged(j) { csrfToken = null; return j; }   // sessiya o'zgardi -> yangi CSRF

    var client = {
      QadamApiError: QadamApiError,
      createClient: createClient,

      /** Backend ishlayaptimi? Hech qachon rad etilmaydi. */
      health: function () {
        return rawFetch('GET', '/api/health').then(
          function (r) { return !!(r.res.ok && r.json && r.json.data && r.json.data.status === 'ok'); },
          function () { return false; }
        ).then(function (v) { return v; }, function () { return false; });
      },
      csrf: function () { return getCsrf(false); },

      register: function (email, password, name) {
        return request('POST', '/api/auth/register', { email: email, password: password, name: name || null }).then(authChanged).then(function (j) { return j.data.user || j.data; });
      },
      login: function (email, password) {
        return request('POST', '/api/auth/login', { email: email, password: password }).then(authChanged).then(function (j) { return j.data.user || j.data; });
      },
      logout: function () { return request('POST', '/api/auth/logout', {}).then(authChanged).then(function () { return true; }); },
      /** Kirgan foydalanuvchi yoki null (401 -> null; boshqa xatolar rad etiladi). */
      me: function () {
        return request('GET', '/api/auth/me').then(function (j) { return j.data.user || j.data; }, function (e) {
          if (e instanceof QadamApiError && e.status === 401) return null;
          throw e;
        });
      },

      catalog: {
        meta: function () { return data('GET', '/api/catalog/meta'); },
        /** params: {category, region, q, mode, page, limit} -> {data:[...], meta:{total,page,limit}} */
        institutions: function (params) { return request('GET', '/api/catalog/institutions' + qs(params)); },
        institution: function (id) { return data('GET', '/api/catalog/institutions/' + enc(id)); },
        program: function (programId, cycle) { return data('GET', '/api/catalog/programs/' + enc(programId) + qs({ cycle: cycle })); },
        regions: function (category) { return data('GET', '/api/catalog/regions' + qs({ category: category })); }
      },

      /** body: {programId, cycle?, profile?} -> {results, summary} (anonim ham mumkin) */
      evaluate: function (body) { return data('POST', '/api/evaluate', body); },

      profile: {
        get: function () { return data('GET', '/api/profile'); },
        put: function (profile) { return data('PUT', '/api/profile', profile); }
      },

      plans: {
        list: function () { return data('GET', '/api/plans'); },
        /** key = institutionId|programId|cycle (planKey) */
        put: function (key, body) { return data('PUT', '/api/plans/' + enc(key), body); },
        mark: function (key, taskId, checked, at) { return data('POST', '/api/plans/' + enc(key) + '/marks', { taskId: taskId, checked: !!checked, at: at }); },
        personalDeadline: function (key, taskId, date) { return data('PUT', '/api/plans/' + enc(key) + '/personal-deadline', { taskId: taskId, date: date || null }); },
        submitted: function (key, checked) { return data('POST', '/api/plans/' + enc(key) + '/submitted', { checked: !!checked }); },
        remove: function (key) { return data('DELETE', '/api/plans/' + enc(key)); }
      },

      /** localStorage `qadam.demo.v1` holatini serverga ko'chirish (idempotent). -> {imported:{profile,plans}, skipped:[]} */
      importLocalState: function (state) { return data('POST', '/api/import/local-state', state); },

      /** Yordamchi: planKey(program) — logic.js dagi bilan bir xil. */
      planKey: function (program) { return [program.institutionId, program.id, program.admissionCycle].map(function (x) { return x == null ? '' : x; }).join('|'); }
    };
    return client;
  }

  return createClient({});
});
