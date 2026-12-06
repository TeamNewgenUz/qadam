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
  compare: "Сравнение", advisor: "Помощник", saved: "Избранное", scholarships: "Гранты", courses: "Курсы", tests: "Пробные тесты"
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
  if (o.maxScore) return t("{q} вопросов · {max} баллов", { q: o.questions, max: o.maxScore });
  return t("2 этапа отбора");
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
      el("dd", {}, el("span", { text: loc(fact.value) }), " ", confidenceBadge(fact.confidence))));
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
  state.practice[practice.testId] = { date: new Date().toISOString(), correct: result.correct, total: result.total,
    percent: result.percent, estimate: result.estimate, best: Math.max(result.percent, previous?.best || 0) };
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
    plan: renderPlan, compare: renderComparison, saved: renderSaved, advisor: renderAdvisor, courses: renderCourses, tests: renderTests };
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
