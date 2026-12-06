"use strict";
// Qadam · backend-sync.js testlari (mock api.js). Ishga tushirish: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const Sync = require("../backend-sync.js");
const ApiLib = require("../api.js");

const err = (status, code, message, details) => new ApiLib.QadamApiError(status, code, message, details);

/** Chaqiruvlarni yozib boradigan mock QadamApi. overrides: {name: fn}. */
function mockApi(overrides = {}) {
  const calls = [];
  const rec = (name, impl) => (...args) => { calls.push([name, ...args]); return impl ? impl(...args) : Promise.resolve({}); };
  const api = {
    calls,
    health: rec("health", () => Promise.resolve(true)),
    me: rec("me", () => Promise.resolve(null)),
    login: rec("login", (email) => Promise.resolve({ id: 7, email })),
    register: rec("register", (email) => Promise.resolve({ id: 8, email })),
    logout: rec("logout", () => Promise.resolve(true)),
    evaluate: rec("evaluate", () => Promise.resolve({ results: [], summary: {} })),
    importLocalState: rec("importLocalState", () => Promise.resolve({ imported: { profile: true, plans: 1 }, skipped: [] })),
    profile: { get: rec("profile.get", () => Promise.resolve({ grade: "grade9" })), put: rec("profile.put", (p) => Promise.resolve(p)) },
    plans: {
      list: rec("plans.list", () => Promise.resolve([])),
      put: rec("plans.put", () => Promise.resolve({})),
      mark: rec("plans.mark", () => Promise.resolve({})),
      personalDeadline: rec("plans.personalDeadline", () => Promise.resolve({})),
      submitted: rec("plans.submitted", () => Promise.resolve({})),
      remove: rec("plans.remove", () => Promise.resolve({}))
    }
  };
  for (const [name, fn] of Object.entries(overrides)) {
    const [a, b] = name.split(".");
    if (b) api[a][b] = rec(name, fn); else api[name] = rec(name, fn);
  }
  return api;
}

test("deadlineKind: server deadline.state -> UI deadlineKind (plans.md)", () => {
  assert.equal(Sync.deadlineKind({ state: "open", date: "2027-07-10" }), "confirmed");
  assert.equal(Sync.deadlineKind({ state: "closed" }), "closed");
  assert.equal(Sync.deadlineKind({ state: "unknown", archive: null }), "unknown");
  assert.equal(Sync.deadlineKind({ state: "unknown", archive: { date: "2026-07-10", cycle: "2026/2027" } }), "archived");
  assert.equal(Sync.deadlineKind({ state: "personal", date: "2027-01-01" }), "personal");
  assert.equal(Sync.deadlineKind(null), "unknown");
});

test("errorInfo: 401 / 422 / tarmoq / boshqa", () => {
  const a = Sync.errorInfo(err(401, "unauthorized", "Неверный email или пароль."));
  assert.equal(a.kind, "auth");
  assert.equal(a.serverMessage, "Неверный email или пароль.");   // kirish oynasida server xabari ko'rsatiladi
  const v = Sync.errorInfo(err(422, "validation_failed", "Неверное значение", { fields: { grade: "invalid" } }));
  assert.equal(v.kind, "validation");
  assert.equal(v.message, "Неверное значение");
  assert.deepEqual(v.fields, { grade: "invalid" });
  const n = Sync.errorInfo(err(0, "network_error", "net"));
  assert.equal(n.kind, "network");
  assert.match(n.message, /Сервер недоступен/);
  assert.equal(Sync.errorInfo(err(500, "server_error", "Ошибка сервера")).kind, "other");
  assert.equal(Sync.errorInfo(new TypeError("boom")).kind, "network");   // status yo'q -> tarmoq deb olinadi, jim yiqilmaydi
});

test("planToStored: server rejasi -> localStorage shakli", () => {
  const stored = Sync.planToStored({
    programId: "AL-01:3940000:ingliz-tili", cycle: "2027/2028", manual: { "entrance-test": { checked: true, at: "2026-12-06T10:00:00Z" } },
    personalDeadlines: [], userSubmitted: { checked: true, at: "2026-12-07T09:00:00Z", by: "user" }, createdAt: "a", updatedAt: "b", tasks: [{ id: "x" }]
  });
  assert.deepEqual(Object.keys(stored).sort(), ["createdAt", "cycle", "manual", "personalDeadlines", "programId", "updatedAt", "userSubmitted"]);
  assert.deepEqual(stored.personalDeadlines, {});   // PHP bo'sh massivi -> {}
  assert.equal(stored.manual["entrance-test"].checked, true);
  assert.equal(stored.userSubmitted.by, "user");
  assert.equal(Sync.planToStored({ programId: "p", cycle: "c", userSubmitted: null }).userSubmitted, null);
});

test("splitPlans: eski {reqId:bool} va yangi shakl ajratiladi", () => {
  const plans = {
    "demo-1": { a: true, b: false },
    "AL-01|AL-01:1|2027/2028": { programId: "AL-01:1", cycle: "2027/2028", manual: {} },
    "demo-2": { programId: "p", cycle: "c", manual: {} }
  };
  const { legacy, modernKeys } = Sync.splitPlans(plans);
  assert.deepEqual(Object.keys(legacy), ["demo-1"]);
  assert.deepEqual(modernKeys.sort(), ["AL-01|AL-01:1|2027/2028", "demo-2"]);
});

test("init: health false/yiqilsa -> local rejim, hech qachon reject qilmaydi", async () => {
  for (const health of [() => Promise.resolve(false), () => Promise.reject(new Error("x")), () => { throw new Error("sync"); }]) {
    const b = Sync.createBackend(mockApi({ health }));
    const info = await b.init();
    assert.deepEqual(info, { online: false, user: null });
    assert.equal(b.isOnline(), false);
    assert.equal(b.canWrite(), false);
  }
});

test("init: health ok -> me; kirmagan / kirgan", async () => {
  const anon = Sync.createBackend(mockApi());
  assert.deepEqual(await anon.init(), { online: true, user: null });
  assert.equal(anon.canWrite(), false);
  const logged = Sync.createBackend(mockApi({ me: () => Promise.resolve({ id: 3, email: "a@b.uz" }) }));
  const info = await logged.init();
  assert.equal(info.online, true);
  assert.equal(logged.userId(), "3");
  assert.equal(logged.canWrite(), true);
});

test("init: me() tarmoq xatosi -> online false (rad etilmaydi)", async () => {
  const b = Sync.createBackend(mockApi({ me: () => Promise.reject(err(0, "network_error", "net")) }));
  const info = await b.init();
  assert.equal(info.user, null);
  assert.equal(b.isOnline(), false);
});

test("signIn / signUp / signOut: natija {ok}, xato info bilan", async () => {
  const api = mockApi({ login: () => Promise.reject(err(401, "unauthorized", "Неверный e-mail или пароль.")) });
  const b = Sync.createBackend(api);
  await b.init();
  const bad = await b.signIn("a@b.uz", "x");
  assert.equal(bad.ok, false);
  assert.equal(bad.info.kind, "auth");
  const reg = await b.signUp("n@b.uz", "long password 1", "Ali");
  assert.equal(reg.ok, true);
  assert.equal(b.userId(), "8");
  const out = await b.signOut();
  assert.equal(out.ok, true);
  assert.equal(b.user(), null);
});

test("yozish: tarmoq xatosi -> online false; 401 -> user tashlanadi; 422 -> validation", async () => {
  const api = mockApi({
    me: () => Promise.resolve({ id: 1, email: "a@b.uz" }),
    "plans.mark": () => Promise.reject(err(422, "validation_failed", "Неизвестная задача.")),
    "profile.put": () => Promise.reject(err(0, "network_error", "net")),
    "plans.submitted": () => Promise.reject(err(401, "unauthorized", "u"))
  });
  const b = Sync.createBackend(api);
  await b.init();
  const r422 = await b.mark("k", "t", true, "2026-12-06T00:00:00Z");
  assert.equal(r422.ok, false);
  assert.equal(r422.info.kind, "validation");
  assert.equal(b.isOnline(), true);                 // 422 rejimni o'zgartirmaydi
  const r401 = await b.submitted("k", true);
  assert.equal(r401.info.kind, "auth");
  assert.equal(b.user(), null);
  assert.equal(b.canWrite(), false);
  const rNet = await b.saveProfile({ grade: "grade9" });
  assert.equal(rNet.info.kind, "network");
  assert.equal(b.isOnline(), false);                // tarmoq yo'q -> shu sessiyada localStorage rejimi
});

test("yozishlar navbat bilan (tartib saqlanadi)", async () => {
  const order = [];
  const api = mockApi({
    "plans.put": () => new Promise((resolve) => setTimeout(() => { order.push("put"); resolve({}); }, 20)),
    "plans.mark": () => { order.push("mark"); return Promise.resolve({}); }
  });
  const b = Sync.createBackend(api);
  await b.init();
  const a = b.putPlan("K", { id: "P", admissionCycle: "2027/2028" });
  const m = b.mark("K", "t1", true, "x");
  await Promise.all([a, m]);
  assert.deepEqual(order, ["put", "mark"]);
  assert.deepEqual(api.calls.find((c) => c[0] === "plans.put").slice(1), ["K", { programId: "P", cycle: "2027/2028" }]);
});

test("push: eski xarita import ga, yangi rejalar PUT + marks + deadline + submitted bilan qayta yuboriladi", async () => {
  const api = mockApi();
  const b = Sync.createBackend(api);
  await b.init();
  const local = {
    profile: { grade: "grade9", schoolRecord: "no", photo: "", certificate: "" }, selected: "AL-01",
    plans: {
      "demo-1": { "doc-1": true },
      "AL-01|AL-01:1|2027/2028": {
        programId: "AL-01:1", cycle: "2027/2028",
        manual: { t1: { checked: true, at: "2026-12-06T10:00:00Z" }, t2: { checked: false } },
        personalDeadlines: { t3: "2027-03-01" }, userSubmitted: { checked: true, at: "2026-12-07T00:00:00Z", by: "user" }
      }
    }
  };
  const modern = [{ key: "AL-01|AL-01:1|2027/2028", programId: "AL-01:1", cycle: "2027/2028", entry: local.plans["AL-01|AL-01:1|2027/2028"] }];
  const res = await b.push(local, modern, { forceProfile: true });
  assert.equal(res.ok, true);
  assert.equal(res.data.replayed, 1);
  const names = api.calls.map((c) => c[0]).filter((n) => n !== "health" && n !== "me");
  assert.deepEqual(names, ["importLocalState", "profile.put", "plans.put", "plans.mark", "plans.personalDeadline", "plans.submitted"]);
  const imp = api.calls.find((c) => c[0] === "importLocalState")[1];
  assert.deepEqual(Object.keys(imp.plans), ["demo-1"]);          // yangi kalitlar import ga ketmaydi (server ularni o'tkazib yuboradi)
  const mark = api.calls.find((c) => c[0] === "plans.mark");
  assert.deepEqual(mark.slice(1), ["AL-01|AL-01:1|2027/2028", "t1", true, "2026-12-06T10:00:00Z"]);   // faqat checked:true
});

test("push: forceProfile=false bo'lsa profil PUT qilinmaydi; 422 yozuv o'tkazib yuboriladi; tarmoq xatosi -> {ok:false}", async () => {
  const api = mockApi({ "plans.put": () => Promise.reject(err(422, "validation_failed", "bad")) });
  const b = Sync.createBackend(api);
  await b.init();
  const res = await b.push({ profile: { grade: "grade9" }, plans: {} },
    [{ key: "K", programId: "P", cycle: "C", entry: { manual: {} } }], {});
  assert.equal(res.ok, true);
  assert.equal(api.calls.some((c) => c[0] === "profile.put"), false);
  assert.deepEqual(res.data.skipped, [{ planKey: "K", reason: "invalid_entry" }]);

  const api2 = mockApi({ importLocalState: () => Promise.reject(err(0, "network_error", "net")) });
  const b2 = Sync.createBackend(api2);
  await b2.init();
  const res2 = await b2.push({ profile: {}, plans: {} }, [], {});
  assert.equal(res2.ok, false);
  assert.equal(res2.info.kind, "network");
});

test("pull: profil va rejalar birga", async () => {
  const api = mockApi({ "plans.list": () => Promise.resolve([{ key: "k", programId: "p", cycle: "c" }]) });
  const b = Sync.createBackend(api);
  await b.init();
  const res = await b.pull();
  assert.equal(res.ok, true);
  assert.deepEqual(res.data.profile, { grade: "grade9" });
  assert.equal(res.data.plans.length, 1);
});

/* ---- haqiqiy api.js (createClient) + soxta fetch: statik host (Vercel) senariylari ---- */
function fakeFetch(handler) {
  return (url, init) => Promise.resolve(handler(url, init)).then((r) => ({
    ok: r.status >= 200 && r.status < 300, status: r.status, text: () => Promise.resolve(r.body)
  }));
}

test("statik host: /api/health 404 (Vercel) yoki 200 HTML (SPA fallback) yoki tarmoq xatosi -> local rejim", async () => {
  const cases = [
    () => ({ status: 404, body: "<html>Not Found</html>" }),
    () => ({ status: 200, body: "<!doctype html><title>Qadam</title>" }),
    () => { throw new TypeError("Failed to fetch"); }
  ];
  for (const handler of cases) {
    const api = ApiLib.createClient({ fetchImpl: fakeFetch(handler) });
    const b = Sync.createBackend(api);
    const info = await b.init();
    assert.deepEqual(info, { online: false, user: null });
    assert.equal(b.canWrite(), false);
  }
});

test("api.js bilan: health ok + me 401 -> online, kirmagan", async () => {
  const api = ApiLib.createClient({
    fetchImpl: fakeFetch((url) => {
      if (url.endsWith("/api/health")) return { status: 200, body: JSON.stringify({ data: { status: "ok" } }) };
      if (url.endsWith("/api/auth/me")) return { status: 401, body: JSON.stringify({ error: { code: "unauthorized", message: "Нужно войти." } }) };
      return { status: 404, body: "" };
    })
  });
  const b = Sync.createBackend(api);
  assert.deepEqual(await b.init(), { online: true, user: null });
});
