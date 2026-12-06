"use strict";

const STORAGE_KEY = "qadam.demo.v1";

function loadState(storage) {
  const empty = { profile: {}, selected: "", plans: {} };
  try {
    const saved = JSON.parse((storage ?? localStorage).getItem(STORAGE_KEY));
    if (!saved || typeof saved.profile !== "object" || !saved.profile ||
        typeof saved.plans !== "object" || !saved.plans) return empty;
    return saved;
  } catch {
    return empty;
  }
}

function evaluate(institution, profile) {
  return institution.requirements.map((requirement) => {
    const value = profile[requirement.field];
    let status = "unknown";
    if (value) status = requirement.accepted.includes(value) ? "done" : "needed";
    return { ...requirement, status };
  });
}

function buildPlan(institution, existing = {}) {
  return Object.fromEntries(institution.requirements.map(({ id }) => [id, existing[id] === true]));
}

function planSteps(institution, profile, overrides) {
  return evaluate(institution, profile).map((requirement) => ({
    ...requirement,
    done: overrides[requirement.id] === true || requirement.status === "done"
  }));
}

function formatDeadline(date) {
  const day = new Date(date + "T00:00:00Z");
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric", month: "long", year: "numeric", timeZone: "UTC"
  }).format(day);
}
