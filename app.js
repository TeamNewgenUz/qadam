/* Qadam · app.js (AI-3)
 * Интеграция: шаблоны AI-1 (index.html) + данные и правила AI-2 (data.js, logic.js).
 * Все внешние и пользовательские строки выводятся через textContent; ссылки — только https:.
 * Хранилище: ключ "qadam.demo.v1" (STORAGE_KEY). Старый план plans["<institutionId>"] = {reqId: bool} читается всегда;
 * новый план — plans["<institutionId>|<programId>|<admissionCycle>"] (docs/05_CONTRACT_FREEZE.md §5).
 */
"use strict";

const Data = window.QadamData;
const Logic = window.QadamLogic;
const ROUTES = { catalog: "Каталог", profile: "Мой профиль", check: "Проверка", plan: "Мой план" };
const STATUS_LABEL = { done: "Выполнено", needed: "Нужно выполнить", unknown: "Нужно уточнить" };
const CONFIDENCE_LABEL = { official: "официальный источник", media: "СМИ, не официально", unverified: "unverified" };
const PROFILE_KEYS = ["grade", "schoolRecord", "photo", "certificate"];
const PROFILE_VALUES = { grade: ["grade4", "grade9", "grade11", "graduate"], schoolRecord: ["yes", "no"], photo: ["yes", "no"], certificate: ["yes", "no"] };
const DEMO_PROFILE = { grade: "grade9", schoolRecord: "no", photo: "yes", certificate: "" };
const MISSING = "Нужно уточнить";

const main = document.querySelector("#main");
const state = readState();
let catalogResult = null;        // результат QadamData.loadCatalog() (нужен для forCycle)
let catalogLoad = "loading";     // loading | loaded | error
let catalogError = null;
let storageBlocked = false;
let toastTimer;
let lastRoute;
let catalogSignature = "";

/* ---------- безопасные помощники DOM ---------- */
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const text = (value) => (value === null || value === undefined || value === "" ? MISSING : String(value));

function bind(root, name, value) {
  for (const node of $$(`[data-bind="${name}"]`, root)) node.textContent = value;
}
function clone(templateId) {
  return document.getElementById(templateId).content.firstElementChild.cloneNode(true);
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
  const saved = loadState();   // logic.js: битый JSON или запрет хранилища → пустое состояние
  const plans = {};
  for (const [key, value] of Object.entries(saved.plans || {})) {
    if (value && typeof value === "object" && !Array.isArray(value)) plans[key] = value;
  }
  return {
    version: 2,
    profile: cleanProfile(saved.profile),
    selected: typeof saved.selected === "string" ? saved.selected : "",
    selectedProgram: typeof saved.selectedProgram === "string" ? saved.selectedProgram : "",
    selectedCycle: typeof saved.selectedCycle === "string" ? saved.selectedCycle : "",
    activePlan: typeof saved.activePlan === "string" ? saved.activePlan : "",
    plans
  };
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
    notice.textContent = "Браузер не даёт сохранить данные. Приложение работает в этой вкладке, но изменения могут исчезнуть после перезагрузки страницы.";
    main.prepend(notice);
  }
  if (notice) notice.hidden = !blocked;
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
    category: form.elements.category.value || "lyceum",
    query: form.elements.query.value.trim(),
    region: form.elements.region.value
  };
}

function fillRegions(category) {
  const select = $("#catalog-region");
  const current = select.value;
  const regions = Data.listRegions(institutions, category);
  select.replaceChildren(new Option("Все регионы", ""), ...regions.map((region) => new Option(region, region)));
  select.value = regions.includes(current) ? current : "";
}

function programSummary(inst) {
  if (inst.dataMode === "demo") return inst.programs.map(({ name }) => name).join(", ") || MISSING;
  const total = inst.seats && inst.seats.total;
  const quota = total === null || total === undefined ? "квота: " + MISSING.toLowerCase() : "квота " + inst.seats.cycle + ": " + total + " " + plural(total, "место", "места", "мест");
  return inst.programs.length + " " + plural(inst.programs.length, "направление", "направления", "направлений") + " · " + quota;
}
function plural(n, one, few, many) {
  const mod10 = n % 10, mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function renderCatalog(force = true) {
  const filters = catalogFilters();
  fillRegions(filters.category);
  filters.region = $("#catalog-region").value;
  const needsCatalog = filters.category === "lyceum";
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
  if (shown === "error" && catalogError) {
    const message = $('[data-catalog-state="error"] p:not(.state-title)');
    message.textContent = catalogError.message + " Демо-карточки не заменяют реальный каталог.";
  }

  $("#catalog-count").textContent = waiting ? "" : list.length + " " + plural(list.length, "учреждение", "учреждения", "учреждений");
  const cards = list.map((inst) => {
    const card = clone("catalog-card-template");
    card.dataset.category = inst.category;
    bind(card, "region", inst.region ? inst.region + (inst.city ? " · " + inst.city : "") : MISSING);
    $('[data-bind="data-mode"]', card).hidden = inst.dataMode !== "demo";
    bind(card, "institution-name", inst.name);
    bind(card, "program-summary", programSummary(inst));
    bind(card, "admission-cycle", inst.dataMode === "demo" ? "Демо-данные · " + text(inst.programs[0] && inst.programs[0].admissionCycle)
      : "Данные " + Data.CYCLE_DATA + " · id " + inst.id);
    const link = $('[data-action="open-institution"]', card);
    link.dataset.id = inst.id;
    link.setAttribute("aria-label", "Подробнее: " + inst.name);
    return card;
  });
  $("#catalog-list").replaceChildren(...cards);
}

function loadCatalog() {
  catalogLoad = "loading";
  catalogError = null;
  renderCatalog();
  Data.loadCatalog()
    .then((result) => {
      catalogResult = result;
      catalogLoad = "loaded";
      cycleCache.clear();
    })
    .catch((error) => {
      catalogLoad = "error";
      catalogError = error;
    })
    .finally(render);
}

/* ---------- профиль ---------- */
function renderProfile() {
  const form = $("#profile-form");
  for (const key of PROFILE_KEYS) form.elements[key].value = state.profile[key] || "";
  $("#profile-error").hidden = !storageBlocked;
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
  if (!quota || quota.total === null || quota.total === undefined) return MISSING;
  const parts = [];
  for (const [lang, count] of Object.entries(quota.byLanguage || {})) parts.push(lang + ": " + (count === null ? MISSING : count));
  return quota.total + " " + plural(quota.total, "место", "места", "мест") + (parts.length ? " (" + parts.join(", ") + ")" : "");
}
function sourceItem(source) {
  const item = clone("source-template");
  bind(item, "source-label", text(source.label));
  setLink($('[data-bind="source-link"]', item), source.url, "открыть");
  bind(item, "source-year", source.year ? "· " + source.year : "· год: " + MISSING.toLowerCase());
  bind(item, "source-confidence", CONFIDENCE_LABEL[source.confidence] || "достоверность: " + MISSING.toLowerCase());
  return item;
}

function renderCheck() {
  const program = selectedProgram();
  const inst = program && institutionById(program.institutionId);
  $("#check-empty").hidden = !!program;
  $("#check-content").hidden = !program;
  if (!program) return;

  const isDemo = program.dataMode === "demo";
  const content = $("#check-content");
  bind(content, "admission-cycle", "Приём " + text(program.admissionCycle) + (isDemo ? " · Демо" : ""));
  bind(content, "institution-name", inst.name);
  bind(content, "program-name", program.name + (program.code && !isDemo ? " · код " + program.code : ""));

  const programSelect = $("#program-selection");
  programSelect.replaceChildren(...inst.programs.map((item) => {
    const lang = item.languages && item.languages.length ? " — " + item.languages.join(", ") : "";
    return new Option(item.name + lang, item.id);
  }));
  programSelect.value = program.id;
  const cycleSelect = $("#cycle-selection");
  cycleSelect.replaceChildren(...cyclesFor(program).map((cycle) =>
    new Option(cycle + (cycle === Data.CYCLE_DATA && !isDemo ? " (приём завершён, архив)" : cycle === Data.CYCLE_NEXT && !isDemo ? " (следующий приём)" : ""), cycle)));
  cycleSelect.value = program.admissionCycle;

  const facts = $("#program-facts");
  facts.replaceChildren();
  addFact(facts, "ID программы", program.id);
  addFact(facts, "Регион и город", text(program.region) + " · " + text(program.city));
  addFact(facts, "Квота " + text(program.quota && program.quota.cycle || program.admissionCycle), quotaText(program.quota));
  if (program.previousQuota) addFact(facts, "Квота " + program.previousQuota.cycle + " (архив, справочно)", quotaText(program.previousQuota));
  addFact(facts, "Предметы", program.subjects && program.subjects.length ? program.subjects.join(", ") : MISSING);
  if (!isDemo) {
    addFact(facts, "При вузе", text(inst.attachedTo));
    addFact(facts, "Сайт вуза", safeUrl(inst.websiteUniversity) || MISSING);
    addFact(facts, "Сайт лицея", safeUrl(inst.websiteLyceum) || MISSING);
  }
  for (const info of (program.requirements || []).filter((item) => item.kind === "info")) {
    addFact(facts, info.label, MISSING + (info.note ? ". " + info.note : ""));
  }

  const demoNote = $("#program-demo-note");
  demoNote.hidden = !isDemo;
  demoNote.textContent = isDemo ? (program.demoNotice || "Демо") + ". Карточка показывает сценарий, а не реальные условия приёма." : "";

  const sources = (program.sources || []).filter(Boolean);
  $("#program-sources").replaceChildren(...sources.map(sourceItem));
  $("#program-sources-empty").hidden = sources.length > 0;

  const results = evaluate(program, state.profile);
  $("#requirement-list").replaceChildren(...results.map((item) => {
    const row = clone("requirement-template");
    row.dataset.status = item.status;
    bind(row, "label", item.label);
    bind(row, "reason", item.reason + (item.optional ? " Необязательное условие." : ""));
    bind(row, "status-label", STATUS_LABEL[item.status] || MISSING);
    const source = item.source;
    setLink($('[data-bind="source"]', row), source && source.url, "Источник: " + text(source && source.label) + (source && source.year ? " (" + source.year + ")" : ""));
    return row;
  }));

  $('[data-action="create-plan"]').textContent = state.plans[storageKey(program)] ? "Открыть план" : "Создать план";
}

/* ---------- план ---------- */
function deadlineView(plan) {
  const app = plan.application;
  if (app.state === "closed") return { kind: "closed", label: closedLabel(plan) };
  if (app.state === "open" || app.state === "not-open") {
    const task = plan.tasks.find((item) => item.deadline && item.deadline.state === "open");
    return { kind: "confirmed", label: task ? "до " + formatDeadline(task.deadline.date) : "Приём открыт" };
  }
  const archived = plan.tasks.map((item) => item.deadline && item.deadline.archive).find(Boolean);
  if (archived) return { kind: "archived", label: "Дата уточняется · в " + archived.cycle + " было до " + formatDeadline(archived.date) + " (архив)" };
  return { kind: "unknown", label: "Дата уточняется" };
}
function closedLabel(plan) {
  const program = programFor(plan.programId, plan.cycle);
  const close = program && program.applicationWindow && program.applicationWindow.close;
  return "Приём закрыт (" + plan.cycle + (close ? ", до " + formatDeadline(close) : "") + ")";
}
function taskStatusLabel(task) {
  if (task.doneBy === "profile") return "Выполнено (по профилю)";
  if (task.doneBy === "user") return "Отмечено вами";
  return STATUS_LABEL[task.status] || MISSING;
}
function taskDeadlineText(deadline) {
  if (!deadline) return "";
  if (deadline.state === "open") return " Срок: " + formatDeadline(deadline.date) + ".";
  if (deadline.state === "closed") return " Срок истёк: " + formatDeadline(deadline.date) + " (" + deadline.cycle + ").";
  if (deadline.state === "personal") return " Личный срок: " + formatDeadline(deadline.date) + ".";
  return deadline.archive ? " Срок: дата уточняется (архив " + deadline.archive.cycle + ": " + formatDeadline(deadline.archive.date) + ")." : "";
}

function activePlanEntry() {
  const plans = savedPlans();
  return { plans, entry: plans.find(({ key }) => key === state.activePlan) || plans[plans.length - 1] || null };
}

function renderPlan() {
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
    new Option(institutionById(item.institutionId).name + " — " + item.name + " (" + item.admissionCycle + ")", key)));
  picker.value = entry.key;

  const content = $("#plan-content");
  bind(content, "admission-cycle", "Приём " + text(program.admissionCycle) + (program.dataMode === "demo" ? " · Демо" : ""));
  bind(content, "institution-name", inst.name);
  bind(content, "program-name", program.name);
  bind(content, "plan-progress", plan.progress.done + " из " + plan.progress.total);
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
    bind(row, "label", task.label);
    bind(row, "reason", (task.doneBy === "user" ? "Отмечено вручную — это ваша отметка, а не данные профиля. " : "") + task.reason + taskDeadlineText(task.deadline));
    bind(row, "status-label", taskStatusLabel(task));
    return row;
  }));

  const next = plan.tasks.find((task) => !task.done);
  $("#plan-next-step").textContent = next ? next.label : "Все задачи выполнены.";
  const deadline = deadlineView(plan);
  const deadlineNode = $("#plan-deadline");
  deadlineNode.dataset.deadlineKind = deadline.kind;
  deadlineNode.textContent = deadline.label;
  const personal = plan.tasks.map((task) => task.deadline).filter((d) => d && d.state === "personal").sort((a, b) => a.date.localeCompare(b.date))[0];
  $("#plan-personal-deadline").textContent = personal ? formatDeadline(personal.date) : "Не задан";

  const app = plan.application;
  const url = app.canApply ? safeUrl(app.url) : null;
  setLink($("#application-link"), url, "Открыть официальный портал");
  let status;
  if (app.state === "closed") status = closedLabel(plan) + ". Подать заявку на этот цикл уже нельзя.";
  else if (url) status = "Подача через официальный ресурс.";
  else status = "Адрес подачи уточняется." + (app.portal ? " Справочно: портал " + app.portal + " (ссылка не подтверждена)." : "");
  $("#submission-status").textContent = status;

  const mark = $('[data-action="mark-submitted"]');
  mark.checked = !!plan.userSubmitted;
  const note = $("#submission-user-note");
  note.hidden = !plan.userSubmitted;
  note.textContent = plan.userSubmitted
    ? "Ваша отметка" + (plan.userSubmitted.at ? " от " + new Date(plan.userSubmitted.at).toLocaleDateString("ru-RU") : "") + ". Это не номер заявки и не ответ портала."
    : "";
}

/* ---------- маршрутизация ---------- */
function currentRoute() {
  const requested = location.hash.slice(1);
  return Object.hasOwn(ROUTES, requested) ? requested : "catalog";
}

function render() {
  const route = currentRoute();
  $("#location").textContent = ROUTES[route];
  for (const link of $$(".main-nav a")) {
    if (link.dataset.route === route) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  for (const screen of $$(".screen", main)) screen.hidden = screen.id !== route;
  ({ catalog: renderCatalog, profile: renderProfile, check: renderCheck, plan: renderPlan })[route]();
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
    state.selectedProgram = inst.programs[0] ? inst.programs[0].id : "";
    state.selectedCycle = "";
    save();
    go("check");
  } else if (action === "retry-catalog") {
    loadCatalog();
  } else if (action === "fill-demo-profile") {
    const form = $("#profile-form");
    for (const [key, value] of Object.entries(DEMO_PROFILE)) form.elements[key].value = value;
    form.elements.grade.focus();
    $("#profile-feedback").hidden = false;
    $("#profile-feedback").textContent = "Демо-профиль заполнен. Нажмите «Сохранить профиль».";
  } else if (action === "create-plan") {
    const program = selectedProgram();
    if (!program) return;
    const existed = !!state.plans[storageKey(program)];
    persistPlan(program, makePlan(program));
    save();
    announce(existed ? "План открыт" : "План создан");
    go("plan");
  }
});

main.addEventListener("submit", (event) => {
  if (event.target.id === "catalog-filters") { event.preventDefault(); renderCatalog(); return; }
  if (event.target.id !== "profile-form") return;
  event.preventDefault();
  const form = event.target;
  state.profile = cleanProfile(Object.fromEntries(PROFILE_KEYS.map((key) => [key, form.elements[key].value])));
  const ok = save();
  $("#profile-error").hidden = ok;
  const feedback = $("#profile-feedback");
  feedback.hidden = !ok;
  feedback.textContent = ok ? "Профиль сохранён." : "";
  if (ok) announce("Профиль сохранён");
});

main.addEventListener("input", (event) => {
  if (event.target.id === "catalog-search") renderCatalog(false);
});

main.addEventListener("reset", (event) => {
  if (event.target.id === "catalog-filters") setTimeout(renderCatalog);
});

main.addEventListener("change", (event) => {
  const target = event.target;
  if (target.closest("#catalog-filters")) {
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
    const plan = Logic.setManualMark(makePlan(entry.program), target.dataset.task, target.checked, new Date().toISOString());
    persistPlan(entry.program, plan);
    if (save()) announce(target.checked ? "Задача отмечена" : "Отметка снята");
    renderPlan();
    $(`[data-task="${CSS.escape(target.dataset.task)}"]`)?.focus();
  } else if (target.dataset.action === "mark-submitted") {
    const { entry } = activePlanEntry();
    if (!entry) return;
    const plan = Logic.setUserSubmitted(makePlan(entry.program), target.checked, new Date().toISOString());
    persistPlan(entry.program, plan);
    if (save()) announce(target.checked ? "Подача отмечена (личная отметка)" : "Отметка о подаче снята");
    renderPlan();
  }
});

window.addEventListener("hashchange", render);

/* ---------- запуск ---------- */
mount();
try {
  const probe = "qadam.storage-probe";
  localStorage.setItem(probe, "1");
  localStorage.removeItem(probe);
} catch {
  setStorageWarning(true);
}
render();
loadCatalog();
