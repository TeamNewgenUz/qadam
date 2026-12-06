/* Qadam · app.js (AI-3)
 * Интеграция: шаблоны AI-1 (index.html) + данные и правила AI-2 (data.js, logic.js).
 * Все внешние и пользовательские строки выводятся через textContent; ссылки — только https:.
 * Хранилище: ключ "qadam.demo.v1" (STORAGE_KEY). Старый план plans["<institutionId>"] = {reqId: bool} читается всегда;
 * новый план — plans["<institutionId>|<programId>|<admissionCycle>"] (docs/05_CONTRACT_FREEZE.md §5).
 */
"use strict";

const Data = window.QadamData;
const Logic = window.QadamLogic;
const I18n = window.QadamI18n;
const { t } = I18n;
const ROUTES = {
  home: "Главная", catalog: "Каталог", profile: "Мой профиль", check: "Проверка", plan: "Мой план",
  compare: "Сравнение", advisor: "Помощник", saved: "Избранное", scholarships: "Гранты", courses: "Курсы", tests: "Пробные тесты",
  ai: "ИИ-помощник"
};
const Practice = window.QadamPractice;
const COURSE_TOPICS = { ielts: "IELTS", sat: "SAT", coding: "Программирование" };
const CATEGORY_ICONS = { lyceum: "menu_book", presidential: "stars", university: "account_balance" };
const STATUS_LABEL = { done: "Выполнено", needed: "Нужно выполнить", unknown: "Нужно уточнить" };
const CONFIDENCE_LABEL = { official: "официальный источник", media: "СМИ, не официально", unverified: "unverified" };
const PROFILE_KEYS = ["grade", "schoolRecord", "photo", "certificate"];
const PROFILE_VALUES = { grade: ["grade4", "grade9", "grade11", "graduate"], schoolRecord: ["yes", "no"], photo: ["yes", "no"], certificate: ["yes", "no"] };
const DEMO_PROFILE = { grade: "grade9", schoolRecord: "no", photo: "yes", certificate: "" };
const missing = () => t("Нужно уточнить");
/* Backend (api.js + backend-sync.js) — ИХТИЯРИЙ режим. Нет скриптов / нет сервера (Vercel, file://) → всё работает как раньше на localStorage. */
const BackendLib = window.QadamBackend || null;
const Backend = BackendLib && window.QadamApi ? BackendLib.createBackend(window.QadamApi) : {
  isOnline: () => false, canWrite: () => false, user: () => null, userId: () => "", dropUser() {},
  init: () => Promise.resolve({ online: false, user: null })
};

const main = document.querySelector("#main");
let storageRecovered = false;
const state = readState();
let catalogResult = null;        // результат QadamData.loadCatalog() (нужен для forCycle)
let catalogLoad = "loading";     // loading | loaded | error
let storageBlocked = false;
let toastTimer;
let lastRoute;
let catalogSignature = "";
let catalogReady = Promise.resolve();   // завершение первой загрузки каталога (нужно для переноса планов с сервера)
let backendSeen = false;                // сервер хотя бы раз отвечал в этой сессии → показываем кнопку аккаунта

/* ---------- безопасные помощники DOM ---------- */
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const text = (value) => (value === null || value === undefined || value === "" ? missing() : String(value));

function bind(root, name, value) {
  for (const node of $$(`[data-bind="${name}"]`, root)) node.textContent = value;
}
function clone(templateId) {
  const fragment = document.getElementById(templateId).content.cloneNode(true);
  I18n.staticBindings(fragment)();
  return fragment.firstElementChild;
}
function safeUrl(url) {
  if (typeof url !== "string") return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}
function setLink(anchor, url, label) {
  const safe = safeUrl(url);
  anchor.hidden = !safe;
  if (!safe) { anchor.removeAttribute("href"); return; }
  anchor.href = safe;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.textContent = label;
}
function announce(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
}

/* ---------- хранилище ---------- */
function cleanProfile(profile) {
  const out = {};
  for (const key of PROFILE_KEYS) {
    const value = profile && profile[key];
    out[key] = PROFILE_VALUES[key].includes(value) ? value : "";
  }
  if (!out.grade && profile && PROFILE_VALUES.grade.includes(profile.education)) out.grade = profile.education;
  return out;
}

function readState() {
  const saved = loadState(undefined, () => { storageRecovered = true; });
  const plans = {};
  for (const [key, value] of Object.entries(saved.plans || {})) {
    if (value && typeof value === "object" && !Array.isArray(value)) plans[key] = value;
  }
  return {
    version: 2,
    language: saved.language === "uz" ? "uz" : "ru",
    achievements: Array.isArray(saved.achievements) ? saved.achievements.filter((item) =>
      item && typeof item.title === "string" && typeof item.subject === "string" && typeof item.year === "string").slice(0, 30) : [],
    courseDraft: saved.courseDraft && typeof saved.courseDraft.title === "string"
      && Object.hasOwn(COURSE_TOPICS, saved.courseDraft.subject) && Number.isFinite(saved.courseDraft.price)
      ? saved.courseDraft : null,
    favorites: Array.isArray(saved.favorites) ? [...new Set(saved.favorites.filter((id) => typeof id === "string"))] : [],
    comparison: Array.isArray(saved.comparison) ? saved.comparison.filter((item) =>
      item && typeof item.programId === "string" && typeof item.cycle === "string").slice(0, 2) : [],
    profile: cleanProfile(saved.profile),
    selected: typeof saved.selected === "string" ? saved.selected : "",
    selectedProgram: typeof saved.selectedProgram === "string" ? saved.selectedProgram : "",
    selectedCycle: typeof saved.selectedCycle === "string" ? saved.selectedCycle : "",
    activePlan: typeof saved.activePlan === "string" ? saved.activePlan : "",
    syncOwner: typeof saved.syncOwner === "string" ? saved.syncOwner : "",   // id аккаунта, которому принадлежат локальные данные
    syncDirty: saved.syncDirty === true,                                      // есть локальные изменения, не дошедшие до сервера
    practice: cleanPracticeResults(saved.practice),
    // История попыток для разбора (ai.js, docs/07 §2): [{testId, title, track, percent, correct, total, blocks, takenAt}], ≤ 200.
    practiceHistory: window.QadamAI ? window.QadamAI.cleanHistory(saved.practiceHistory) : [],
    plans
  };
}

/* Результаты пробных тестов: { [testId]: { date, correct, total, percent, estimate, best } } */
function cleanPracticeResults(value) {
  const out = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const test of Practice ? Practice.TESTS : []) {
    const r = value[test.id];
    if (!r || typeof r !== "object") continue;
    const nums = ["correct", "total", "percent", "best"].every((k) => Number.isFinite(r[k]));
    if (!nums || typeof r.date !== "string") continue;
    out[test.id] = { date: r.date, correct: r.correct, total: r.total, percent: r.percent, best: r.best,
      estimate: Number.isFinite(r.estimate) ? r.estimate : null };
  }
  return out;
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    setStorageWarning(false);
    return true;
  } catch {
    setStorageWarning(true);
    return false;
  }
}

function setStorageWarning(blocked) {
  storageBlocked = blocked;
  let notice = $("#storage-warning");
  if (!notice && blocked) {
    notice = document.createElement("p");
    notice.id = "storage-warning";
    notice.className = "notice notice-error";
    notice.setAttribute("role", "alert");
    main.prepend(notice);
  }
  if (notice) {
    notice.textContent = t("Браузер не даёт сохранить данные. Приложение работает в этой вкладке, но изменения могут исчезнуть после перезагрузки страницы.");
    notice.hidden = !blocked;
  }
}

/* ---------- программы, циклы и планы ---------- */
const cycleCache = new Map();

function institutionById(id) {
  return Data.findInstitution(institutions, id);
}
function cyclesFor(program) {
  if (!program || program.dataMode === "demo") return program ? [program.admissionCycle] : [];
  return [Data.CYCLE_NEXT, Data.CYCLE_DATA];
}
/** Программа для выбранного учебного года. Старые квоты и даты в новый цикл не переносятся (forCycle). */
function programFor(programId, cycle) {
  const base = Data.findProgram(institutions, programId);
  if (!base) return null;
  if (!cycle || base.admissionCycle === cycle || !cyclesFor(base).includes(cycle)) return base;
  const cacheKey = programId + "|" + cycle;
  if (!cycleCache.has(cacheKey)) {
    cycleCache.set(cacheKey, catalogResult ? catalogResult.forCycle(base, cycle) : Data.programForCycle(base, cycle));
  }
  return cycleCache.get(cacheKey);
}
/** Ключ хранения: демо-карточка с одной программой — старый ключ institutionId; иначе inst|program|cycle. */
function storageKey(program) {
  const inst = institutionById(program.institutionId);
  if (program.dataMode === "demo" && inst && inst.programs.length === 1) return program.institutionId;
  return Logic.planKey(program);
}
/** Сохранённая запись → вход createPlan. Старый формат {reqId: bool} превращается в ручные отметки. */
function storedPlan(program) {
  const raw = state.plans[storageKey(program)];
  if (!raw) return null;
  if (raw.manual || raw.personalDeadlines || raw.userSubmitted || raw.createdAt) return raw;
  const manual = {};
  for (const [id, checked] of Object.entries(raw)) if (checked === true) manual[id] = { checked: true, at: null };
  return { manual, personalDeadlines: {}, userSubmitted: null, createdAt: null };
}
function persistPlan(program, plan) {
  state.plans[storageKey(program)] = {
    programId: program.id, cycle: program.admissionCycle,
    manual: plan.manual, personalDeadlines: plan.personalDeadlines,
    userSubmitted: plan.userSubmitted, createdAt: plan.createdAt, updatedAt: plan.updatedAt
  };
  state.activePlan = storageKey(program);
}
function makePlan(program) {
  return Logic.createPlan(program, state.profile, storedPlan(program), { now: new Date(), at: new Date().toISOString() });
}
/** Все планы, которые можно открыть: [{key, program}]. */
function savedPlans() {
  const list = [];
  for (const [key, value] of Object.entries(state.plans)) {
    let program = null;
    if (key.includes("|")) {
      const [, programId, cycle] = key.split("|");
      program = programFor(programId, cycle);
    } else {
      const inst = institutionById(key);
      if (inst && inst.programs.length === 1) program = inst.programs[0];
      else if (inst && value.programId) program = programFor(value.programId, value.cycle);
    }
    if (program && storageKey(program) === key) list.push({ key, program });
  }
  return list;
}
function selectedProgram() {
  const inst = institutionById(state.selected);
  if (!inst || !inst.programs.length) return null;
  const base = inst.programs.find(({ id }) => id === state.selectedProgram) || inst.programs[0];
  const cycles = cyclesFor(base);
  const cycle = cycles.includes(state.selectedCycle) ? state.selectedCycle : cycles[0];
  return programFor(base.id, cycle);
}

/* ---------- монтирование ---------- */
function mount() {
  main.append(document.getElementById("view-shell-template").content.cloneNode(true));

  // Выбор учебного года рядом с выбором программы (классы дизайнера: field).
  const programField = $("#program-selection").closest(".field");
  const cycleField = document.createElement("label");
  cycleField.className = "field";
  cycleField.htmlFor = "cycle-selection";
  const cycleTitle = document.createElement("span");
  cycleTitle.textContent = "Учебный год приёма";
  const cycleSelect = document.createElement("select");
  cycleSelect.id = "cycle-selection";
  cycleSelect.name = "cycle";
  cycleField.append(cycleTitle, cycleSelect);
  programField.after(cycleField);

  // Сведения о программе: квоты, предметы, сайты, проходные баллы.
  const facts = document.createElement("dl");
  facts.id = "program-facts";
  facts.className = "deadline-list";
  cycleField.after(facts);

  // Справка о демо-данных.
  const demoNote = document.createElement("p");
  demoNote.id = "program-demo-note";
  demoNote.className = "notice";
  demoNote.hidden = true;
  facts.after(demoNote);

  // Пояснение к отметке подачи — отдельно от официального статуса.
  const submittedNote = document.createElement("p");
  submittedNote.id = "submission-user-note";
  submittedNote.hidden = true;
  $(".submission-mark").after(submittedNote);
}

/* ---------- каталог ---------- */
function catalogFilters() {
  const form = $("#catalog-filters");
  return {
    category: form.elements.category.value,
    query: form.elements.query.value.trim(),
    region: form.elements.region.value
  };
}

function fillRegions(category) {
  const select = $("#catalog-region");
  const current = select.value;
  const regions = Data.listRegions(institutions, category);
  select.replaceChildren(new Option(t("Все регионы"), ""), ...regions.map((region) => new Option(region, region)));
  select.value = regions.includes(current) ? current : "";
}

function programSummary(inst) {
  if (inst.dataMode === "demo") return inst.programs.map(({ name }) => t(name)).join(", ") || missing();
  const total = inst.seats && inst.seats.total;
  const quota = total == null
    ? t("квота: {value}", { value: missing().toLowerCase() })
    : t("Квота {year}: {count}", { year: inst.seats.cycle, count: total + " " + plural(total, "место", "места", "мест") });
  return inst.programs.length + " " + plural(inst.programs.length, "направление", "направления", "направлений") + " · " + quota;
}
function plural(n, one, few, many) {
  const mod10 = n % 10, mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return t(one);
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return t(few);
  return t(many);
}

function renderCatalog(force = true) {
  const filters = catalogFilters();
  fillRegions(filters.category);
  filters.region = $("#catalog-region").value;
  const needsCatalog = !filters.category || filters.category === "lyceum";
  const waiting = needsCatalog && catalogLoad !== "loaded";
  // Не пересобирать карточки без изменений (change при потере фокуса не должен съедать клик по карточке).
  const signature = JSON.stringify([filters, catalogLoad, institutions.length]);
  if (!force && signature === catalogSignature) return;
  catalogSignature = signature;
  const list = waiting ? [] : Data.filterInstitutions(institutions, filters);

  let shown = null;
  if (waiting) shown = catalogLoad === "error" ? "error" : "loading";
  else if (!list.length) shown = "empty";
  for (const node of $$("[data-catalog-state]")) node.hidden = node.dataset.catalogState !== shown;
  if (shown === "error") {
    const message = $('[data-catalog-state="error"] p:not(.state-title)');
    message.textContent = location.protocol === "file:" ? t("Каталог запускается через HTTP-сервер.")
      : t("Не удалось загрузить каталог. Проверьте подключение и повторите попытку.");
  }

  $("#catalog-count").textContent = waiting ? "" : list.length + " " + plural(list.length, "учреждение", "учреждения", "учреждений");
  $("#catalog-list").replaceChildren(...list.map((inst) => institutionCard(inst)));
}

function labelFavorite(button, id) {
  const saved = state.favorites.includes(id);
  button.dataset.id = id;
  button.setAttribute("aria-pressed", String(saved));
  button.setAttribute("aria-label", t(saved ? "Убрать из избранного" : "Сохранить учреждение"));
}

function institutionCard(inst, recommendation = null) {
  const card = clone("catalog-card-template");
  card.dataset.category = inst.category;
  bind(card, "category-icon", CATEGORY_ICONS[inst.category] || "school");
  bind(card, "region", inst.region ? inst.region + (inst.city && inst.city !== inst.region ? " · " + inst.city : "") : missing());
  $('[data-bind="data-mode"]', card).hidden = inst.dataMode !== "demo";
  bind(card, "institution-name", t(inst.name));
  bind(card, "program-summary", recommendation ? t(recommendation.program.name) : programSummary(inst));
  bind(card, "admission-cycle", inst.dataMode === "demo"
    ? t("Демо-данные · {year}", { year: text(inst.programs[0]?.admissionCycle) })
    : t("Данные {year} · id {id}", { year: Data.CYCLE_DATA, id: inst.id }));
  const link = $('[data-action="open-institution"]', card);
  link.dataset.id = inst.id;
  if (recommendation) {
    link.dataset.program = recommendation.program.id;
    link.dataset.cycle = recommendation.program.admissionCycle;
    const match = $('[data-bind="advisor-match"]', card);
    match.textContent = t("Выполнено требований: {count}", { count: recommendation.done });
    match.hidden = false;
  }
  link.setAttribute("aria-label", t("Подробнее: {name}", { name: t(inst.name) }));
  labelFavorite($('[data-action="save-institution"]', card), inst.id);
  return card;
}

function renderHome() {
  const real = institutions.filter(({ dataMode }) => dataMode === "catalog");
  $('[data-home-stat="institutions"]').textContent = real.length || "—";
  $('[data-home-stat="programs"]').textContent = real.reduce((count, inst) => count + inst.programs.length, 0) || "—";
  $('[data-home-stat="regions"]').textContent = Data.listRegions(real).length || "—";
  $("#home-featured").replaceChildren(...real.slice(0, 3).map((inst) => institutionCard(inst)));
}

function renderSaved() {
  const saved = institutions.filter(({ id }) => state.favorites.includes(id));
  const unresolved = saved.length < state.favorites.length;
  $("#saved-empty").hidden = saved.length > 0 || (unresolved && catalogLoad !== "loaded");
  const status = $("#saved-status");
  status.hidden = !unresolved || catalogLoad === "loaded";
  status.textContent = t(catalogLoad === "loading" ? "Загружаем избранное…" : "Не удалось загрузить избранное.");
  $("#saved-list").replaceChildren(...saved.map((inst) => institutionCard(inst)));
}

function renderAdvisor() {
  const hasProfile = PROFILE_KEYS.some((key) => state.profile[key]);
  $("#advisor-empty").hidden = hasProfile;
  $("#advisor-content").hidden = !hasProfile;
  if (!hasProfile) return;

  const form = $("#advisor-filters");
  const { category, region } = form.elements;
  const previousRegion = region.value;
  const regions = Data.listRegions(institutions, category.value);
  region.replaceChildren(new Option(t("Все регионы"), ""), ...regions.map((value) => new Option(value, value)));
  region.value = regions.includes(previousRegion) ? previousRegion : "";
  const status = $("#advisor-status");
  const waiting = category.value === "lyceum" && catalogLoad !== "loaded";
  if (waiting) {
    status.hidden = false;
    status.textContent = t(catalogLoad === "error" ? "Не удалось загрузить каталог" : "Загружаем каталог…");
    $("#advisor-results").replaceChildren();
    return;
  }

  const matches = Data.filterInstitutions(institutions, { category: category.value, region: region.value })
    .flatMap((inst) => inst.programs.map((base) => {
      const program = programFor(base.id, cyclesFor(base)[0]);
      const results = evaluate(program, state.profile);
      return { inst, program, done: results.filter(({ status }) => status === "done").length,
        needed: results.filter(({ status }) => status === "needed").length };
    }));
  matches.sort((left, right) => right.done - left.done || left.needed - right.needed);
  const top = new Map();
  for (const match of matches) {
    if (!top.has(match.inst.id)) top.set(match.inst.id, match);
    if (top.size === 3) break;
  }
  status.hidden = top.size > 0;
  status.textContent = t("Ничего не найдено");
  $("#advisor-results").replaceChildren(...Array.from(top.values(), (match) => institutionCard(match.inst, match)));
}

function browseCatalog(category, query = "") {
  const form = $("#catalog-filters");
  const option = Array.from(form.elements.category).find((input) => input.value === category);
  if (option) option.checked = true;
  form.elements.region.value = "";
  form.elements.query.value = query;
  go("catalog");
}

function loadCatalog() {
  catalogLoad = "loading";
  renderCatalog();
  catalogReady = Data.loadCatalog()
    .then((result) => {
      catalogResult = result;
      catalogLoad = "loaded";
      cycleCache.clear();
    })
    .catch(() => { catalogLoad = "error"; })
    .finally(() => {
      if (currentRoute() === "profile") return;
      render();
    });
}

/* ---------- профиль ---------- */
function renderProfile() {
  const form = $("#profile-form");
  for (const key of PROFILE_KEYS) form.elements[key].value = state.profile[key] || "";
  $("#profile-error").hidden = !storageBlocked;
  renderAchievements();
}

function renderAchievements() {
  $("#achievement-empty").hidden = state.achievements.length > 0;
  $("#achievement-list").replaceChildren(...state.achievements.map(({ title, subject, year }, index) => {
    const row = document.createElement("li");
    const label = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = title;
    const detail = document.createElement("small");
    detail.textContent = [subject, year].filter(Boolean).join(" · ");
    label.append(name, detail);
    const remove = document.createElement("button");
    remove.className = "button button-secondary";
    remove.type = "button";
    remove.dataset.action = "remove-achievement";
    remove.dataset.index = index;
    remove.textContent = t("Удалить");
    row.append(label, remove);
    return row;
  }));
}

function filterResources(section) {
  const kind = $('[data-action="resource-filter"][aria-pressed="true"]', section).dataset.kind;
  const query = $("#course-search", section)?.value.trim().toLowerCase() || "";
  let matches = 0;
  for (const card of $$(".resource-card", section)) {
    card.hidden = (kind !== "all" && kind !== card.dataset.kind) || !card.textContent.toLowerCase().includes(query);
    if (!card.hidden) ++matches;
  }
  const empty = $("#course-empty", section);
  if (empty) empty.hidden = matches > 0;
}

function renderCourses() {
  filterResources($("#courses"));
  const draft = state.courseDraft;
  $("#course-drafts").hidden = !draft;
  $("#course-draft-preview").textContent = draft
    ? draft.title + " · " + t(COURSE_TOPICS[draft.subject]) + " · "
      + new Intl.NumberFormat(state.language === "uz" ? "uz-UZ" : "ru-RU", {
        style: "currency", currency: "UZS", maximumFractionDigits: 0
      }).format(draft.price)
    : "";
}

function openCourseDraft() {
  const form = $("#course-draft-form");
  form.reset();
  const draft = state.courseDraft;
  if (draft) {
    for (const name of ["title", "subject", "price"]) form.elements[name].value = draft[name];
  }
  $("#course-draft-dialog").showModal();
}

/* ---------- пробные тесты (practice.js) ---------- */
let practice = null;        // { testId, answers: { [questionId]: index }, startedAt, timer, result }
let practiceFocus = "";     // тест, к карточке которого нужно прокрутить список

const loc = (value) => Practice.localize(value, state.language);
const number = (value) => new Intl.NumberFormat(state.language === "uz" ? "uz-UZ" : "ru-RU", { maximumFractionDigits: 1 }).format(value);

function formatClock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = (n) => String(n).padStart(2, "0");
  return pad(Math.floor(total / 60)) + ":" + pad(total % 60);
}

function practiceBadge(test) {
  const o = test.official;
  return t("{q} вопросов · {max} баллов", { q: o.questions, max: o.maxScore });
}

function confidenceBadge(confidence) {
  return el("span", { className: "badge practice-confidence", text: t(CONFIDENCE_LABEL[confidence]) });
}

function practiceCard(test) {
  const card = el("article", { className: "panel practice-card", id: "practice-card-" + test.id });
  const head = el("div", { className: "practice-card-head" },
    el("span", { className: "icon icon-tile " + test.tone, text: test.icon, ariaHidden: "true" }),
    el("span", { className: "badge", text: practiceBadge(test) }));
  const facts = el("dl", { className: "deadline-list practice-facts" });
  for (const fact of test.official.facts) {
    facts.append(el("div", {}, el("dt", { text: loc(fact.label) }),
      el("dd", {}, el("span", { text: loc(fact.value) }), ...(fact.confidence ? [" ", confidenceBadge(fact.confidence)] : []))));
  }
  const sources = el("ul", { className: "practice-sources" });
  for (const source of test.sources) {
    const link = el("a", { className: "source-link", text: loc(source.label), href: source.url, target: "_blank", rel: "noopener noreferrer" });
    sources.append(el("li", {}, link, " · ", el("small", { text: t(CONFIDENCE_LABEL[source.confidence]) })));
  }
  const last = state.practice[test.id];
  const lastLine = el("p", { className: "practice-last" });
  if (last) {
    lastLine.textContent = t("Последний результат: {c} из {n} ({p}%), лучший — {b}%", { c: last.correct, n: last.total, p: last.percent, b: last.best })
      + (last.estimate !== null && test.official.maxScore ? " · " + t("≈ {e} из {max} баллов", { e: number(last.estimate), max: test.official.maxScore }) : "");
  } else lastLine.hidden = true;
  const start = el("button", { type: "button", className: "button button-primary",
    text: t(last ? "Пройти ещё раз ({n} вопросов)" : "Начать тест ({n} вопросов)", { n: Practice.questionCount(test) }) });
  start.dataset.action = "practice-start";
  start.dataset.test = test.id;
  card.append(head, el("h2", { text: loc(test.title) }), el("p", { text: loc(test.audience) }),
    el("h3", { text: t("Формат реального экзамена") }), facts,
    el("p", { className: "practice-note", text: loc(test.sampleNote) }),
    el("h3", { text: t("Источники") }), sources, lastLine, start);
  return card;
}

function renderPracticeList() {
  $("#practice-list").replaceChildren(...Practice.TESTS.map(practiceCard));
}

function blockMeta(block) {
  const parts = [t("{n} вопросов здесь", { n: block.questions.length }), t("на экзамене {n}", { n: block.officialQuestions })];
  if (block.weight) parts.push(t("{w} балла за вопрос", { w: number(block.weight) }));
  return parts.join(" · ");
}

function renderPracticeRunner(test) {
  const runner = $("#practice-runner");
  const back = el("button", { type: "button", className: "button button-secondary" },
    el("span", { className: "icon", text: "arrow_back", ariaHidden: "true" }), el("span", { text: t("Все тесты") }));
  back.dataset.action = "practice-exit";
  const timer = el("span", { id: "practice-timer", className: "practice-timer" },
    el("span", { className: "icon", text: "timer", ariaHidden: "true" }), el("span", { id: "practice-clock" }));
  const progress = el("span", { id: "practice-progress", className: "badge" });
  const bar = el("div", { className: "practice-bar" }, back, el("strong", { text: loc(test.title) }), timer, progress);
  const intro = el("p", { className: "notice practice-intro", text: t("Вопросы составлены Qadam для тренировки, это не официальные задания.")
    + (test.recommendedMinutes ? " " + t("Рекомендуемое время: {m} мин (как на реальном тесте: {real} мин на {q} вопросов).", { m: test.recommendedMinutes, real: test.official.minutes, q: test.official.questions }) : "") });

  const form = el("form", { id: "practice-form", className: "content-stack" });
  let counter = 0;
  const shownPassages = new Set();
  for (const block of test.blocks) {
    const section = el("section", { className: "panel practice-block" });
    section.append(el("h2", { text: loc(block.title) }), el("p", { className: "practice-block-meta", text: blockMeta(block) }));
    for (const question of block.questions) {
      if (question.passage && !shownPassages.has(question.passage)) {
        shownPassages.add(question.passage);
        section.append(el("blockquote", { className: "practice-passage", lang: "en" },
          el("strong", { text: t("Прочитайте текст и ответьте на вопросы.") }), el("p", { text: Practice.PASSAGES[question.passage] })));
      }
      const fieldset = el("fieldset", { className: "practice-question" });
      fieldset.append(el("legend", { text: ++counter + ". " + loc(question.q) }));
      question.options.forEach((option, index) => {
        const input = el("input", { type: "radio", name: question.id, value: String(index) });
        input.checked = practice.answers[question.id] === index;
        fieldset.append(el("label", { className: "practice-option" }, input,
          el("span", { className: "practice-letter", text: "ABCD"[index] }), el("span", { text: loc(option) })));
      });
      section.append(fieldset);
    }
    form.append(section);
  }
  form.append(el("div", { className: "actions" }, el("button", { type: "submit", className: "button button-primary", text: t("Завершить и проверить") })));
  runner.replaceChildren(bar, intro, form);
  updatePracticeProgress();
  tickPractice();
}

function updatePracticeProgress() {
  const test = practice && Practice.findTest(practice.testId);
  const badge = $("#practice-progress");
  if (!test || !badge) return;
  const answered = Object.keys(practice.answers).length;
  badge.textContent = t("Отвечено {a} из {n}", { a: answered, n: Practice.questionCount(test) });
}

function tickPractice() {
  const clock = $("#practice-clock");
  if (clock && practice && !practice.result) clock.textContent = formatClock(Date.now() - practice.startedAt);
}

function startPractice(testId) {
  const test = Practice.findTest(testId);
  if (!test) return;
  stopPractice();
  practice = { testId, answers: {}, startedAt: Date.now(), timer: setInterval(tickPractice, 1000), result: null };
  renderTests();
  window.scrollTo(0, 0);
  $("#practice-form legend")?.closest("fieldset")?.querySelector("input")?.focus({ preventScroll: true });
}

function stopPractice() {
  if (practice?.timer) clearInterval(practice.timer);
  practice = null;
}

function finishPractice() {
  if (!practice || practice.result) return;
  clearInterval(practice.timer);
  const result = Practice.score(practice.testId, practice.answers);
  result.elapsed = Date.now() - practice.startedAt;
  practice.result = result;
  const previous = state.practice[practice.testId];
  const takenAt = new Date().toISOString();
  state.practice[practice.testId] = { date: takenAt, correct: result.correct, total: result.total,
    percent: result.percent, estimate: result.estimate, best: Math.max(result.percent, previous?.best || 0) };
  recordPracticeResult(practiceHistoryEntry(Practice.findTest(practice.testId), result, takenAt));
  if (save()) announce(t("Результат сохранён в этом браузере"));
  renderTests();
  window.scrollTo(0, 0);
  $("#practice-result h2")?.focus({ preventScroll: true });
}

function renderPracticeResult(test) {
  const r = practice.result;
  const summary = el("section", { className: "advisor-summary practice-summary" });
  const heading = el("h2", { tabIndex: -1, text: t("{c} из {n} верно ({p}%)", { c: r.correct, n: r.total, p: r.percent }) });
  const lines = [el("p", { text: loc(test.title) + " · " + t("время: {time}", { time: formatClock(r.elapsed) }) })];
  if (r.estimate !== null) {
    lines.push(el("p", { className: "practice-estimate", text: t("Ориентир по шкале реального теста: ≈ {e} из {max} баллов", { e: number(r.estimate), max: r.maxScore }) }));
  }
  summary.append(el("div", {}, heading, ...lines));

  const table = el("ul", { className: "item-list practice-breakdown" });
  test.blocks.forEach((block, i) => {
    const b = r.blocks[i];
    const detail = b.officialMax !== undefined
      ? t("≈ {e} из {max} баллов на экзамене", { e: number(b.estimate), max: number(b.officialMax) })
      : t("≈ {k} из {n} верных на экзамене", { k: b.estimatedCorrect, n: b.officialQuestions });
    table.append(el("li", { className: "item-row" }, el("strong", { text: loc(block.title) }),
      el("span", { text: t("{c} из {n}", { c: b.correct, n: b.total }) + " · " + detail })));
  });
  const method = el("p", { className: "practice-note", text: r.estimate !== null
    ? t("Как считаем: доля верных ответов в каждом блоке × максимальный балл блока на реальном тесте. Это ориентир, а не прогноз результата.")
    : t("Баллы за вопрос официально не опубликованы, поэтому показываем долю верных ответов по каждому предмету.") });
  const breakdown = el("section", { className: "panel" }, el("h2", { text: t("Результат по блокам") }), table, method);

  const review = el("section", { className: "panel" }, el("h2", { text: t("Разбор ответов") }));
  const list = el("ol", { className: "practice-review" });
  for (const block of test.blocks) {
    for (const q of block.questions) {
      const given = practice.answers[q.id];
      const ok = given === q.answer;
      const item = el("li", { className: "practice-review-item" });
      item.dataset.status = ok ? "done" : "needed";
      item.append(el("p", { className: "practice-review-q", text: loc(q.q) }),
        el("p", {}, el("span", { className: "badge " + (ok ? "tone-lime" : "tone-coral"), text: t(ok ? "Верно" : given === undefined ? "Нет ответа" : "Неверно") }),
          " ", el("span", { text: given === undefined ? "" : t("Ваш ответ: {a}", { a: "ABCD"[given] + ") " + loc(q.options[given]) }) })),
        el("p", { text: t("Правильный ответ: {a}", { a: "ABCD"[q.answer] + ") " + loc(q.options[q.answer]) }) }),
        el("p", { className: "practice-note", text: loc(q.why) }));
      list.append(item);
    }
  }
  review.append(list);

  const again = el("button", { type: "button", className: "button button-primary" },
    el("span", { className: "icon", text: "replay", ariaHidden: "true" }), el("span", { text: t("Пройти ещё раз") }));
  again.dataset.action = "practice-start";
  again.dataset.test = test.id;
  const back = el("button", { type: "button", className: "button button-secondary" },
    el("span", { className: "icon", text: "arrow_back", ariaHidden: "true" }), el("span", { text: t("Все тесты") }));
  back.dataset.action = "practice-exit";
  $("#practice-result").replaceChildren(summary, breakdown, review, el("div", { className: "actions" }, again, back));
}

function renderTests() {
  const test = practice && Practice.findTest(practice.testId);
  $("#practice-list").hidden = !!test;
  $("#practice-runner").hidden = !test || !!practice.result;
  $("#practice-result").hidden = !test || !practice.result;
  $("#tests .page-heading").hidden = !!test;
  if (!test || practice.result) $("#practice-runner").replaceChildren();
  if (!test) $("#practice-result").replaceChildren();
  if (!test) {
    renderPracticeList();
    if (practiceFocus) {
      const focus = practiceFocus;
      practiceFocus = "";
      requestAnimationFrame(() => {
        const card = $("#practice-card-" + focus);
        card?.scrollIntoView({ block: "start" });
        card?.querySelector('[data-action="practice-start"]')?.focus({ preventScroll: true });
      });
    }
  } else if (practice.result) renderPracticeResult(test);
  else renderPracticeRunner(test);
}

/* ---------- ИИ-помощник (ai.js, docs/07_AI_CONTRACT.md) ----------
 * Разбор результатов (§2) считается в браузере и работает всегда. Чат, тест от ИИ и «Разбор от ИИ» —
 * только когда сервер ответил GET /api/ai/status → enabled:true. Текст ИИ выводится только через textContent.
 * История чата живёт в памяти вкладки (в localStorage не пишется).
 */
const AiLib = window.QadamAI || null;
const AiClient = AiLib ? AiLib.createClient({}) : null;
const AI_TRACKS = { university: "Университет", lyceum: "Лицей", presidential: "Президентская школа" };
const AI_SUBJECTS = {
  university: ["Математика", "Английский язык", "Родной язык", "История Узбекистана", "Физика", "Биология"],
  lyceum: ["Математика", "Физика", "Родной язык", "Английский язык", "Логика"],
  presidential: ["Математика", "Английский язык", "Логика"]
};
const AI_DIFFICULTY = { easy: "Лёгкий", medium: "Средний", hard: "Сложный" };
const ai = {
  tab: "analytics",
  check: "idle",            // idle | checking | done
  state: "offline",         // enabled | disabled | unsupported | offline | error
  status: null,
  provider: "",
  contextOff: false,
  chat: [], chatBusy: false, chatError: null, draft: "",
  gen: { track: "lyceum", subject: "", count: "5", difficulty: "medium", lang: "" },
  genBusy: false, genError: null,
  run: null,                // { test, answers, startedAt, provider, model, result }
  analysis: null, analysisBusy: false, analysisError: null,
  pulledFor: ""
};

function icon(name, className = "") {
  const node = el("span", { className: "icon" + (className ? " " + className : ""), text: name });
  node.setAttribute("aria-hidden", "true");
  return node;
}
function aiEnabled() { return ai.state === "enabled" && !!AiClient; }
function aiHistory() { return AiLib ? AiLib.withLegacy(state.practiceHistory, state.practice) : []; }
function aiErrorText(info) { return t(info.text, info.values); }
function aiProviderLabel(id) {
  const provider = ai.status && ai.status.providers.find((p) => p.id === id);
  return provider ? provider.label : (id || "");
}

/** Результат пробного теста practice.js → запись истории (форма docs/07 §1). Названия — на исходном (русском) языке. */
function practiceHistoryEntry(test, result, takenAt) {
  if (!test || !result) return null;
  return {
    testId: test.id, title: Practice.localize(test.title, "ru"), track: test.id, percent: result.percent,
    correct: result.correct, total: result.total, takenAt,
    blocks: test.blocks.map((block, i) => ({ id: block.id, title: Practice.localize(block.title, "ru"),
      correct: result.blocks[i].correct, total: result.blocks[i].total }))
  };
}
/** В историю (≤ 200) и — если пользователь вошёл — на сервер. Ошибка сервера не мешает: копия остаётся в браузере. */
function recordPracticeResult(entry) {
  if (!AiLib || !entry) return;
  state.practiceHistory = AiLib.addResults(state.practiceHistory, entry);
  ai.analysis = null;
  if (AiClient && backendSeen && Backend.isOnline() && Backend.user()) AiClient.saveResult(entry).catch(() => {});
}
/** Вошли в аккаунт → подтянуть сохранённые на сервере попытки (один раз на аккаунт за сессию). */
function pullServerResults() {
  const uid = Backend.userId();
  if (!AiClient || !backendSeen || !uid || ai.pulledFor === uid) return;
  ai.pulledFor = uid;
  AiClient.listResults().then((list) => {
    if (!Array.isArray(list) || !list.length) return;
    const before = state.practiceHistory.length;
    state.practiceHistory = AiLib.addResults(state.practiceHistory, list);
    if (state.practiceHistory.length === before) return;
    save();
    if (currentRoute() === "ai" && ai.tab === "analytics" && !ai.analysisBusy) renderAiAnalytics();
  }).catch(() => { ai.pulledFor = ""; });
}

/** Выбранная в каталоге программа как контекст для ИИ (если пользователь не убрал её). */
function aiContext() {
  const program = selectedProgram();
  if (!program) return null;
  const inst = institutionById(program.institutionId);
  return { programId: program.id, cycle: program.admissionCycle, category: program.category,
    programName: t(program.name), institutionName: t(inst ? inst.name : program.institutionName || "") };
}
function aiTestTitle(testId, fallback) {
  const test = Practice && Practice.findTest(testId);
  if (test) return loc(test.title);
  if (testId.startsWith("ai-")) return t("Тест от ИИ: {subject}", { subject: fallback || "…" });
  return fallback || testId;
}
function aiBlockTitle(testId, blockId, fallback) {
  const test = Practice && Practice.findTest(testId);
  const block = test && test.blocks.find(({ id }) => id === blockId);
  return block ? loc(block.title) : (fallback || blockId);
}

/* ---- проверка доступности ИИ ---- */
function checkAi(force = false) {
  if (!AiClient) { ai.check = "done"; ai.state = "offline"; return; }
  if (ai.check === "checking" || (ai.check === "done" && !force)) return;
  ai.check = "checking";
  AiClient.status().then(({ state: aiState, status }) => {
    ai.check = "done";
    ai.state = aiState;
    ai.status = status;
    const configured = status ? status.providers.filter((p) => p.configured) : [];
    if (!configured.some((p) => p.id === ai.provider)) ai.provider = status ? status.defaultProvider : "";
    if (currentRoute() === "ai") renderAi({ keepFocus: true });
  });
}

/* ---- экран ---- */
function renderAi(options = {}) {
  if (!AiLib) {
    $("#ai-status").replaceChildren(el("p", { className: "notice notice-error", text: t("Не удалось загрузить модуль ИИ-помощника. Обновите страницу.") }));
    return;
  }
  const focusId = options.keepFocus && document.activeElement && $("#ai").contains(document.activeElement) ? document.activeElement.id : "";
  checkAi();
  pullServerResults();
  renderAiStatus();
  for (const tab of $$('[role="tab"]', $("#ai"))) {
    const selected = tab.dataset.tab === ai.tab;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
  for (const name of ["analytics", "chat", "test"]) {
    const panel = $("#ai-panel-" + name);
    panel.hidden = name !== ai.tab;
    if (name !== ai.tab) panel.replaceChildren();
  }
  if (ai.tab === "analytics") renderAiAnalytics();
  else if (ai.tab === "chat") renderAiChat();
  else renderAiTest();
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
}

function renderAiStatus() {
  const box = $("#ai-status");
  if (ai.check !== "done") {
    box.replaceChildren(el("p", { className: "ai-status-line" }, icon("progress_activity", "ai-spin"), el("span", { text: t("Проверяем, доступен ли ИИ…") })));
    return;
  }
  if (!aiEnabled()) {
    box.replaceChildren(aiUnavailableNotice(true));
    return;
  }
  const select = el("select", { id: "ai-provider", name: "provider" });
  for (const p of ai.status.providers) {
    const option = new Option(p.configured ? p.label : t("{label} — не настроен на сервере", { label: p.label }), p.id);
    option.disabled = !p.configured;
    select.append(option);
  }
  select.value = ai.provider;
  const current = ai.status.providers.find((p) => p.id === ai.provider);
  const field = el("label", { className: "field ai-provider" }, el("span", { text: t("Модель ИИ") }), select,
    el("small", { className: "ai-model", text: current && current.model ? t("модель: {model}", { model: current.model }) : "" }));
  const limits = ai.status.limits;
  const facts = el("div", { className: "ai-status-facts" },
    el("p", { className: "ai-status-line" }, icon("check_circle", "ai-ok"), el("strong", { text: t("ИИ подключён") })));
  if (limits.perHour) {
    facts.append(el("p", { className: "practice-note", text: t("До {n} запросов в час.", { n: limits.perHour })
      + (limits.signedIn || !backendSeen ? "" : " " + t("После входа в аккаунт лимит выше.")) }));
  }
  const missing = ai.status.providers.filter((p) => !p.configured);
  if (missing.length) facts.append(el("p", { className: "practice-note", text: t("Недоступно: {list} — на сервере нет ключа.", { list: missing.map((p) => p.label).join(", ") }) }));
  box.replaceChildren(el("div", { className: "panel ai-status-panel" }, facts, field));
}

/** Пояснение, почему ИИ недоступен (без ошибок и пустых страниц). */
function aiUnavailableNotice(compact) {
  const reasons = {
    offline: ["cloud_off", "ИИ-помощник работает, когда сайт запущен с сервером.", "Сейчас сайт открыт без сервера (статическая версия). Разбор результатов работает и без ИИ."],
    disabled: ["key_off", "ИИ не настроен на сервере.", "Администратор сервера ещё не добавил ключ OpenAI или Groq. Разбор результатов работает и без ИИ."],
    unsupported: ["extension_off", "На этом сервере ИИ-помощник ещё не подключён.", "Сервер работает, но модуль ИИ на нём не установлен. Разбор результатов работает и без ИИ."],
    error: ["error", "Не удалось узнать, доступен ли ИИ.", "Сервер ответил ошибкой. Попробуйте ещё раз чуть позже."]
  };
  const [iconName, title, detail] = reasons[ai.state] || reasons.offline;
  const box = el("div", { className: (compact ? "notice " : "panel state ") + "ai-unavailable" },
    icon(iconName), el("div", {}, el("p", { className: "state-title", text: t(title) }), el("p", { text: t(detail) })));
  const actions = el("div", { className: "actions" });
  if (ai.state === "error" || ai.state === "offline") {
    const retry = el("button", { type: "button", className: "button button-secondary", text: t("Проверить ещё раз") });
    retry.dataset.action = "ai-recheck";
    actions.append(retry);
  }
  if (!compact) {
    const toAnalytics = el("button", { type: "button", className: "button button-primary", text: t("Открыть разбор результатов") });
    toAnalytics.dataset.action = "ai-tab";
    toAnalytics.dataset.tab = "analytics";
    actions.append(toAnalytics);
  }
  if (actions.children.length) box.lastElementChild.append(actions);
  return box;
}

/* ---- разбор результатов ---- */
function aiMeter(share) {
  const bar = el("span", { className: "ai-meter" }, el("span", {}));
  bar.firstChild.style.width = Math.round(share * 100) + "%";
  bar.setAttribute("aria-hidden", "true");
  return bar;
}
function aiTrendBadge(test) {
  const info = AiLib.trendInfo(test);
  const label = {
    single: t("одна попытка"),
    up: t("рост на {n} п.п.", { n: info.delta }),
    down: t("снижение на {n} п.п.", { n: Math.abs(info.delta) }),
    flat: t("без изменений")
  }[info.kind];
  const badge = el("span", { className: "badge ai-trend" }, icon(info.icon), el("span", { text: label }));
  badge.dataset.trend = info.kind;
  return badge;
}
function aiBlockList(blocks, kind) {
  const list = el("ul", { className: "item-list ai-block-list" });
  for (const b of blocks) {
    const percent = Math.round(b.share * 100);
    const row = el("li", { className: "item-row ai-block-row" });
    row.dataset.kind = kind;
    row.append(
      el("div", { className: "ai-block-head" }, icon(kind === "weak" ? "priority_high" : "verified", "ai-block-icon"),
        el("strong", { text: aiBlockTitle(b.testId, b.blockId, b.title) }),
        el("span", { className: "ai-block-percent", text: percent + "%" })),
      aiMeter(b.share),
      el("small", { text: aiTestTitle(b.testId) + " · " + t("{c} из {n} верно за все попытки", { c: b.correct, n: b.total }) }));
    list.append(row);
  }
  return list;
}

function renderAiAnalytics() {
  const panel = $("#ai-panel-analytics");
  const history = aiHistory();
  const a = AiLib.analytics(history);
  if (!a.attempts) {
    const toTests = el("a", { className: "button button-primary", href: "#tests" }, icon("quiz"), el("span", { text: t("Перейти к пробным тестам") }));
    const box = el("div", { className: "panel state ai-empty" }, icon("insights", "icon-tile tone-lavender"),
      el("p", { className: "state-title", text: t("Пройдите пробный тест — здесь появится разбор") }),
      el("p", { text: t("Покажем средний и лучший результат, динамику по каждому тесту, слабые и сильные блоки.") }),
      el("div", { className: "actions" }, toTests));
    if (aiEnabled()) {
      const gen = el("button", { type: "button", className: "button button-secondary" }, icon("auto_awesome"), el("span", { text: t("Создать тест от ИИ") }));
      gen.dataset.action = "ai-tab";
      gen.dataset.tab = "test";
      box.lastElementChild.append(gen);
    }
    panel.replaceChildren(box);
    return;
  }
  const stat = (iconName, tone, value, label) => el("div", { className: "panel ai-stat" }, icon(iconName, "icon-tile " + tone),
    el("div", {}, el("strong", { text: value }), el("small", { text: label })));
  const stats = el("div", { className: "ai-stats" },
    stat("history", "tone-lavender", String(a.attempts), t("попыток")),
    stat("percent", "tone-lime", a.averagePercent + "%", t("средний результат")),
    stat("emoji_events", "tone-amber", a.bestPercent + "%", t("лучший результат")));

  const tests = el("ul", { className: "item-list" });
  for (const test of a.byTest) {
    tests.append(el("li", { className: "item-row ai-test-row" },
      el("div", {}, el("strong", { text: aiTestTitle(test.testId, test.title) }),
        el("small", { text: t("Попыток: {n} · первый {f}% · последний {l}% · лучший {b}%", { n: test.attempts, f: test.first, l: test.last, b: test.best }) })),
      aiTrendBadge(test)));
  }
  const byTest = el("section", { className: "panel" }, el("h2", { text: t("По тестам") }), tests);

  const hasBlocks = history.some((r) => r.blocks.length);
  const weak = el("section", { className: "panel ai-blocks-panel" }, el("h2", {}, icon("priority_high"), el("span", { text: t("Над чем поработать") })),
    a.weakBlocks.length ? aiBlockList(a.weakBlocks, "weak")
      : el("p", { text: t(hasBlocks ? "Слабых блоков нет: везде не меньше 60% верных ответов." : "Разбор по блокам появится после следующего прохождения теста.") }));
  const strong = el("section", { className: "panel ai-blocks-panel" }, el("h2", {}, icon("verified"), el("span", { text: t("Сильные стороны") })),
    a.strongBlocks.length ? aiBlockList(a.strongBlocks, "strong")
      : el("p", { text: t(hasBlocks ? "Пока нет блоков с результатом от 80%." : "Разбор по блокам появится после следующего прохождения теста.") }));
  const method = el("p", { className: "practice-note", text: t("Как считаем: доля верных ответов по блоку за все попытки. Меньше 60% — зона роста, от 80% — сильная сторона. Считается в браузере, без ИИ.") });

  panel.replaceChildren(stats, byTest, el("div", { className: "ai-blocks" }, weak, strong), method, aiAnalysisSection());
}

function aiAnalysisSection() {
  const section = el("section", { className: "panel ai-analysis", id: "ai-analysis" });
  section.append(el("h2", {}, icon("auto_awesome"), el("span", { text: t("Разбор от ИИ") })),
    el("p", { text: t("ИИ посмотрит последние попытки (до 50) и предложит план подготовки.") }));
  const ctx = aiContext();
  if (ctx && !ai.contextOff) section.append(el("p", { className: "ai-goal" }, icon("flag"), el("span", { text: t("Цель: {institution} · {program}", { institution: ctx.institutionName, program: ctx.programName }) })));
  const live = el("div", { className: "content-stack ai-analysis-result", id: "ai-analysis-result" });
  live.setAttribute("aria-live", "polite");
  if (!aiEnabled()) {
    section.append(el("p", { className: "notice ai-inline-note", text: ai.check === "done" ? t({
      disabled: "ИИ не настроен на сервере.", unsupported: "На этом сервере ИИ-помощник ещё не подключён.", error: "Не удалось узнать, доступен ли ИИ."
    }[ai.state] || "ИИ-помощник работает, когда сайт запущен с сервером.") + " " + t("Разбор выше считается без ИИ.") : t("Проверяем, доступен ли ИИ…") }));
    return section;
  }
  const button = el("button", { type: "button", id: "ai-analyze-button", className: "button button-primary" }, icon("auto_awesome"),
    el("span", { text: t(ai.analysis ? "Обновить разбор от ИИ" : "Получить разбор от ИИ") }));
  button.dataset.action = "ai-analyze";
  button.disabled = ai.analysisBusy;
  button.setAttribute("aria-busy", String(ai.analysisBusy));
  section.append(el("div", { className: "actions" }, button), live);
  paintAiAnalysis(live);
  return section;
}

function paintAiAnalysis(live = $("#ai-analysis-result")) {
  if (!live) return;
  const parts = [];
  if (ai.analysisBusy) parts.push(el("p", { className: "ai-status-line" }, icon("progress_activity", "ai-spin"), el("span", { text: t("ИИ разбирает ваши результаты…") })));
  else if (ai.analysisError) {
    const error = el("p", { className: "notice notice-error", text: aiErrorText(ai.analysisError) });
    error.setAttribute("role", "alert");
    parts.push(error);
  } else if (ai.analysis) {
    const r = ai.analysis;
    if (r.summary) parts.push(el("div", { className: "ai-card ai-card-summary" }, el("h3", { text: t("Итог") }), el("p", { className: "ai-text", text: r.summary })));
    const list = (title, items, iconName) => el("div", { className: "ai-card" }, el("h3", {}, icon(iconName), el("span", { text: title })),
      items.length ? el("ul", {}, ...items.map((item) => el("li", { className: "ai-text", text: item }))) : el("p", { text: "—" }));
    parts.push(el("div", { className: "ai-cards" }, list(t("Сильные стороны"), r.strengths, "verified"), list(t("Над чем поработать"), r.weaknesses, "priority_high")));
    if (r.plan.length) {
      const steps = el("ol", { className: "ai-plan" });
      for (const step of r.plan) steps.append(el("li", {}, el("strong", { className: "ai-text", text: step.step }), step.why ? el("p", { className: "ai-text", text: step.why }) : ""));
      parts.push(el("div", { className: "ai-card" }, el("h3", {}, icon("checklist"), el("span", { text: t("План действий") })), steps));
    }
    parts.push(aiDisclaimer(r.provider, r.model));
  }
  live.replaceChildren(...parts);
  const button = $("#ai-analyze-button");
  if (button) { button.disabled = ai.analysisBusy; button.setAttribute("aria-busy", String(ai.analysisBusy)); }
}

function aiDisclaimer(provider, model) {
  const meta = [aiProviderLabel(provider), model].filter(Boolean).join(" · ");
  return el("p", { className: "ai-disclaimer" }, icon("info"), el("span", { text: t(AiLib.DISCLAIMER) + (meta ? " (" + meta + ")" : "") }));
}

async function runAiAnalysis() {
  if (!aiEnabled() || ai.analysisBusy) return;
  const history = aiHistory();
  if (!history.length) return;
  const ctx = ai.contextOff ? null : aiContext();
  ai.analysisBusy = true;
  ai.analysisError = null;
  paintAiAnalysis();
  try {
    const data = await AiClient.analyze(AiLib.analyzePayload(history, { goal: ctx && { programId: ctx.programId, cycle: ctx.cycle }, lang: state.language, provider: ai.provider }));
    const clean = AiLib.cleanAnalysis(data);
    if (!clean) throw new AiLib.AiError(502, "ai_bad_output", "");
    ai.analysis = clean;
  } catch (err) {
    ai.analysisError = AiLib.errorMessage(err);
  }
  ai.analysisBusy = false;
  paintAiAnalysis();
  const live = $("#ai-analysis-result");
  if (ai.analysis && !ai.analysisError && live) live.firstElementChild?.scrollIntoView({ block: "nearest" });
}

/* ---- вопросы (чат) ---- */
function aiMessageNode(message) {
  const mine = message.role === "user";
  const node = el("div", { className: "ai-msg " + (mine ? "ai-msg-user" : "ai-msg-ai") });
  node.append(el("span", { className: "sr-only", text: t(mine ? "Вы:" : "ИИ:") }), el("p", { className: "ai-text", text: message.content }));
  if (!mine) {
    const ctx = message.context;
    if (ctx && (ctx.programName || ctx.institutionName)) {
      node.append(el("small", { className: "ai-msg-context", text: t("С учётом программы: {name}", { name: [ctx.institutionName, ctx.programName].filter(Boolean).map((v) => t(v)).join(" · ") }) }));
    }
    node.append(aiDisclaimer(message.provider, message.model));
  }
  return node;
}
function aiPendingNode() {
  return el("div", { className: "ai-msg ai-msg-ai ai-msg-pending", id: "ai-pending" }, icon("progress_activity", "ai-spin"), el("span", { text: t("ИИ готовит ответ…") }));
}

function renderAiChat() {
  const panel = $("#ai-panel-chat");
  if (!aiEnabled()) { panel.replaceChildren(ai.check === "done" ? aiUnavailableNotice(false) : el("p", { className: "state", text: t("Проверяем, доступен ли ИИ…") })); return; }
  const head = el("div", { className: "section-bar" }, el("div", {}, el("h2", { text: t("Вопросы о поступлении") }),
    el("p", { text: t("Спросите о документах, сроках, тестах или своих шансах. Квоты и требования ИИ берёт из каталога Qadam.") })));
  if (ai.chat.length) {
    const clear = el("button", { type: "button", className: "button button-secondary" }, icon("delete_sweep"), el("span", { text: t("Очистить чат") }));
    clear.dataset.action = "ai-chat-clear";
    clear.disabled = ai.chatBusy;
    head.append(clear);
  }

  const ctxRow = el("div", { className: "ai-context", id: "ai-context" });
  const ctx = aiContext();
  if (ctx && !ai.contextOff) {
    const remove = el("button", { type: "button", className: "icon-button ai-chip-remove" }, icon("close"));
    remove.dataset.action = "ai-context-off";
    remove.setAttribute("aria-label", t("Убрать контекст программы"));
    ctxRow.append(el("span", { className: "ai-chip ai-chip-context" }, icon("school"),
      el("span", { text: t("Контекст: {institution} · {program}", { institution: ctx.institutionName, program: ctx.programName }) }), remove));
  } else if (ctx) {
    const add = el("button", { type: "button", className: "button button-secondary" }, icon("add"), el("span", { text: t("Учитывать выбранную программу") }));
    add.dataset.action = "ai-context-on";
    ctxRow.append(add);
  } else {
    ctxRow.append(el("p", { className: "practice-note" }, el("span", { text: t("Выберите программу в каталоге — ИИ учтёт её требования и сроки.") + " " }),
      el("a", { className: "source-link", href: "#catalog", text: t("Открыть каталог") })));
  }

  const log = el("div", { id: "ai-log", className: "ai-log" });
  log.setAttribute("role", "log");
  log.setAttribute("aria-live", "polite");
  log.setAttribute("aria-label", t("Переписка с ИИ"));
  if (!ai.chat.length) log.append(el("p", { className: "ai-log-empty", text: t("Здесь появятся ваши вопросы и ответы ИИ.") }));
  log.append(...ai.chat.map(aiMessageNode));
  if (ai.chatBusy) log.append(aiPendingNode());

  const weak = AiLib.analytics(aiHistory()).weakBlocks[0];
  const chips = el("div", { className: "ai-chips", id: "ai-chips" });
  chips.setAttribute("role", "group");
  chips.setAttribute("aria-label", t("Готовые вопросы"));
  for (const s of AiLib.suggestions({ category: ctx && !ai.contextOff ? ctx.category : "", programName: ctx && !ai.contextOff ? ctx.programName : "",
    weakBlock: weak ? aiBlockTitle(weak.testId, weak.blockId, weak.title) : "" })) {
    const label = t(s.text, s.values || {});
    const chip = el("button", { type: "button", className: "ai-chip ai-chip-question", text: label });
    chip.dataset.action = "ai-ask";
    chip.dataset.text = label;
    chip.disabled = ai.chatBusy;
    chips.append(chip);
  }

  const error = el("div", { id: "ai-chat-error" });
  paintAiChatError(error);

  const input = el("textarea", { id: "ai-chat-input", name: "message", rows: 3, maxLength: AiLib.MESSAGE_LIMIT, value: ai.draft,
    placeholder: t("Например: какие документы нужны в лицей?") });
  input.setAttribute("aria-describedby", "ai-chat-hint");
  const send = el("button", { type: "submit", id: "ai-chat-send", className: "button button-primary" }, icon("send"), el("span", { text: t("Отправить") }));
  send.disabled = ai.chatBusy;
  send.setAttribute("aria-busy", String(ai.chatBusy));
  const form = el("form", { id: "ai-chat-form", className: "ai-chat-form" },
    el("label", { className: "field", htmlFor: "ai-chat-input" }, el("span", { text: t("Ваш вопрос") }), input),
    el("div", { className: "ai-chat-actions" }, el("small", { id: "ai-chat-hint", className: "practice-note", text: t("Enter — отправить, Shift+Enter — новая строка. До 2000 символов.") }), send));
  panel.replaceChildren(el("section", { className: "panel ai-chat" }, head, ctxRow, log, chips, error, form));
  log.scrollTop = log.scrollHeight;
}

function paintAiChatError(box = $("#ai-chat-error")) {
  if (!box) return;
  if (!ai.chatError) { box.replaceChildren(); return; }
  const note = el("div", { className: "notice notice-error ai-chat-error" }, el("span", { text: aiErrorText(ai.chatError) }));
  note.setAttribute("role", "alert");
  if (ai.chatError.retry) {
    const retry = el("button", { type: "button", className: "button button-secondary" }, icon("refresh"), el("span", { text: t("Повторить") }));
    retry.dataset.action = "ai-chat-retry";
    note.append(retry);
  }
  box.replaceChildren(note);
}

function setAiChatBusy(busy) {
  ai.chatBusy = busy;
  const send = $("#ai-chat-send");
  if (send) { send.disabled = busy; send.setAttribute("aria-busy", String(busy)); }
  for (const chip of $$("#ai-chips button")) chip.disabled = busy;
  const log = $("#ai-log");
  if (log) {
    $("#ai-pending")?.remove();
    if (busy) log.append(aiPendingNode());
    log.scrollTop = log.scrollHeight;
  }
}

async function sendAiChat(text, retry = false) {
  if (!aiEnabled() || ai.chatBusy) return;
  if (!retry) {
    const content = String(text || "").trim().slice(0, AiLib.MESSAGE_LIMIT);
    if (!content) return;
    ai.chat.push({ role: "user", content });
    ai.draft = "";
    const input = $("#ai-chat-input");
    if (input) input.value = "";
    const log = $("#ai-log");
    if (log) { log.querySelector(".ai-log-empty")?.remove(); log.append(aiMessageNode(ai.chat[ai.chat.length - 1])); }
  }
  ai.chatError = null;
  paintAiChatError();
  setAiChatBusy(true);
  ensureAiClearButton();
  const ctx = ai.contextOff ? null : aiContext();
  let reply = null;
  try {
    const data = await AiClient.chat(AiLib.chatPayload(ai.chat, { lang: state.language, provider: ai.provider, programId: ctx && ctx.programId, cycle: ctx && ctx.cycle }));
    if (!data || typeof data.reply !== "string" || !data.reply.trim()) throw new AiLib.AiError(502, "ai_bad_output", "");
    reply = { role: "assistant", content: data.reply.trim(), provider: data.provider, model: data.model,
      context: data.context && typeof data.context === "object" ? { programName: String(data.context.programName || ""), institutionName: String(data.context.institutionName || "") } : null };
    ai.chat.push(reply);
  } catch (err) {
    ai.chatError = AiLib.errorMessage(err);
  }
  setAiChatBusy(false);
  if (reply) $("#ai-log")?.append(aiMessageNode(reply));
  paintAiChatError();
  const log = $("#ai-log");
  if (log) log.scrollTop = log.scrollHeight;
  ensureAiClearButton();
}
/** Кнопка «Очистить чат» появляется после первого сообщения (без перерисовки ленты — иначе её заново зачитает экранный диктор). */
function ensureAiClearButton() {
  const bar = $("#ai-panel-chat .ai-chat > .section-bar");
  if (!bar) return;
  let clear = $('[data-action="ai-chat-clear"]', bar);
  if (!clear && ai.chat.length) {
    clear = el("button", { type: "button", className: "button button-secondary" }, icon("delete_sweep"), el("span", { text: t("Очистить чат") }));
    clear.dataset.action = "ai-chat-clear";
    bar.append(clear);
  }
  if (clear) clear.disabled = ai.chatBusy;
}

/* ---- тест от ИИ ---- */
function renderAiTest() {
  const panel = $("#ai-panel-test");
  if (ai.run) { ai.run.result ? renderAiRunResult(panel) : renderAiRunner(panel); return; }
  if (!aiEnabled()) { panel.replaceChildren(ai.check === "done" ? aiUnavailableNotice(false) : el("p", { className: "state", text: t("Проверяем, доступен ли ИИ…") })); return; }
  const g = ai.gen;
  if (!g.lang) g.lang = state.language;
  const tracks = el("fieldset", { className: "categories ai-tracks" }, el("legend", { className: "ai-legend", text: t("Направление") }));
  for (const [value, label] of Object.entries(AI_TRACKS)) {
    const input = el("input", { type: "radio", name: "track", value, checked: g.track === value });
    tracks.append(el("label", { className: "category" }, input, el("span", {}, el("strong", { text: t(label) }))));
  }
  const datalist = el("datalist", { id: "ai-subject-list" }, ...AI_SUBJECTS[g.track].map((s) => el("option", { value: t(s) })));
  const subject = el("input", { id: "ai-subject", name: "subject", type: "text", maxLength: 80, required: true, value: g.subject, autocomplete: "off",
    placeholder: t("Например, Математика") });
  subject.setAttribute("list", "ai-subject-list");
  const subjectChips = el("div", { className: "ai-chips" });
  subjectChips.setAttribute("role", "group");
  subjectChips.setAttribute("aria-label", t("Популярные предметы"));
  for (const s of AI_SUBJECTS[g.track]) {
    const chip = el("button", { type: "button", className: "ai-chip ai-chip-question", text: t(s) });
    chip.dataset.action = "ai-subject";
    chip.dataset.value = t(s);
    chip.setAttribute("aria-pressed", String(g.subject === t(s)));
    subjectChips.append(chip);
  }
  const select = (name, label, options, value) => {
    const node = el("select", { id: "ai-gen-" + name, name });
    for (const [v, text] of options) node.append(new Option(text, v));
    node.value = value;
    return el("label", { className: "field", htmlFor: "ai-gen-" + name }, el("span", { text: label }), node);
  };
  const counts = [3, 4, 5, 6, 7, 8, 9, 10].map((n) => [String(n), String(n)]);
  const error = el("p", { id: "ai-gen-error", className: "notice notice-error", hidden: !ai.genError, text: ai.genError ? aiErrorText(ai.genError) : "" });
  error.setAttribute("role", "alert");
  const submit = el("button", { type: "submit", id: "ai-gen-submit", className: "button button-primary" }, icon(ai.genBusy ? "progress_activity" : "auto_awesome", ai.genBusy ? "ai-spin" : ""),
    el("span", { text: t(ai.genBusy ? "ИИ составляет тест…" : "Создать тест") }));
  submit.disabled = ai.genBusy;
  submit.setAttribute("aria-busy", String(ai.genBusy));
  const status = el("p", { id: "ai-gen-status", className: "practice-note", text: ai.genBusy ? t("Обычно это занимает 10–30 секунд.") : "" });
  status.setAttribute("role", "status");
  const form = el("form", { id: "ai-gen-form", className: "panel ai-gen-form" },
    el("h2", { text: t("Тест от ИИ") }),
    el("p", { text: t("ИИ составит тренировочные вопросы с пояснениями. Это не официальные задания: проверяйте важное по источникам.") }),
    tracks,
    el("label", { className: "field", htmlFor: "ai-subject" }, el("span", { text: t("Предмет") }), subject), datalist, subjectChips,
    el("div", { className: "ai-gen-grid" },
      select("count", t("Количество вопросов"), counts, g.count),
      select("difficulty", t("Сложность"), Object.entries(AI_DIFFICULTY).map(([v, l]) => [v, t(l)]), g.difficulty),
      select("lang", t("Язык вопросов"), [["ru", "Русский"], ["uz", "Oʻzbekcha"]], g.lang)),
    error, el("div", { className: "actions" }, submit), status);
  if (g.track === "presidential") form.insertBefore(el("p", { className: "notice ai-inline-note", text: t("Встроенного теста для Президентских школ нет — тест от ИИ поможет потренироваться в математике и английском.") }), error);
  panel.replaceChildren(form);
}

async function generateAiTest() {
  if (!aiEnabled() || ai.genBusy) return;
  const body = AiLib.generatePayload({ ...ai.gen, provider: ai.provider });
  if (body.error) {
    ai.genError = { text: "Укажите предмет, например «Математика».", values: {} };
    renderAiTest();
    $("#ai-subject")?.focus();
    return;
  }
  ai.genBusy = true;
  ai.genError = null;
  renderAiTest();
  $("#ai-gen-submit")?.focus({ preventScroll: true });
  let run = null;
  try {
    const data = await AiClient.generate(body);
    const test = AiLib.cleanAiTest(data && data.test);
    if (!test) throw new AiLib.AiError(502, "ai_bad_output", "");
    if (!test.track) test.track = body.track;
    if (!test.subject) test.subject = body.subject;
    run = { test, answers: {}, startedAt: Date.now(), provider: data.provider, model: data.model, result: null };
  } catch (err) {
    ai.genError = AiLib.errorMessage(err);
  }
  ai.genBusy = false;
  ai.run = run;
  if (currentRoute() !== "ai" || ai.tab !== "test") return;
  renderAiTest();
  if (run) { window.scrollTo(0, 0); $("#ai-run-form input")?.focus({ preventScroll: true }); }
}

function renderAiRunner(panel) {
  const { test } = ai.run;
  const back = el("button", { type: "button", className: "button button-secondary" }, icon("arrow_back"), el("span", { text: t("К настройкам теста") }));
  back.dataset.action = "ai-run-exit";
  const progress = el("span", { id: "ai-run-progress", className: "badge" });
  const bar = el("div", { className: "practice-bar" }, back, el("strong", { text: test.title }), progress);
  const meta = [aiProviderLabel(ai.run.provider), ai.run.model].filter(Boolean).join(" · ");
  const intro = el("p", { className: "notice practice-intro", text: t("Вопросы составил ИИ{meta}. Возможны ошибки — это тренировка, а не официальные задания.", { meta: meta ? " (" + meta + ")" : "" }) });
  const section = el("section", { className: "panel practice-block", lang: test.lang });
  section.append(el("h2", { text: test.subject || test.title }),
    el("p", { className: "practice-block-meta", text: [t(AI_TRACKS[test.track] || ""), t(AI_DIFFICULTY[test.difficulty] || ""), t("{n} вопросов", { n: test.questions.length })].filter(Boolean).join(" · ") }));
  test.questions.forEach((question, i) => {
    const fieldset = el("fieldset", { className: "practice-question" }, el("legend", { className: "ai-text", text: (i + 1) + ". " + question.q }));
    question.options.forEach((option, index) => {
      const input = el("input", { type: "radio", name: question.id, value: String(index), checked: ai.run.answers[question.id] === index });
      fieldset.append(el("label", { className: "practice-option" }, input, el("span", { className: "practice-letter", text: "ABCD"[index] }), el("span", { text: option })));
    });
    section.append(fieldset);
  });
  const form = el("form", { id: "ai-run-form", className: "content-stack" }, section,
    el("div", { className: "actions" }, el("button", { type: "submit", className: "button button-primary", text: t("Завершить и проверить") })));
  panel.replaceChildren(bar, intro, form);
  updateAiRunProgress();
}
function updateAiRunProgress() {
  const badge = $("#ai-run-progress");
  if (badge && ai.run) badge.textContent = t("Отвечено {a} из {n}", { a: Object.keys(ai.run.answers).length, n: ai.run.test.questions.length });
}
function finishAiRun() {
  if (!ai.run || ai.run.result) return;
  const takenAt = new Date().toISOString();
  const result = AiLib.scoreAiTest(ai.run.test, ai.run.answers, takenAt);
  ai.run.result = result;
  ai.run.elapsed = Date.now() - ai.run.startedAt;
  recordPracticeResult(result);
  if (save()) announce(t("Результат сохранён в этом браузере"));
  renderAiTest();
  window.scrollTo(0, 0);
  $("#ai-panel-test h2")?.focus({ preventScroll: true });
}
function renderAiRunResult(panel) {
  const { test, result, answers } = ai.run;
  const summary = el("section", { className: "advisor-summary practice-summary" }, el("div", {},
    el("h2", { tabIndex: -1, text: t("{c} из {n} верно ({p}%)", { c: result.correct, n: result.total, p: result.percent }) }),
    el("p", { text: t("Тест от ИИ: {subject}", { subject: test.subject || test.title }) + " · " + t("время: {time}", { time: formatClock(ai.run.elapsed || 0) }) }),
    el("p", { text: t("Результат добавлен в разбор.") })));
  const list = el("ol", { className: "practice-review", lang: test.lang });
  for (const q of test.questions) {
    const given = answers[q.id];
    const ok = given === q.answer;
    const item = el("li", { className: "practice-review-item" });
    item.dataset.status = ok ? "done" : "needed";
    item.append(el("p", { className: "practice-review-q ai-text", text: q.q }),
      el("p", {}, el("span", { className: "badge " + (ok ? "tone-lime" : "tone-coral") }, icon(ok ? "check" : given === undefined ? "remove" : "close"), " ", t(ok ? "Верно" : given === undefined ? "Нет ответа" : "Неверно")),
        " ", el("span", { text: given === undefined ? "" : t("Ваш ответ: {a}", { a: "ABCD"[given] + ") " + q.options[given] }) })),
      el("p", { text: t("Правильный ответ: {a}", { a: "ABCD"[q.answer] + ") " + q.options[q.answer] }) }));
    if (q.why) item.append(el("p", { className: "practice-note ai-text", text: q.why }));
    list.append(item);
  }
  const review = el("section", { className: "panel" }, el("h2", { text: t("Разбор ответов") }), list, aiDisclaimer(ai.run.provider, ai.run.model));
  const again = el("button", { type: "button", className: "button button-primary" }, icon("replay"), el("span", { text: t("Ещё тест по этой теме") }));
  again.dataset.action = "ai-gen-again";
  const fresh = el("button", { type: "button", className: "button button-secondary" }, icon("tune"), el("span", { text: t("Новый тест") }));
  fresh.dataset.action = "ai-run-exit";
  const toAnalytics = el("button", { type: "button", className: "button button-secondary" }, icon("insights"), el("span", { text: t("Открыть разбор") }));
  toAnalytics.dataset.action = "ai-tab";
  toAnalytics.dataset.tab = "analytics";
  panel.replaceChildren(summary, review, el("div", { className: "actions" }, again, fresh, toAnalytics));
}

/* ---- события экрана ---- */
function selectAiTab(tab, focus) {
  if (!["analytics", "chat", "test"].includes(tab)) return;
  ai.tab = tab;
  renderAi();
  if (focus) $("#ai-tab-" + tab)?.focus();
}

main.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action^='ai-']");
  if (!target || !$("#ai").contains(target)) return;
  const action = target.dataset.action;
  if (action === "ai-tab") selectAiTab(target.dataset.tab, target.getAttribute("role") === "tab");
  else if (action === "ai-recheck") { checkAi(true); renderAi(); }
  else if (action === "ai-analyze") runAiAnalysis();
  else if (action === "ai-ask") sendAiChat(target.dataset.text);
  else if (action === "ai-chat-retry") sendAiChat("", true);
  else if (action === "ai-chat-clear") {
    ai.chat = [];
    ai.chatError = null;
    renderAiChat();
    $("#ai-chat-input")?.focus();
  } else if (action === "ai-context-off" || action === "ai-context-on") {
    ai.contextOff = action === "ai-context-off";
    ai.analysis = null;
    renderAiChat();
    (ai.contextOff ? $('[data-action="ai-context-on"]') : $('[data-action="ai-context-off"]'))?.focus();
  } else if (action === "ai-subject") {
    ai.gen.subject = target.dataset.value;
    ai.genError = null;
    renderAiTest();
    $("#ai-subject")?.focus();
  } else if (action === "ai-run-exit") {
    ai.run = null;
    renderAiTest();
    $("#ai-subject")?.focus();
  } else if (action === "ai-gen-again") {
    ai.run = null;
    generateAiTest();
  }
});

main.addEventListener("keydown", (event) => {
  const tab = event.target.closest && event.target.closest('#ai [role="tab"]');
  if (tab) {
    const tabs = $$('#ai [role="tab"]');
    const index = tabs.indexOf(tab);
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectAiTab(tabs[(next + tabs.length) % tabs.length].dataset.tab, true);
    return;
  }
  if (event.target.id === "ai-chat-input" && event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    sendAiChat(event.target.value);
  }
});

main.addEventListener("submit", (event) => {
  const id = event.target.id;
  if (id === "ai-chat-form") { event.preventDefault(); sendAiChat($("#ai-chat-input").value); }
  else if (id === "ai-gen-form") { event.preventDefault(); generateAiTest(); }
  else if (id === "ai-run-form") { event.preventDefault(); finishAiRun(); }
});

main.addEventListener("input", (event) => {
  const target = event.target;
  if (target.id === "ai-chat-input") ai.draft = target.value;
  else if (target.id === "ai-subject") {
    ai.gen.subject = target.value;
    for (const chip of $$('#ai-gen-form [data-action="ai-subject"]')) chip.setAttribute("aria-pressed", String(chip.dataset.value === target.value.trim()));
  }
});

main.addEventListener("change", (event) => {
  const target = event.target;
  if (target.id === "ai-provider") {
    ai.provider = target.value;
    renderAiStatus();
    $("#ai-provider")?.focus();
  } else if (target.closest("#ai-gen-form")) {
    if (target.name === "track") {
      ai.gen.track = target.value;
      renderAiTest();
      $(`#ai-gen-form input[name="track"][value="${target.value}"]`)?.focus();
    } else if (["count", "difficulty", "lang"].includes(target.name)) ai.gen[target.name] = target.value;
  } else if (target.closest("#ai-run-form") && ai.run && !ai.run.result) {
    ai.run.answers[target.name] = Number(target.value);
    updateAiRunProgress();
  }
});

/* ---------- проверка ---------- */
function addFact(list, term, value) {
  const row = document.createElement("div");
  const dt = document.createElement("dt");
  const dd = document.createElement("dd");
  dt.textContent = term;
  dd.textContent = value;
  row.append(dt, dd);
  list.append(row);
}
function quotaText(quota) {
  if (!quota || quota.total === null || quota.total === undefined) return missing();
  const parts = [];
  for (const [lang, count] of Object.entries(quota.byLanguage || {})) parts.push(lang + ": " + (count === null ? missing() : count));
  return quota.total + " " + plural(quota.total, "место", "места", "мест") + (parts.length ? " (" + parts.join(", ") + ")" : "");
}
function sourceItem(source) {
  const item = clone("source-template");
  bind(item, "source-label", text(t(source.label)));
  setLink($('[data-bind="source-link"]', item), source.url, t("открыть"));
  bind(item, "source-year", source.year ? "· " + source.year : t("· год: {value}", { value: missing().toLowerCase() }));
  bind(item, "source-confidence", t(CONFIDENCE_LABEL[source.confidence]) || t("достоверность: {value}", { value: missing().toLowerCase() }));
  return item;
}

function paintRequirements(program, results) {
  $("#requirement-list").replaceChildren(...results.map((item) => {
    const row = clone("requirement-template");
    row.dataset.status = item.status;
    bind(row, "label", I18n.requirement(item.label));
    bind(row, "reason", I18n.reason(item, program.admissionCycle) + (item.optional ? " " + t("Необязательное условие.") : ""));
    bind(row, "status-label", t(STATUS_LABEL[item.status]) || missing());
    const source = item.source;
    setLink($('[data-bind="source"]', row), source && source.url, t("Источник: {label}", { label: text(t(source?.label)) }) + (source && source.year ? " (" + source.year + ")" : ""));
    return row;
  }));
}

function renderCheck() {
  const program = selectedProgram();
  const inst = program && institutionById(program.institutionId);
  $("#check-empty").hidden = !!program;
  $("#check-content").hidden = !program;
  if (!program) return;

  const isDemo = program.dataMode === "demo";
  const content = $("#check-content");
  bind(content, "admission-cycle", t("Приём {year}", { year: text(program.admissionCycle) }) + (isDemo ? " · " + t("Демо") : ""));
  bind(content, "institution-name", t(inst.name));
  bind(content, "program-name", t(program.name) + (program.code && !isDemo ? " · " + program.code : ""));

  const programSelect = $("#program-selection");
  programSelect.replaceChildren(...inst.programs.map((item) => {
    const lang = item.languages && item.languages.length ? " — " + item.languages.join(", ") : "";
    return new Option(t(item.name) + lang, item.id);
  }));
  programSelect.value = program.id;
  const cycleSelect = $("#cycle-selection");
  cycleSelect.replaceChildren(...cyclesFor(program).map((cycle) =>
    new Option(isDemo ? cycle : t(cycle === Data.CYCLE_DATA ? "{year} (приём завершён, архив)" : "{year} (следующий приём)", { year: cycle }), cycle)));
  cycleSelect.value = program.admissionCycle;

  const facts = $("#program-facts");
  facts.replaceChildren();
  addFact(facts, t("ID программы"), program.id);
  addFact(facts, t("Регион и город"), text(program.region) + " · " + text(program.city));
  addFact(facts, t("Квота {year}", { year: text(program.quota?.cycle || program.admissionCycle) }), quotaText(program.quota));
  if (program.previousQuota) addFact(facts, t("Квота {year} (архив, справочно)", { year: program.previousQuota.cycle }), quotaText(program.previousQuota));
  addFact(facts, t("Предметы"), program.subjects && program.subjects.length ? program.subjects.join(", ") : missing());
  if (!isDemo) {
    addFact(facts, t("При вузе"), text(inst.attachedTo));
    addFact(facts, t("Сайт вуза"), safeUrl(inst.websiteUniversity) || missing());
    addFact(facts, t("Сайт лицея"), safeUrl(inst.websiteLyceum) || missing());
  }
  for (const info of (program.requirements || []).filter((item) => item.kind === "info")) {
    addFact(facts, t(info.label), missing() + (info.note ? ". " + t(info.note) : ""));
  }

  const demoNote = $("#program-demo-note");
  demoNote.hidden = !isDemo;
  demoNote.textContent = isDemo ? t("Карточка показывает демонстрационный сценарий.") : "";

  const sources = (program.sources || []).filter(Boolean);
  $("#program-sources").replaceChildren(...sources.map(sourceItem));
  $("#program-sources-empty").hidden = sources.length > 0;

  const results = evaluate(program, state.profile);
  paintRequirements(program, results);
  requestServerEvaluate(program, results);

  $('[data-action="create-plan"]').textContent = t(state.plans[storageKey(program)] ? "Открыть план" : "Создать план");
  const compared = comparisonIndex(program) !== -1;
  const button = $('[data-action="compare-toggle"]');
  button.setAttribute("aria-pressed", String(compared));
  button.textContent = t(compared ? "Убрать из сравнения" : "Добавить к сравнению");
  const shortcut = $("#compare-shortcut");
  shortcut.hidden = state.comparison.length === 0;
  shortcut.textContent = t("Сравнение ({count}/2)", { count: state.comparison.length });
}

/* ---------- сравнение ---------- */
function comparisonIndex(program) {
  return state.comparison.findIndex(({ programId, cycle }) =>
    programId === program.id && cycle === program.admissionCycle);
}

function updateComparison(program) {
  if (!program) return;
  const index = comparisonIndex(program);
  if (index === -1 && state.comparison.length >= 2) {
    announce(t("В сравнении уже две программы. Уберите одну, чтобы добавить новую."));
    return;
  }
  if (index === -1) state.comparison.push({ programId: program.id, cycle: program.admissionCycle });
  else state.comparison.splice(index, 1);
  if (save()) announce(t(index === -1 ? "Добавлено к сравнению" : "Убрано из сравнения"));
  if (currentRoute() === "check") renderCheck();
}

function renderComparison() {
  const feedback = $("#compare-feedback");
  const programs = state.comparison.map(({ programId, cycle }) => programFor(programId, cycle)).filter(Boolean);
  const unresolved = programs.length < state.comparison.length;
  feedback.hidden = programs.length === 2;
  if (unresolved && catalogLoad === "loading") feedback.textContent = t("Загружаем сохранённые программы…");
  else if (unresolved && catalogLoad === "error") feedback.textContent = t("Не удалось загрузить программы для сравнения.");
  else feedback.textContent = t(programs.length ? "Добавьте ещё одну программу для сравнения." : "Пока нет программ для сравнения.");
  $("#compare-list").replaceChildren(...programs.map(comparisonCard));
}

function comparisonCard(program) {
  const card = document.createElement("article");
  card.className = "panel compare-card";
  const institution = document.createElement("p");
  institution.className = "eyebrow";
  institution.textContent = t(institutionById(program.institutionId).name)
    + (program.dataMode === "demo" ? " · " + t("Демо") : "");
  const title = document.createElement("h2");
  title.textContent = t(program.name);
  const facts = document.createElement("dl");
  facts.className = "deadline-list";
  addFact(facts, t("Учебный год приёма"), text(program.admissionCycle));
  addFact(facts, t("Предметы"), text(program.subjects?.join(", ")));
  addFact(facts, t("Язык обучения"), text(program.languages?.join(", ")));
  addFact(facts, t("Квота {year}", { year: text(program.quota?.cycle || program.admissionCycle) }), quotaText(program.quota));
  if (program.previousQuota) {
    addFact(facts, t("Квота {year} (архив, справочно)", { year: program.previousQuota.cycle }), quotaText(program.previousQuota));
  }
  const requirements = document.createElement("div");
  const heading = document.createElement("h3");
  heading.textContent = t("Требования к выполнению и уточнению");
  const outstanding = evaluate(program, state.profile).filter((item) => item.status !== "done");
  if (outstanding.length) {
    const list = document.createElement("ul");
    for (const item of outstanding) {
      const row = document.createElement("li");
      row.textContent = t(STATUS_LABEL[item.status]) + ": " + I18n.requirement(item.label);
      list.append(row);
    }
    requirements.append(heading, list);
  } else {
    const message = document.createElement("p");
    message.textContent = t("Все проверяемые требования выполнены.");
    requirements.append(heading, message);
  }
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "button button-secondary";
  remove.dataset.action = "compare-remove";
  remove.dataset.program = program.id;
  remove.dataset.cycle = program.admissionCycle;
  remove.textContent = t("Убрать из сравнения");
  const actions = document.createElement("div");
  actions.className = "actions";
  actions.append(remove);
  card.append(institution, title, facts, requirements, actions);
  return card;
}

/* ---------- план ---------- */
/** deadline.state (logic.js и сервер одинаково) → data-deadline-kind: open→confirmed, closed→closed, unknown→unknown|archived, personal→personal. */
function deadlineKind(deadline) {
  if (BackendLib) return BackendLib.deadlineKind(deadline);
  if (!deadline) return "unknown";
  return { open: "confirmed", closed: "closed", personal: "personal" }[deadline.state] || (deadline.archive ? "archived" : "unknown");
}
function deadlineView(plan) {
  const app = plan.application;
  if (app.state === "closed") return { kind: "closed", label: closedLabel(plan) };
  if (app.state === "not-open") return { kind: "confirmed", label: t("Приём ещё не открыт") };
  if (app.state === "open") {
    const task = plan.tasks.find((item) => deadlineKind(item.deadline) === "confirmed");
    return { kind: "confirmed", label: task ? t("до {date}", { date: I18n.date(task.deadline.date) }) : t("Приём открыт") };
  }
  const archivedTask = plan.tasks.find((item) => deadlineKind(item.deadline) === "archived");
  const archived = archivedTask && archivedTask.deadline.archive;
  if (archived) return { kind: "archived", label: t("Дата уточняется · в {year} было до {date} (архив)", {
    year: archived.cycle, date: I18n.date(archived.date)
  }) };
  return { kind: "unknown", label: t("Дата уточняется") };
}
function closedLabel(plan) {
  const program = programFor(plan.programId, plan.cycle);
  const close = program?.applicationWindow?.close;
  const period = close ? plan.cycle + ", " + t("до {date}", { date: I18n.date(close) }) : plan.cycle;
  return t("Приём закрыт ({period})", { period });
}
function taskStatusLabel(task) {
  if (task.doneBy === "profile") return t("Выполнено (по профилю)");
  if (task.doneBy === "user") return t("Отмечено вами");
  return t(STATUS_LABEL[task.status]) || missing();
}
function taskDeadlineText(deadline) {
  if (!deadline) return "";
  const date = I18n.date(deadline.date);
  if (deadline.state === "open") return t("Срок: {date}.", { date });
  if (deadline.state === "closed") return t("Срок истёк: {date} ({year}).", { date, year: deadline.cycle });
  if (deadline.state === "personal") return t("Личный срок: {date}.", { date });
  const archive = deadline.archive;
  return archive ? t("Срок: дата уточняется (архив {year}: {date}).", { year: archive.cycle, date: I18n.date(archive.date) }) : "";
}

function activePlanEntry() {
  const plans = savedPlans();
  return { plans, entry: plans.find(({ key }) => key === state.activePlan) || plans[plans.length - 1] || null };
}

function renderPlan() {
  $("#profile-completion").textContent = PROFILE_KEYS.filter((key) => state.profile[key]).length + "/" + PROFILE_KEYS.length;
  $("#saved-overview").textContent = t("Сохранено учреждений: {count}", { count: state.favorites.length });
  const { plans, entry } = activePlanEntry();
  $("#plan-empty").hidden = !!entry;
  $("#plan-content").hidden = !entry;
  if (!entry) return;
  const program = entry.program;
  const inst = institutionById(program.institutionId);
  const plan = makePlan(program);

  const picker = $("#active-plan");
  picker.closest(".field").hidden = plans.length < 2;
  picker.replaceChildren(...plans.map(({ key, program: item }) =>
    new Option(t(institutionById(item.institutionId).name) + " — " + t(item.name) + " (" + item.admissionCycle + ")", key)));
  picker.value = entry.key;

  const content = $("#plan-content");
  bind(content, "admission-cycle", t("Приём {year}", { year: text(program.admissionCycle) }) + (program.dataMode === "demo" ? " · " + t("Демо") : ""));
  bind(content, "institution-name", t(inst.name));
  bind(content, "program-name", t(program.name));
  const checkLink = $("#plan-check-link");
  checkLink.dataset.id = inst.id;
  checkLink.dataset.program = program.id;
  checkLink.dataset.cycle = program.admissionCycle;
  bind(content, "plan-progress", t("{done} из {total}", plan.progress));
  const bar = $("#plan-progress");
  bar.max = Math.max(plan.progress.total, 1);
  bar.value = plan.progress.done;

  $("#plan-no-tasks").hidden = plan.tasks.length > 0;
  $("#plan-tasks").replaceChildren(...plan.tasks.map((task) => {
    const row = clone("plan-task-template");
    row.dataset.status = task.done ? "done" : task.status;
    const box = $('[data-action="toggle-task"]', row);
    box.dataset.task = task.id;
    box.checked = task.done;
    box.disabled = task.doneBy === "profile";
    const label = I18n.requirement(task.label);
    bind(row, "label", label);
    bind(row, "reason", [
      task.doneBy === "user" ? t("Отмечено вручную — это ваша отметка, а не данные профиля.") : "",
      I18n.reason(task, program.admissionCycle), taskDeadlineText(task.deadline)
    ].filter(Boolean).join(" "));
    const deadlineForm = $("[data-personal-deadline]", row);
    deadlineForm.hidden = !["unknown", "personal"].includes(task.deadline?.state);
    deadlineForm.dataset.deadlineTask = task.id;
    deadlineForm.elements.date.value = plan.personalDeadlines[task.id] || "";
    deadlineForm.elements.date.setAttribute("aria-label", t("Личный срок") + ": " + label);
    $('[data-action="clear-personal-deadline"]', row).hidden = !deadlineForm.elements.date.value;
    bind(row, "status-label", taskStatusLabel(task));
    return row;
  }));

  const next = plan.tasks.find((task) => !task.done);
  $("#plan-next-step").textContent = next ? I18n.requirement(next.label) : t("Все задачи выполнены.");
  const deadline = deadlineView(plan);
  const deadlineNode = $("#plan-deadline");
  deadlineNode.dataset.deadlineKind = deadline.kind;
  deadlineNode.textContent = deadline.label;
  const personal = plan.tasks.map((task) => task.deadline).filter((d) => d && d.state === "personal").sort((a, b) => a.date.localeCompare(b.date))[0];
  $("#plan-personal-deadline").textContent = personal ? I18n.date(personal.date) : t("Не задан");

  const app = plan.application;
  const url = app.canApply ? safeUrl(app.url) : null;
  setLink($("#application-link"), url, t("Открыть официальный портал"));
  let status;
  if (app.state === "closed") status = closedLabel(plan) + ". " + t("Подать заявку на этот цикл уже нельзя.");
  else if (url) status = t("Подача через официальный ресурс.");
  else status = t("Адрес подачи уточняется.") + (app.portal ? " " + t("Справочно: портал {portal} (ссылка не подтверждена).", { portal: app.portal }) : "");
  $("#submission-status").textContent = status;

  const mark = $('[data-action="mark-submitted"]');
  mark.checked = !!plan.userSubmitted;
  const note = $("#submission-user-note");
  note.hidden = !plan.userSubmitted;
  const submittedDay = typeof plan.userSubmitted?.at === "string" ? plan.userSubmitted.at.slice(0, 10) : "";
  note.textContent = plan.userSubmitted
    ? (submittedDay ? t("Ваша отметка от {date}", { date: I18n.date(submittedDay) }) : t("Ваша отметка"))
      .replace(/\.?$/, ". ") + t("Это личная отметка о подаче.")
    : "";
}

function updatePersonalDeadline(form, date) {
  const { entry } = activePlanEntry();
  if (!entry) return;
  const taskId = form.dataset.deadlineTask;
  const current = makePlan(entry.program);
  const task = current.tasks.find(({ id }) => id === taskId);
  if (!task || !["unknown", "personal"].includes(task.deadline?.state)) return;
  const plan = Logic.setPersonalDeadline(current, taskId, date);
  persistPlan(entry.program, plan);
  if (save()) announce(t(date ? "Личный срок сохранён" : "Личный срок удалён"));
  mirror(() => Backend.personalDeadline(Logic.planKey(entry.program), taskId, date || null));
  renderPlan();
  $(`[data-personal-deadline][data-deadline-task="${CSS.escape(taskId)}"] input`)?.focus();
}

/* ---------- маршрутизация ---------- */
function currentRoute() {
  const requested = location.hash.slice(1);
  if (["catalog-search", "catalog-title"].includes(requested)) return "catalog";
  return Object.hasOwn(ROUTES, requested) ? requested : "home";
}

function render() {
  const route = currentRoute();
  document.body.dataset.screen = route;
  $("#location").textContent = t(ROUTES[route]);
  for (const link of $$("a[data-route]")) {
    const selected = link.closest(".mobile-nav") && ["check", "compare"].includes(route) ? "catalog" : route;
    if (link.dataset.route === selected) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  for (const screen of $$(".screen", main)) screen.hidden = screen.id !== route;
  const renderScreen = { home: renderHome, catalog: renderCatalog, profile: renderProfile, check: renderCheck,
    plan: renderPlan, compare: renderComparison, saved: renderSaved, advisor: renderAdvisor, courses: renderCourses, tests: renderTests, ai: renderAi };
  renderScreen[route]?.();
  if (lastRoute && lastRoute !== route) {
    window.scrollTo(0, 0);
    $("#" + route + "-title")?.focus({ preventScroll: true });
  }
  lastRoute = route;
}

function go(route) {
  if (location.hash === "#" + route) render();
  else location.hash = route;
}

/* ---------- события ---------- */
main.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;
  if (action === "open-institution") {
    event.preventDefault();
    const inst = institutionById(target.dataset.id);
    if (!inst) return;
    state.selected = inst.id;
    state.selectedProgram = target.dataset.program || inst.programs[0]?.id || "";
    state.selectedCycle = target.dataset.cycle || "";
    save();
    go("check");
  } else if (action === "browse-category") {
    event.preventDefault();
    browseCatalog(target.dataset.category);
  } else if (action === "save-institution") {
    const id = target.dataset.id;
    const index = state.favorites.indexOf(id);
    if (index === -1) state.favorites.push(id);
    else state.favorites.splice(index, 1);
    if (save()) announce(t(index === -1 ? "Сохранено в избранное" : "Удалено из избранного"));
    for (const button of $$('[data-action="save-institution"]', main)) {
      if (button.dataset.id === id) labelFavorite(button, id);
    }
    if (currentRoute() === "saved") {
      renderSaved();
      $("#saved-title").focus();
    }
  } else if (action === "resource-filter") {
    const section = target.closest(".resource-screen");
    for (const button of $$('[data-action="resource-filter"]', section)) {
      button.setAttribute("aria-pressed", String(button === target));
    }
    filterResources(section);
  } else if (action === "remove-achievement") {
    state.achievements.splice(Number(target.dataset.index), 1);
    if (save()) announce(t("Достижение удалено"));
    renderAchievements();
    $("#achievement-form").elements.title.focus();
  } else if (action === "open-practice") {
    practiceFocus = target.dataset.test || "";
  } else if (action === "practice-start") {
    startPractice(target.dataset.test);
  } else if (action === "practice-exit") {
    const focus = practice?.testId || "";
    stopPractice();
    practiceFocus = focus;
    renderTests();
  } else if (action === "course-draft-open") {
    openCourseDraft();
  } else if (action === "course-draft-close") {
    $("#course-draft-dialog").close();
  } else if (action === "retry-catalog") {
    loadCatalog();
  } else if (action === "fill-demo-profile") {
    const form = $("#profile-form");
    for (const [key, value] of Object.entries(DEMO_PROFILE)) form.elements[key].value = value;
    form.elements.grade.focus();
    $("#profile-feedback").hidden = false;
    $("#profile-feedback").textContent = t("Демо-профиль заполнен. Нажмите «Сохранить профиль».");
  } else if (action === "compare-toggle") {
    updateComparison(selectedProgram());
  } else if (action === "compare-remove") {
    updateComparison(programFor(target.dataset.program, target.dataset.cycle));
    renderComparison();
    $("#compare-title").focus();
  } else if (action === "clear-personal-deadline") {
    updatePersonalDeadline(target.form, "");
  } else if (action === "create-plan") {
    const program = selectedProgram();
    if (!program) return;
    const existed = !!state.plans[storageKey(program)];
    persistPlan(program, makePlan(program));
    save();
    announce(t(existed ? "План открыт" : "План создан"));
    mirror(() => Backend.putPlan(Logic.planKey(program), program));
    go("plan");
  }
});

main.addEventListener("submit", (event) => {
  if (event.target.id === "home-search") {
    event.preventDefault();
    const { category, query } = event.target.elements;
    browseCatalog(category.value, query.value);
    return;
  }
  if (event.target.id === "achievement-form") {
    event.preventDefault();
    const form = event.target;
    const { title, subject, year } = form.elements;
    if (!title.value.trim()) return;
    if (state.achievements.length >= 30) {
      announce(t("В профиле можно сохранить до 30 достижений."));
      return;
    }
    state.achievements.push({ title: title.value.trim(), subject: subject.value.trim(), year: year.value });
    if (save()) announce(t("Достижение сохранено"));
    form.reset();
    renderAchievements();
    return;
  }
  if (event.target.id === "course-draft-form") {
    event.preventDefault();
    const { title, subject, price } = event.target.elements;
    if (!title.value.trim() || !Object.hasOwn(COURSE_TOPICS, subject.value) || !Number.isFinite(price.valueAsNumber)) return;
    state.courseDraft = { title: title.value.trim(), subject: subject.value, price: price.valueAsNumber };
    if (save()) announce(t("Черновик курса сохранён"));
    $("#course-draft-dialog").close();
    renderCourses();
    return;
  }
  if (event.target.id === "practice-form") { event.preventDefault(); finishPractice(); return; }
  if (event.target.id === "catalog-filters") { event.preventDefault(); renderCatalog(); return; }
  if (event.target.matches("[data-personal-deadline]")) {
    event.preventDefault();
    updatePersonalDeadline(event.target, event.target.elements.date.value);
    return;
  }
  if (event.target.id !== "profile-form") return;
  event.preventDefault();
  const form = event.target;
  state.profile = cleanProfile(Object.fromEntries(PROFILE_KEYS.map((key) => [key, form.elements[key].value])));
  const ok = save();
  $("#profile-error").hidden = ok;
  const feedback = $("#profile-feedback");
  feedback.hidden = !ok;
  feedback.textContent = ok ? t("Профиль сохранён.") : "";
  if (ok) announce(t("Профиль сохранён"));
  mirror(() => Backend.saveProfile(state.profile)).then((res) => {
    if (!res) return;
    feedback.hidden = false;
    if (res.ok) feedback.textContent = t("Профиль сохранён.") + " " + t("Сохранено и в аккаунте.");
    else feedback.textContent = (ok ? t("Профиль сохранён.") + " " : "") + t(res.info.message);
  });
});

main.addEventListener("input", (event) => {
  if (event.target.id === "catalog-search") renderCatalog(false);
  if (event.target.id === "course-search") filterResources($("#courses"));
});

main.addEventListener("reset", (event) => {
  if (event.target.id === "catalog-filters") setTimeout(renderCatalog);
});

main.addEventListener("change", (event) => {
  const target = event.target;
  if (target.closest("#practice-form") && practice && !practice.result) {
    practice.answers[target.name] = Number(target.value);
    updatePracticeProgress();
  } else if (target.closest("#advisor-filters")) {
    renderAdvisor();
  } else if (target.closest("#catalog-filters")) {
    if (target.name === "category") $("#catalog-region").value = "";
    renderCatalog(false);
  } else if (target.id === "program-selection") {
    state.selectedProgram = target.value;
    save();
    renderCheck();
  } else if (target.id === "cycle-selection") {
    state.selectedCycle = target.value;
    save();
    renderCheck();
  } else if (target.id === "active-plan") {
    state.activePlan = target.value;
    save();
    renderPlan();
    $("#active-plan").focus();
  } else if (target.dataset.action === "toggle-task") {
    const { entry } = activePlanEntry();
    if (!entry) return;
    const at = new Date().toISOString();
    const plan = Logic.setManualMark(makePlan(entry.program), target.dataset.task, target.checked, at);
    persistPlan(entry.program, plan);
    const taskId = target.dataset.task, checked = target.checked;
    mirror(() => Backend.mark(Logic.planKey(entry.program), taskId, checked, at));
    if (save()) announce(t(target.checked ? "Задача отмечена" : "Отметка снята"));
    renderPlan();
    $(`[data-task="${CSS.escape(target.dataset.task)}"]`)?.focus();
  } else if (target.dataset.action === "mark-submitted") {
    const { entry } = activePlanEntry();
    if (!entry) return;
    const plan = Logic.setUserSubmitted(makePlan(entry.program), target.checked, new Date().toISOString());
    persistPlan(entry.program, plan);
    const submitted = target.checked;
    mirror(() => Backend.submitted(Logic.planKey(entry.program), submitted));
    if (save()) announce(t(target.checked ? "Подача отмечена (личная отметка)" : "Отметка о подаче снята"));
    renderPlan();
  }
});

window.addEventListener("hashchange", render);

/* ---------- backend (ихтиярий режим) ---------- */
/* localStorage остаётся источником для отрисовки и резервной копией; сервер — постоянное хранение.
 * Любая серверная ошибка не ломает локальную работу: показывается короткое сообщение, изменения помечаются «не синхронизировано». */
function markDirty() {
  if (state.syncOwner && !state.syncDirty) { state.syncDirty = true; save(); }
}
/** Повторить изменение на сервере. op() → результат Backend (не бросает). Без входа или без сервера — тихо только локально. */
async function mirror(op) {
  if (!backendSeen) return null;
  if (!Backend.isOnline() || !Backend.canWrite()) { markDirty(); return null; }
  const res = await op();
  if (!res.ok) onSyncError(res.info);
  return res;
}
function onSyncError(info) {
  if (info.kind === "auth" || info.kind === "network") markDirty();
  updateAccountUi();
  announce(t(info.message));
}

const evalCache = new Map();
let evalSeq = 0;
/** Серверный POST /api/evaluate накладывается на локальный результат (по id). Не совпало количество — остаётся локальный. */
function requestServerEvaluate(program, localResults) {
  if (!Backend.isOnline()) return;
  const key = JSON.stringify([program.id, program.admissionCycle, state.profile]);
  const token = ++evalSeq;
  const apply = (serverResults) => {
    if (token !== evalSeq || currentRoute() !== "check") return;
    const current = selectedProgram();
    if (!current || current.id !== program.id || current.admissionCycle !== program.admissionCycle) return;
    if (!Array.isArray(serverResults) || serverResults.length !== localResults.length) return;
    const byId = new Map(serverResults.map((item) => [item.id, item]));
    if (localResults.some((item) => !byId.has(item.id))) return;
    paintRequirements(program, localResults.map((item) => {
      const remote = byId.get(item.id);
      return { ...item, status: remote.status, reason: remote.reason, reasonCode: remote.reasonCode, source: remote.source || item.source };
    }));
  };
  if (evalCache.has(key)) { apply(evalCache.get(key)); return; }
  Backend.evaluate({ programId: program.id, cycle: program.admissionCycle, profile: state.profile }).then((res) => {
    if (!res.ok) { updateAccountUi(); return; }   // 404/сеть: остаются локальные результаты
    evalCache.set(key, res.data && res.data.results);
    apply(res.data && res.data.results);
  });
}

function modernPlanEntries() {
  return savedPlans().filter(({ key }) => BackendLib.isModernEntry(state.plans[key])).map(({ key, program }) => ({
    key: Logic.planKey(program), programId: program.id, cycle: program.admissionCycle, entry: state.plans[key]
  }));
}
/** Серверные профиль и планы → локальное состояние (сервер главнее при совпадении ключа; локальные записи, которых нет на сервере, остаются). */
function applyServerState({ profile, plans }) {
  if (BackendLib.hasProfile(profile)) state.profile = cleanProfile(profile);
  let skipped = 0;
  for (const plan of Array.isArray(plans) ? plans : []) {
    if (!plan || plan.unavailable) { skipped++; continue; }
    const program = programFor(plan.programId, plan.cycle);
    if (!program || program.admissionCycle !== plan.cycle) { skipped++; continue; }
    state.plans[storageKey(program)] = BackendLib.planToStored(plan);
  }
  cycleCache.clear();
  return skipped;
}

async function afterSignIn() {
  const uid = Backend.userId();
  if (!uid) return;
  await catalogReady;
  let needPush;
  if (state.syncOwner && state.syncOwner !== uid) {
    // На этом устройстве данные другого аккаунта: чужое не переносим.
    state.profile = cleanProfile({});
    state.plans = {};
    state.activePlan = "";
    state.selected = state.selectedProgram = state.selectedCycle = "";
    state.syncOwner = uid;
    state.syncDirty = false;
    needPush = false;
  } else {
    needPush = !state.syncOwner || state.syncDirty;
  }
  if (needPush) {
    const pushed = await Backend.push({ profile: state.profile, selected: state.selected, plans: state.plans }, modernPlanEntries(), { forceProfile: state.syncDirty });
    if (!pushed.ok) { onSyncError(pushed.info); return; }   // локальные данные целы, повторим при следующем входе
    state.syncOwner = uid;
    state.syncDirty = false;
    const lost = pushed.data.skipped.filter((item) => item.reason === "ambiguous_program" || item.reason === "institution_not_found").length;
    if (lost) announce(t("Часть старых отметок не перенесена: выберите программу и создайте план заново."));
  }
  const pulled = await Backend.pull();
  if (!pulled.ok) { onSyncError(pulled.info); return; }
  applyServerState(pulled.data);
  save();
  updateAccountUi();
  render();
}

/* ---- аккаунт: кнопка в шапке + диалог входа ---- */
const ACCOUNT_DIALOG_STYLE = "width:min(440px,calc(100% - 32px));max-height:calc(100% - 40px);padding:22px;color:var(--ink);border:1px solid var(--line);border-radius:var(--radius)";
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "text") node.textContent = value;
    else node[key] = value;
  }
  node.append(...children);
  return node;
}

function mountAccount() {
  if ($("#account-button")) return;
  const icon = el("span", { className: "icon", text: "person" });
  icon.setAttribute("aria-hidden", "true");
  const button = el("button", { id: "account-button", type: "button", className: "button button-secondary" }, icon, el("span", { id: "account-label" }));
  $(".header-actions").prepend(button);
  const dialog = el("dialog", { id: "account-dialog" });
  dialog.setAttribute("aria-labelledby", "account-title");
  dialog.style.cssText = ACCOUNT_DIALOG_STYLE;
  document.body.append(dialog);
  button.addEventListener("click", () => { renderAccountDialog(); dialog.showModal(); });
}

function updateAccountUi() {
  const button = $("#account-button");
  if (!button) return;
  const user = Backend.user();
  let label;
  if (!Backend.isOnline()) label = t("Нет связи");
  else label = user ? (user.name || user.email || t("Аккаунт")) : t("Войти");
  $("#account-label", button).textContent = label;
  button.title = !Backend.isOnline() ? t("Сервер недоступен: данные хранятся в этом браузере")
    : user ? t("Данные синхронизируются с аккаунтом") : t("Войдите, чтобы сохранять данные на сервере");
  const dialog = $("#account-dialog");
  // Открытую форму входа не перерисовываем (иначе пропадёт ошибка и введённые данные).
  if (dialog && dialog.open && !dialog.querySelector("#account-form")) renderAccountDialog();
}

function renderAccountDialog(errorMessage = "") {
  const dialog = $("#account-dialog");
  const user = Backend.user();
  const close = el("button", { type: "button", className: "button button-secondary", text: t("Закрыть") });
  close.addEventListener("click", () => dialog.close());
  const head = el("div", { className: "section-bar" }, el("h2", { id: "account-title", text: t("Аккаунт") }), close);
  const error = el("p", { className: "notice notice-error", hidden: !errorMessage, text: errorMessage });
  error.setAttribute("role", "alert");
  const parts = [head];
  if (!Backend.isOnline()) {
    const retry = el("button", { type: "button", className: "button button-primary", text: t("Повторить подключение") });
    retry.addEventListener("click", async () => { retry.disabled = true; await initBackend(); renderAccountDialog(); });
    parts.push(el("p", { text: t("Сервер недоступен. Приложение работает в этом браузере: данные сохраняются локально.") }), retry, error);
  } else if (user) {
    const out = el("button", { type: "button", className: "button button-secondary", text: t("Выйти") });
    out.addEventListener("click", async () => {
      const res = await Backend.signOut();
      if (!res.ok) { renderAccountDialog(t(res.info.message)); return; }
      announce(t("Вы вышли из аккаунта"));
      updateAccountUi();
      dialog.close();
    });
    parts.push(el("p", { text: t("Вы вошли как {email}", { email: user.email || user.name || "" }) }),
      el("p", { text: t(state.syncDirty ? "Есть изменения, не дошедшие до сервера: они отправятся при следующем входе." : "Профиль и планы сохраняются в аккаунте; копия остаётся в этом браузере.") }), out, error);
  } else {
    const field = (label, attrs) => el("label", { className: "field" }, el("span", { text: label }), el("input", attrs));
    const form = el("form", { id: "account-form" },
      field(t("Эл. почта"), { name: "email", type: "email", required: true, autocomplete: "email", maxLength: 254 }),
      field(t("Пароль (не короче 10 символов)"), { name: "password", type: "password", required: true, autocomplete: "current-password", maxLength: 200 }),
      field(t("Имя (для регистрации, необязательно)"), { name: "name", autocomplete: "name", maxLength: 100 }),
      error,
      el("div", { className: "actions" },
        el("button", { type: "submit", value: "login", className: "button button-primary", text: t("Войти") }),
        el("button", { type: "submit", value: "register", className: "button button-secondary", text: t("Зарегистрироваться") })));
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const action = event.submitter && event.submitter.value === "register" ? "register" : "login";
      const { email, password, name } = form.elements;
      const res = action === "register"
        ? await Backend.signUp(email.value.trim(), password.value, name.value.trim() || null)
        : await Backend.signIn(email.value.trim(), password.value);
      if (!res.ok) {
        const message = res.info.serverMessage || t(res.info.message);
        updateAccountUi();
        if (Backend.isOnline()) { error.textContent = message; error.hidden = false; }   // форма остаётся, ошибка видна
        else renderAccountDialog(message);                                               // сервер пропал: показать экран «нет связи»
        return;
      }
      dialog.close();
      updateAccountUi();
      announce(t("Вы вошли в аккаунт"));
      await afterSignIn();
    });
    parts.push(el("p", { text: t("Вход необязателен: без него данные хранятся только в этом браузере.") }), form);
  }
  dialog.replaceChildren(...parts);
}

/** health → me → (если вошли) синхронизация. Не бросает; без сервера ничего не меняется. */
async function initBackend() {
  let info;
  try { info = await Backend.init(); } catch { return; }
  if (!info.online) { updateAccountUi(); return; }
  backendSeen = true;
  mountAccount();
  updateAccountUi();
  if (info.user) await afterSignIn();
}

/* ---------- запуск ---------- */
mount();
if (storageRecovered) {
  const notice = document.createElement("p");
  notice.id = "storage-recovered";
  notice.className = "notice notice-error";
  notice.setAttribute("role", "alert");
  notice.textContent = "Сохранённые данные повреждены. Открыт пустой профиль.";
  main.prepend(notice);
}
const translateStatic = I18n.staticBindings(document);
I18n.setLanguage(state.language);
translateStatic();
$("#language").value = state.language;
$("#language").addEventListener("change", ({ target }) => {
  const profileForm = $("#profile-form");
  const draft = currentRoute() === "profile" ? new FormData(profileForm) : null;
  state.language = target.value;
  I18n.setLanguage(state.language);
  translateStatic();
  save();
  $("#toast").hidden = true;
  $("#profile-feedback").hidden = true;
  render();
  if (draft) for (const key of PROFILE_KEYS) profileForm.elements[key].value = draft.get(key);
});
try {
  const probe = "qadam.storage-probe";
  localStorage.setItem(probe, "1");
  localStorage.removeItem(probe);
} catch {
  setStorageWarning(true);
}
render();
loadCatalog();
initBackend();
