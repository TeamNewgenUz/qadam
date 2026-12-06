"use strict";

const main = document.querySelector("#main");
const state = loadState();
const labels = { catalog: "Каталог", profile: "Мой профиль", check: "Проверка", plan: "Мой план" };
const resultLabels = { done: "Выполнено", needed: "Нужно выполнить", unknown: "Нужно уточнить" };
let category = "all";
let toastTimer;
let lastPage;

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    announce("Не удалось сохранить изменения после перезагрузки.");
    return false;
  }
}

function announce(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 3500);
}

function selectedInstitution() {
  return institutions.find(({ id }) => id === state.selected);
}

function changePage(page) {
  if (location.hash === "#" + page) render();
  else location.hash = page;
}

function pageTitle(title, subtitle) {
  return `<div class="page-heading"><h1 tabindex="-1">${title}</h1><p>${subtitle}</p></div>`;
}

function tag(text, color = "mint") {
  return `<span class="tag ${color}">${text}</span>`;
}

function catalog() {
  const cards = institutions.filter((item) => category === "all" || item.category === category);
  return `
    <section class="hero">
      <div class="hero-copy">
        <h1 tabindex="-1">Твой следующий<br>шаг к поступлению</h1>
        <p>Выбери учреждение, проверь требования<br class="desktop-break"> и собери план с задачами и сроками.</p>
        <a href="#profile" class="button button-light">Заполнить профиль</a>
      </div>
      <div class="hero-art" aria-hidden="true"><span class="orbit"></span><span class="route"></span><span class="pin"><i></i></span><span class="marker marker-one"></span><span class="marker marker-two"></span></div>
    </section>
    <section aria-labelledby="catalog-title" class="catalog">
      <div class="section-heading"><div><h2 id="catalog-title">Куда поступать</h2><p>Демонстрационные учреждения, требования и даты.</p></div></div>
      <div class="filters" aria-label="Направления">
        ${[{ id: "all", name: "Все направления" }, ...categories].map((item) =>
          `<button type="button" class="filter" data-filter="${item.id}" aria-pressed="${category === item.id}">${item.name}</button>`).join("")}
      </div>
      <div class="card-grid">${cards.map((school) => {
        const group = categories.find((item) => item.id === school.category);
        return `<article class="school-card">
          <div class="card-top"><div class="school-icon" aria-hidden="true">${group.symbol}</div>${tag(school.city, "neutral")}</div>
          <h3>${school.name}</h3><p class="program">${school.program}</p><p>${school.description}</p>
          <div class="card-bottom"><span><span class="calendar-mark" aria-hidden="true">▦</span> ${formatDeadline(school.deadline)}</span>
          <button type="button" class="button button-outline" data-pick="${school.id}">Проверить условия</button></div>
        </article>`;
      }).join("")}</div>
    </section>`;
}

function profile() {
  const defaultOptions = [["", "Не указано"], ["yes", "Готово"], ["no", "Пока нет"]];
  return `${pageTitle("Мой профиль", "Эти данные нужны, чтобы сравнить твой профиль с условиями приёма.")}
    <div class="content-panel"><form id="profile-form">
      <div class="form-grid">${profileFields.map(({ key, label, options }) =>
        `<label>${label}<select name="${key}">${(options || defaultOptions).map(([value, text]) =>
          `<option value="${value}" ${state.profile[key] === value ? "selected" : ""}>${text}</option>`).join("")}</select></label>`).join("")}</div>
      <div class="form-actions">
        <button class="button" type="submit">Сохранить профиль</button>
        <button class="button button-outline" type="button" data-demo-profile>Заполнить демо-профиль</button>
      </div>
    </form></div>`;
}

function emptyView(title, subtitle) {
  return `${pageTitle(title, subtitle)}<div class="content-panel empty"><a class="button" href="#catalog">Открыть каталог</a></div>`;
}

function check() {
  const school = selectedInstitution();
  if (!school) return emptyView("Проверка профиля", "Выбери учреждение, чтобы сверить профиль с требованиями.");
  const results = evaluate(school, state.profile);
  return `${pageTitle("Проверка профиля", school.name + " · " + school.program)}
    <div class="content-panel" aria-label="Условия приёма">
      <div class="panel-header"><h2>Условия приёма</h2>${tag("Демо-данные", "neutral")}</div>
      <ul class="requirements">${results.map((item) =>
        `<li><span>${item.label}</span>${tag(resultLabels[item.status], item.status)}</li>`).join("")}</ul>
      <div class="form-actions">
        <button class="button" type="button" data-create-plan>${state.plans[school.id] ? "Открыть план" : "Создать план"}</button>
        <a class="button button-outline" href="#profile">Изменить профиль</a>
      </div>
    </div>`;
}

function plan() {
  const active = institutions.filter(({ id }) => state.plans[id]);
  if (!active.length) return emptyView("Мой план", "Проверь требования учреждения и создай первый план поступления.");
  const school = active.find(({ id }) => state.selected === id) || active[0];
  const steps = planSteps(school, state.profile, state.plans[school.id]);
  const total = steps.filter(({ done }) => done).length;
  const next = steps.find(({ done }) => !done);
  return `${pageTitle("Мой план", "Задачи и дедлайны для подачи заявки.")}
    ${active.length > 1 ? `<label class="plan-select">Учреждение<select id="active-plan">${active.map((item) =>
      `<option value="${item.id}" ${item.id === school.id ? "selected" : ""}>${item.name}</option>`).join("")}</select></label>` : ""}
    <section class="content-panel">
      <div class="panel-header"><h2>${school.name}</h2>${tag("Демо-данные", "neutral")}</div>
      <div class="progress-label"><span>Выполнено задач</span><strong>${total} из ${steps.length}</strong></div>
      <progress aria-label="Прогресс плана" value="${total}" max="${steps.length}"></progress>
      <div class="deadline">
        <strong>${next ? "Следующий шаг · " + next.label : "Все задачи выполнены"}</strong>
        <span>Срок подачи по демо-сценарию · ${formatDeadline(school.deadline)}</span>
      </div>
      <ul class="requirements task-list">${steps.map((step) =>
        `<li><label><input type="checkbox" data-task="${step.id}" data-school="${school.id}" ${step.done ? "checked" : ""} ${step.status === "done" ? "disabled" : ""}>
           <span>${step.label}</span></label>${step.status === "done" ? tag("Из профиля", "done") : ""}</li>`).join("")}</ul>
    </section>`;
}

function render() {
  const requested = location.hash.slice(1);
  const page = Object.hasOwn(labels, requested) ? requested : "catalog";
  document.querySelector("#location").textContent = labels[page];
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === "#" + page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  main.innerHTML = ({ catalog, profile, check, plan })[page]();
  if (lastPage && lastPage !== page) {
    window.scrollTo(0, 0);
    main.querySelector("h1")?.focus({ preventScroll: true });
  }
  lastPage = page;
}

main.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.filter) {
    category = button.dataset.filter;
    render();
    main.querySelector(`[data-filter="${category}"]`)?.focus();
  } else if (button.dataset.pick) {
    state.selected = button.dataset.pick;
    save();
    changePage("check");
  } else if (Object.hasOwn(button.dataset, "demoProfile")) {
    const form = button.form;
    for (const [name, value] of Object.entries({ grade: "grade9", schoolRecord: "no", photo: "yes", certificate: "" })) {
      form.elements[name].value = value;
    }
    form.elements[0].focus();
  } else if (Object.hasOwn(button.dataset, "createPlan")) {
    const school = selectedInstitution();
    if (school) {
      state.plans[school.id] = buildPlan(school, state.plans[school.id]);
      save();
      changePage("plan");
    }
  }
});

main.addEventListener("submit", (event) => {
  if (event.target.id !== "profile-form") return;
  event.preventDefault();
  state.profile = Object.fromEntries(new FormData(event.target));
  if (save()) announce("Профиль сохранён");
  changePage(selectedInstitution() ? "check" : "catalog");
});

main.addEventListener("change", ({ target }) => {
  if (target.id === "active-plan") {
    state.selected = target.value;
    save();
    render();
    document.querySelector("#active-plan")?.focus();
  } else if (target.dataset.task) {
    const { school, task } = target.dataset;
    state.plans[school][task] = target.checked;
    if (save()) announce(target.checked ? "Задача выполнена" : "Задача снова открыта");
    render();
    main.querySelector(`[data-task="${task}"]`)?.focus();
  }
});

window.addEventListener("hashchange", render);
render();
