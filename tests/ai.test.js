"use strict";
// Qadam · ai.js testlari: analitika (docs/07_AI_CONTRACT.md §2), payloadlar, xatolar, fetch-klient (mock).
// Ishga tushirish: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const AI = require("../ai.js");

const day = (n) => new Date(Date.UTC(2026, 10, 1 + n)).toISOString();
const res = (testId, percent, n, blocks = [], extra = {}) => ({
  testId, percent, correct: Math.round(percent / 10), total: 10, blocks, takenAt: day(n), ...extra
});
const blk = (id, correct, total, title) => ({ id, correct, total, ...(title ? { title } : {}) });

/* ---------- §2 analitika ---------- */

test("analytics: bo'sh kirish -> nol va bo'sh ro'yxatlar (null/undefined/yaroqsiz ham)", () => {
  const empty = { attempts: 0, averagePercent: 0, bestPercent: 0, byTest: [], weakBlocks: [], strongBlocks: [] };
  assert.deepEqual(AI.analytics([]), empty);
  assert.deepEqual(AI.analytics(undefined), empty);
  assert.deepEqual(AI.analytics(null), empty);
  assert.deepEqual(AI.analytics([null, { testId: "x" }, { testId: "y", correct: 1, total: 2, takenAt: "bad" }]), empty);
});

test("analytics: urinishlar, yaxlitlangan o'rtacha, eng yaxshi foiz", () => {
  const a = AI.analytics([res("lyceum", 50, 1), res("lyceum", 71, 2), res("university", 80, 3)]);
  assert.equal(a.attempts, 3);
  assert.equal(a.averagePercent, 67);   // (50+71+80)/3 = 67.0
  assert.equal(a.bestPercent, 80);
  assert.equal(AI.analytics([res("a", 50, 1), res("a", 51, 2)]).averagePercent, 51);   // 50.5 -> 51
});

test("analytics: trend = last − first xronologik tartibda (kirish tartibi muhim emas), bitta urinishda 0", () => {
  const a = AI.analytics([res("lyceum", 70, 5), res("lyceum", 50, 1), res("lyceum", 60, 3), res("university", 40, 2)]);
  const ly = a.byTest.find((t) => t.testId === "lyceum");
  assert.deepEqual({ ...ly, title: undefined }, { testId: "lyceum", title: undefined, attempts: 3, best: 70, last: 70, first: 50, trend: 20 });
  const uni = a.byTest.find((t) => t.testId === "university");
  assert.equal(uni.trend, 0);
  assert.equal(uni.attempts, 1);
  const down = AI.analytics([res("x", 90, 1), res("x", 60, 2)]).byTest[0];
  assert.equal(down.trend, -30);
  assert.equal(down.best, 90);
});

test("analytics: byTest — oxirgi faollik bo'yicha (yangisi birinchi), title oxirgi bo'sh bo'lmagan", () => {
  const a = AI.analytics([res("b", 10, 1, [], { title: "Old" }), res("a", 10, 2), res("b", 20, 3, [], { title: "New" })]);
  assert.deepEqual(a.byTest.map((t) => t.testId), ["b", "a"]);
  assert.equal(a.byTest[0].title, "New");
});

test("analytics: bloklar har test bo'yicha yig'indi share = Σcorrect/Σtotal (o'rtacha foiz emas)", () => {
  const a = AI.analytics([
    res("lyceum", 0, 1, [blk("math", 1, 2)]),      // 50%
    res("lyceum", 0, 2, [blk("math", 3, 8)])       // 37.5%  -> yig'indi 4/10 = 0.4 (o'rtacha 43.75% emas)
  ]);
  assert.equal(a.weakBlocks.length, 1);
  assert.deepEqual(a.weakBlocks[0], { testId: "lyceum", blockId: "math", title: "", share: 0.4, correct: 4, total: 10 });
});

test("analytics: bir xil blockId turli testlarda alohida hisoblanadi", () => {
  const a = AI.analytics([res("lyceum", 0, 1, [blk("math", 1, 10)]), res("university", 0, 2, [blk("math", 9, 10)])]);
  assert.deepEqual(a.weakBlocks.map((b) => b.testId), ["lyceum"]);
  assert.deepEqual(a.strongBlocks.map((b) => b.testId), ["university"]);
});

test("analytics: chegaralar — 0.6 zaif emas, 0.8 kuchli, 0.79 hech qaysi", () => {
  const a = AI.analytics([res("t", 0, 1, [blk("a", 6, 10), blk("b", 8, 10), blk("c", 79, 100), blk("d", 59, 100)])]);
  assert.deepEqual(a.weakBlocks.map((b) => b.blockId), ["d"]);
  assert.deepEqual(a.strongBlocks.map((b) => b.blockId), ["b"]);
});

test("analytics: tartib — weak o'sish, strong kamayish; teng bo'lsa testId, keyin blockId", () => {
  const a = AI.analytics([
    res("t2", 0, 1, [blk("z", 1, 10), blk("a", 1, 10), blk("s2", 9, 10), blk("s1", 10, 10)]),
    res("t1", 0, 2, [blk("m", 1, 10), blk("k", 0, 10), blk("s3", 9, 10)])
  ]);
  assert.deepEqual(a.weakBlocks.map((b) => b.testId + ":" + b.blockId), ["t1:k", "t1:m", "t2:a", "t2:z"]);
  assert.deepEqual(a.strongBlocks.map((b) => b.testId + ":" + b.blockId), ["t2:s1", "t1:s3", "t2:s2"]);
});

test("analytics: weak va strong ≤ 5; total=0 bloklar tashlanadi", () => {
  const many = Array.from({ length: 8 }, (_, i) => blk("w" + i, i, 20));
  const strong = Array.from({ length: 7 }, (_, i) => blk("s" + i, 20 - i % 3, 20));
  const a = AI.analytics([res("t", 0, 1, [...many, ...strong, blk("zero", 0, 0)])]);
  assert.equal(a.weakBlocks.length, 5);
  assert.deepEqual(a.weakBlocks.map((b) => b.blockId), ["w0", "w1", "w2", "w3", "w4"]);
  assert.equal(a.strongBlocks.length, 5);
  assert.ok(!a.weakBlocks.concat(a.strongBlocks).some((b) => b.blockId === "zero"));
});

test("trendInfo: up/down/flat/single", () => {
  assert.equal(AI.trendInfo({ attempts: 1, trend: 0 }).kind, "single");
  assert.equal(AI.trendInfo({ attempts: 2, trend: 5 }).kind, "up");
  assert.equal(AI.trendInfo({ attempts: 3, trend: -5 }).icon, "trending_down");
  assert.equal(AI.trendInfo({ attempts: 2, trend: 0 }).kind, "flat");
});

/* ---------- tarix ---------- */

test("cleanHistory: yaroqsizlar tashlanadi, dublikat (testId+takenAt) yo'q, xronologik, ≤ 200 (yangilari qoladi)", () => {
  assert.deepEqual(AI.cleanHistory("x"), []);
  assert.deepEqual(AI.cleanHistory({}), []);
  const a = res("a", 50, 2), b = res("b", 70, 1);
  const out = AI.cleanHistory([a, { ...a }, b, null, { testId: "", correct: 1, total: 1, takenAt: day(0) }]);
  assert.deepEqual(out.map((r) => r.testId), ["b", "a"]);
  const long = Array.from({ length: 230 }, (_, i) => res("t", 50, i));
  const kept = AI.cleanHistory(long);
  assert.equal(kept.length, AI.HISTORY_LIMIT);
  assert.equal(kept[0].takenAt, day(30));
  assert.equal(kept[199].takenAt, day(229));
});

test("addResults: yangi natija qo'shiladi, takror emas; asl massiv o'zgarmaydi", () => {
  const h = [res("a", 50, 1)];
  const h2 = AI.addResults(h, res("a", 60, 2));
  assert.equal(h.length, 1);
  assert.equal(h2.length, 2);
  assert.equal(AI.addResults(h2, res("a", 60, 2)).length, 2);
});

test("withLegacy: eski state.practice tarixda bo'lmagan testlar uchun bloksiz natija bo'ladi", () => {
  const legacy = { lyceum: { date: day(1), correct: 6, total: 12, percent: 50, best: 50 }, university: { date: day(2), correct: 1, total: 2, percent: 50, best: 50 } };
  const h = AI.withLegacy([res("university", 80, 3)], legacy);
  assert.deepEqual(h.map((r) => r.testId).sort(), ["lyceum", "university"]);
  assert.deepEqual(h.find((r) => r.testId === "lyceum").blocks, []);
  assert.deepEqual(AI.withLegacy(undefined, undefined), []);
});

/* ---------- AI-testlar ---------- */

const aiTest = {
  id: "ai-3f9a", track: "lyceum", subject: "Математика", difficulty: "medium", lang: "ru", title: "Математика · 9 класс",
  questions: [
    { id: "q1", q: "2+2?", options: ["3", "4", "5", "6"], answer: 1, why: "2+2=4" },
    { id: "q2", q: "3·3?", options: ["6", "9", "12", "8"], answer: 1, why: "9" },
    { id: "q3", q: "10/2?", options: ["5", "2", "4", "8"], answer: 0, why: "5" },
    { id: "q4", q: "bad", options: ["1", "2", "3"], answer: 0, why: "" },
    { id: "q5", q: "bad answer", options: ["1", "2", "3", "4"], answer: 7, why: "" },
    { id: "q6", q: "", options: ["1", "2", "3", "4"], answer: 0, why: "" }
  ]
};

test("cleanAiTest: yaroqsiz savollar tashlanadi, < 3 -> null", () => {
  const t = AI.cleanAiTest(aiTest);
  assert.deepEqual(t.questions.map((q) => q.id), ["q1", "q2", "q3"]);
  assert.equal(t.track, "lyceum");
  assert.equal(AI.cleanAiTest({ ...aiTest, questions: aiTest.questions.slice(2) }), null);
  assert.equal(AI.cleanAiTest(null), null);
});

test("scoreAiTest: testId ai-<track>-<fan>, blok = fan, foiz", () => {
  const t = AI.cleanAiTest(aiTest);
  const r = AI.scoreAiTest(t, { q1: 1, q2: 0 }, day(1));
  assert.equal(r.testId, "ai-lyceum-matematika");
  assert.match(r.testId, /^[A-Za-z0-9._:-]{1,64}$/, "server testId formati");
  assert.deepEqual(r.blocks, [{ id: "matematika", title: "Математика", correct: 1, total: 3 }]);
  assert.equal(r.percent, 33);
  assert.equal(r.track, "lyceum");
  assert.ok(AI.cleanResult(r), "natija tarix shakliga mos");
  // ikki AI-test bir fan bo'yicha -> analitikada bitta qator, trend ko'rinadi
  const a = AI.analytics([r, AI.scoreAiTest(t, { q1: 1, q2: 1, q3: 0 }, day(2))]);
  assert.equal(a.byTest.length, 1);
  assert.equal(a.byTest[0].trend, 67);
});

test("slug: faqat [a-z0-9-] (kirill transliteratsiya), apostrof, bo'shliqlar; testId ≤ 64", () => {
  assert.equal(AI.slug("Ingliz tili"), "ingliz-tili");
  assert.equal(AI.slug("O‘zbekiston tarixi"), "ozbekiston-tarixi");
  assert.equal(AI.slug("  История Узбекистана!  "), "istoriya-uzbekistana");
  assert.equal(AI.slug("Ўзбек тили"), "ozbek-tili");
  assert.equal(AI.slug(""), "subject");
  assert.match(AI.slug("数学"), /^subject-[a-z0-9]+$/);
  assert.equal(AI.slug("数学"), AI.slug("数学"));
  const long = AI.aiTestId("presidential", "Очень длинное название предмета для проверки ограничения длины идентификатора");
  assert.match(long, /^[A-Za-z0-9._:-]{1,64}$/);
});

test("generatePayload: fan majburiy, count 3–10, qiyinlik va til", () => {
  assert.deepEqual(AI.generatePayload({ track: "lyceum", subject: " " }), { error: "subject" });
  assert.deepEqual(AI.generatePayload({ track: "x", subject: "Физика" }), { error: "track" });
  assert.deepEqual(AI.generatePayload({ track: "university", subject: "Физика", count: "15", difficulty: "hard", lang: "uz", provider: "groq" }),
    { track: "university", subject: "Физика", count: 10, difficulty: "hard", lang: "uz", provider: "groq" });
  assert.equal(AI.generatePayload({ track: "lyceum", subject: "Физика", count: 1 }).count, 3);
  assert.equal(AI.generatePayload({ track: "lyceum", subject: "Физика" }).count, 5);
  assert.equal(AI.generatePayload({ track: "lyceum", subject: "Физика", difficulty: "x" }).difficulty, undefined);
});

/* ---------- suhbat va tahlil payloadlari ---------- */

test("chatMessages: xatolar tashlanadi, ≤ 20, har biri ≤ 2000, birinchi va oxirgisi user", () => {
  const log = [{ role: "assistant", content: "Здравствуйте" }];
  for (let i = 0; i < 30; i++) log.push({ role: i % 2 ? "assistant" : "user", content: "m" + i });
  log.push({ role: "user", content: "x".repeat(2500) });
  log.push({ role: "assistant", content: "ошибка", error: true });
  const m = AI.chatMessages(log);
  assert.ok(m.length <= 20);
  assert.equal(m[0].role, "user");
  assert.equal(m[m.length - 1].role, "user");
  assert.equal(m[m.length - 1].content.length, 2000);
  assert.ok(m.every((x) => Object.keys(x).join() === "role,content"));
});

test("chatPayload: dastur konteksti faqat programId bo'lsa; til ru/uz", () => {
  const log = [{ role: "user", content: "Привет" }];
  assert.deepEqual(AI.chatPayload(log, { lang: "de" }), { messages: [{ role: "user", content: "Привет" }], lang: "ru" });
  assert.deepEqual(AI.chatPayload(log, { lang: "uz", provider: "openai", programId: "AL-01:x", cycle: "2026/2027" }),
    { messages: [{ role: "user", content: "Привет" }], lang: "uz", provider: "openai", programId: "AL-01:x", cycle: "2026/2027" });
  assert.equal(AI.chatPayload(log, { cycle: "2026/2027" }).cycle, undefined);
});

test("suggestions: kontekstga mos, takrorsiz, ≤ 5", () => {
  const plain = AI.suggestions({}).map((s) => s.text);
  assert.ok(plain.includes("Какие документы нужны в лицей?"));
  assert.ok(plain.includes("Как готовиться к DTM?"));
  const ctx = AI.suggestions({ programName: "Xorijiy tillar", category: "university", weakBlock: "Математика" });
  assert.ok(ctx.length <= 5);
  assert.equal(ctx[0].values.program, "Xorijiy tillar");
  assert.equal(new Set(ctx.map((s) => s.text)).size, ctx.length);
});

test("analyzePayload: oxirgi ≤ 50 natija, maqsad ixtiyoriy", () => {
  const history = Array.from({ length: 60 }, (_, i) => res("t", 50, i));
  const p = AI.analyzePayload(history, { goal: { programId: "P1", cycle: "2027/2028" }, lang: "uz", provider: "groq" });
  assert.equal(p.results.length, 50);
  assert.equal(p.results[49].takenAt, day(59));
  assert.deepEqual(p.goal, { programId: "P1", cycle: "2027/2028" });
  assert.equal(p.lang, "uz");
  assert.equal(AI.analyzePayload([], {}).goal, undefined);
});

test("cleanAnalysis: faqat satrlar, ro'yxatlar ≤ 6", () => {
  const a = AI.cleanAnalysis({ summary: "Итог", strengths: ["a", 5, "b", "c", "d", "e", "f", "g"], weaknesses: null,
    plan: [{ step: "Шаг", why: "Потому" }, { step: "" }, "Строка"], provider: "openai", model: "m" });
  assert.equal(a.strengths.length, 6);
  assert.deepEqual(a.weaknesses, []);
  assert.deepEqual(a.plan, [{ step: "Шаг", why: "Потому" }, { step: "Строка", why: "" }]);
  assert.equal(AI.cleanAnalysis({}), null);
});

/* ---------- status va xatolar ---------- */

test("cleanStatus: sozlanmagan provayder default bo'lolmaydi; enabled faqat sozlangan bo'lsa", () => {
  const s = AI.cleanStatus({ enabled: true, defaultProvider: "groq", providers: [
    { id: "openai", label: "OpenAI", model: "gpt-4.1-mini", configured: true },
    { id: "groq", label: "Groq", model: "llama-3.3-70b-versatile", configured: false }], limits: { perHour: 10, signedIn: false } });
  assert.equal(s.enabled, true);
  assert.equal(s.defaultProvider, "openai");
  assert.equal(s.limits.perHour, 10);
  assert.equal(AI.cleanStatus({ enabled: true, providers: [{ id: "openai", configured: false }] }).enabled, false);
});

test("errorMessage: 503/429/502/422/0 -> ruscha shablon", () => {
  assert.equal(AI.errorMessage({ status: 503, code: "ai_unavailable" }).text, "ИИ не настроен на сервере");
  const rate = AI.errorMessage({ status: 429, code: "rate_limited", retryAfter: 125 });
  assert.equal(rate.text, "Лимит запросов, попробуйте через {n} мин");
  assert.equal(rate.values.n, 3);
  assert.equal(AI.errorMessage({ status: 429 }).values.n, 60);
  assert.equal(AI.errorMessage({ status: 429, retryAfter: 5 }).values.n, 1);
  const up = AI.errorMessage({ status: 502, code: "ai_bad_output" });
  assert.equal(up.text, "Сервис ИИ не ответил, попробуйте ещё раз");
  assert.equal(up.retry, true);
  assert.equal(AI.errorMessage({ status: 422 }).kind, "validation");
  assert.equal(AI.errorMessage({ status: 0, code: "network_error" }).kind, "network");
  assert.equal(AI.errorMessage(undefined).kind, "network");
});

/* ---------- fetch-klient (mock) ---------- */

function response(status, body, headers = {}) {
  const text = body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body);
  return Promise.resolve({ status, ok: status >= 200 && status < 300, text: () => Promise.resolve(text),
    headers: { get: (name) => (Object.hasOwn(headers, name) ? headers[name] : null) } });
}
/** routes: {"METHOD /path": (init, n) => response | [response...]} — chaqiruvlar yoziladi. */
function mockFetch(routes) {
  const calls = [];
  const counts = {};
  const fetchImpl = (url, init) => {
    const key = init.method + " " + url;
    calls.push({ key, init });
    counts[key] = (counts[key] || 0) + 1;
    const route = routes[key];
    if (!route) return Promise.reject(new TypeError("Failed to fetch"));
    return route(init, counts[key]);
  };
  return { calls, fetchImpl };
}
const csrfRoute = (tokens = ["tok-1", "tok-2"]) => (_init, n) => response(200, { data: { token: tokens[Math.min(n, tokens.length) - 1] } });
const STATUS = { enabled: true, defaultProvider: "openai",
  providers: [{ id: "openai", label: "OpenAI", model: "gpt-4.1-mini", configured: true }, { id: "groq", label: "Groq", model: "llama-3.3-70b-versatile", configured: false }],
  limits: { perHour: 10, signedIn: false } };

test("client.status: enabled / disabled / unsupported / offline / error — hech qachon rad etilmaydi", async () => {
  const on = AI.createClient(mockFetch({ "GET /api/ai/status": () => response(200, { data: STATUS }) }));
  const s = await on.status();
  assert.equal(s.state, "enabled");
  assert.equal(s.status.providers[1].configured, false);
  const off = AI.createClient(mockFetch({ "GET /api/ai/status": () => response(200, { data: { ...STATUS, enabled: false, providers: [] } }) }));
  assert.equal((await off.status()).state, "disabled");
  const missing = AI.createClient(mockFetch({ "GET /api/ai/status": () => response(404, { error: { code: "not_found", message: "x" } }) }));
  assert.equal((await missing.status()).state, "unsupported");
  const html = AI.createClient(mockFetch({ "GET /api/ai/status": () => response(404, "<!doctype html><p>404</p>") }));
  assert.equal((await html.status()).state, "offline");
  const net = AI.createClient(mockFetch({}));
  assert.equal((await net.status()).state, "offline");
  const boom = AI.createClient(mockFetch({ "GET /api/ai/status": () => response(500, { error: { code: "server_error", message: "x" } }) }));
  assert.equal((await boom.status()).state, "error");
  const noFetch = AI.createClient({ fetchImpl: () => { throw new Error("sync"); } });
  assert.equal((await noFetch.status()).state, "offline");
});

test("client.chat: CSRF token, JSON, credentials same-origin; javob data", async () => {
  const m = mockFetch({
    "GET /api/auth/csrf": csrfRoute(),
    "POST /api/ai/chat": () => response(200, { data: { reply: "Ответ", provider: "openai", model: "gpt-4.1-mini", context: null } })
  });
  const c = AI.createClient(m);
  const body = AI.chatPayload([{ role: "user", content: "Как готовиться к DTM?" }], { lang: "ru" });
  const data = await c.chat(body);
  assert.equal(data.reply, "Ответ");
  const post = m.calls.find((x) => x.key === "POST /api/ai/chat").init;
  assert.equal(post.credentials, "same-origin");
  assert.equal(post.headers["X-CSRF-Token"], "tok-1");
  assert.equal(post.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(post.body), body);
  await c.chat(body);
  assert.equal(m.calls.filter((x) => x.key === "GET /api/auth/csrf").length, 1, "token keshlanadi");
});

test("client: 403 csrf_failed -> token bir marta yangilanadi va qayta yuboriladi", async () => {
  const m = mockFetch({
    "GET /api/auth/csrf": csrfRoute(),
    "POST /api/ai/analyze": (init, n) => n === 1
      ? response(403, { error: { code: "csrf_failed", message: "CSRF" } })
      : response(200, { data: { summary: "Итог", strengths: [], weaknesses: [], plan: [], provider: "openai", model: "m" } })
  });
  const data = await AI.createClient(m).analyze({ results: [] });
  assert.equal(data.summary, "Итог");
  const posts = m.calls.filter((x) => x.key === "POST /api/ai/analyze");
  assert.equal(posts.length, 2);
  assert.equal(posts[1].init.headers["X-CSRF-Token"], "tok-2");
});

test("client: ikkinchi 403 csrf_failed ham bo'lsa — cheksiz takror yo'q, xato", async () => {
  const m = mockFetch({
    "GET /api/auth/csrf": csrfRoute(),
    "POST /api/ai/chat": () => response(403, { error: { code: "csrf_failed", message: "CSRF" } })
  });
  await assert.rejects(AI.createClient(m).chat({ messages: [] }), (e) => e.status === 403 && e.code === "csrf_failed");
  assert.equal(m.calls.filter((x) => x.key === "POST /api/ai/chat").length, 2);
});

test("client: 429 Retry-After, 503, 502 -> AiError + errorMessage matni", async () => {
  const c = AI.createClient(mockFetch({
    "GET /api/auth/csrf": csrfRoute(),
    "POST /api/ai/chat": () => response(429, { error: { code: "rate_limited", message: "Too many" } }, { "Retry-After": "600" }),
    "POST /api/ai/practice/generate": () => response(503, { error: { code: "ai_unavailable", message: "no key" } }),
    "POST /api/ai/analyze": () => response(502, { error: { code: "ai_upstream_error", message: "timeout" } })
  }));
  await assert.rejects(c.chat({}), (e) => {
    assert.ok(e instanceof AI.AiError);
    assert.equal(e.retryAfter, 600);
    assert.deepEqual(AI.errorMessage(e).values, { n: 10 });
    return true;
  });
  await assert.rejects(c.generate({}), (e) => AI.errorMessage(e).text === "ИИ не настроен на сервере");
  await assert.rejects(c.analyze({}), (e) => AI.errorMessage(e).kind === "upstream");
});

test("client.generate: test javobi -> cleanAiTest -> scoreAiTest zanjiri", async () => {
  const c = AI.createClient(mockFetch({
    "GET /api/auth/csrf": csrfRoute(),
    "POST /api/ai/practice/generate": (init) => {
      const body = JSON.parse(init.body);
      assert.deepEqual(body, { track: "lyceum", subject: "Математика", count: 5, difficulty: "medium", lang: "ru" });
      return response(200, { data: { test: aiTest, provider: "openai", model: "gpt-4.1-mini" } });
    }
  }));
  const data = await c.generate(AI.generatePayload({ track: "lyceum", subject: "Математика", count: 5, difficulty: "medium", lang: "ru" }));
  const t = AI.cleanAiTest(data.test);
  assert.equal(t.questions.length, 3);
  assert.equal(AI.scoreAiTest(t, { q1: 1, q2: 1, q3: 0 }).percent, 100);
});

test("client: tarmoq xatosi -> status 0 network_error; HTML javob -> bad_response", async () => {
  const net = AI.createClient(mockFetch({ "GET /api/auth/csrf": csrfRoute() }));
  await assert.rejects(net.chat({}), (e) => e.status === 0 && e.code === "network_error");
  const html = AI.createClient(mockFetch({ "GET /api/auth/csrf": csrfRoute(), "POST /api/ai/chat": () => response(500, "<html>") }));
  await assert.rejects(html.chat({}), (e) => e.status === 500 && e.code === "bad_response");
});

test("client.saveResult / listResults: POST CSRF bilan, GET tokensiz", async () => {
  const m = mockFetch({
    "GET /api/auth/csrf": csrfRoute(),
    "POST /api/practice/results": () => response(201, { data: { result: { testId: "lyceum" } } }),
    "GET /api/practice/results": () => response(200, { data: [res("lyceum", 50, 1)] })
  });
  const c = AI.createClient(m);
  assert.equal((await c.saveResult(res("lyceum", 50, 1))).result.testId, "lyceum");
  assert.equal((await c.listResults()).length, 1);
  assert.equal(m.calls.find((x) => x.key === "GET /api/practice/results").init.headers["X-CSRF-Token"], undefined);
});
