#!/usr/bin/env node
/*
 * Generates the JS->PHP parity fixtures for the catalog (data.js is the source of truth):
 *   backend/tests/fixtures/catalog-filters.json     filterInstitutions cases -> expected institution ids (ordered)
 *   backend/tests/fixtures/catalog-next-cycle.json  programForCycle(..., '2027/2028') for every program
 * Run from the repository root:  node backend/tests/fixtures/gen-catalog-parity.js
 * Then:                          php backend/tests/Catalog/run.php
 */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../../..');
const D = require(path.join(root, 'data.js'));
const raw = JSON.parse(fs.readFileSync(path.join(root, 'akademik_litseylar_uz.json'), 'utf8'));

const real = D.normalizeLyceums(raw);
const list = real.institutions.concat(D.demoInstitutions());

// ---- filters -------------------------------------------------------------------------------
const regions = D.listRegions(list);
const sample = list.find((i) => i.category === 'lyceum' && i.programs.length > 1);
const cases = [
  ['no filters'],
  ['category lyceum', { category: 'lyceum' }],
  ['category presidential', { category: 'presidential' }],
  ['category university', { category: 'university' }],
  ['mode catalog', { mode: 'catalog' }],
  ['mode demo', { mode: 'demo' }],
  ['mode demo + category lyceum is empty', { mode: 'demo', category: 'lyceum' }],
  ['region only', { region: 'Toshkent shahri' }],
  ['region folds case', { region: 'TOSHKENT SHAHRI' }],
  ['region with apostrophe', { region: regions.find((r) => /['ʻ‘’ʼ]/.test(r)) || regions[0] }],
  ['unknown region', { region: 'Yoq viloyat' }],
  ['category + region AND', { category: 'lyceum', region: 'Toshkent shahri' }],
  ['q ascii apostrophe', { q: "o'zbekiston" }],
  ['q modifier letter turned comma', { q: 'oʻzbekiston' }],
  ['q left quote', { q: 'o‘zbekiston' }],
  ['q right quote', { q: 'o’zbekiston' }],
  ['q modifier apostrophe', { q: 'oʼzbekiston' }],
  ['q upper case', { q: 'OʻZBEKISTON' }],
  ['q by institution id', { q: 'al-08' }],
  ['q by program code', { q: '3940000' }],
  ['q by program name', { q: sample.programs[0].name }],
  ['q by city', { q: sample.city || 'toshkent' }],
  ['q by attachedTo', { q: (list.find((i) => i.attachedTo) || { attachedTo: 'universitet' }).attachedTo }],
  ['q no match', { q: 'zzzz-no-such-thing' }],
  ['q wildcard chars are literal', { q: '_%' }],
  ['q with surrounding spaces', { q: '  islomshunoslik  ' }],
  ['q + category + region', { q: 'matematika', category: 'lyceum', region: 'Toshkent shahri' }],
  ['q + mode demo', { q: 'demo', mode: 'demo' }],
  ['q matches demo program', { q: 'DEMO-PM' }],
  ['category university + region', { category: 'university', region: 'Toshkent shahri' }],
].map(([name, f]) => {
  f = f || {};
  const ids = D.filterInstitutions(list, { category: f.category, region: f.region, query: f.q, dataMode: f.mode }).map((i) => i.id);
  return { name, params: f, ids };
});
if (cases.length < 25) throw new Error('need >= 25 filter cases');

// ---- next cycle ----------------------------------------------------------------------------
const NEXT = D.CYCLE_NEXT;
const pick = (p) => ({
  id: p.id, admissionCycle: p.admissionCycle, cycleState: p.cycleState, quota: p.quota,
  previousQuota: p.previousQuota === undefined ? null : p.previousQuota,
  deadline: p.deadline === undefined ? null : p.deadline,
  applicationWindow: p.applicationWindow === undefined ? null : p.applicationWindow,
  applicationUrl: p.applicationUrl === undefined ? null : p.applicationUrl,
  requirements: p.requirements.map((r) => ({
    id: r.id, confidence: r.confidence, deadline: r.deadline === undefined ? null : r.deadline,
    archivedDeadlines: r.archivedDeadlines || [], scope: r.scope || null,
  })),
});
const programs = [];
list.forEach((inst) => inst.programs.forEach((p) => programs.push(pick(D.programForCycle(p, NEXT, raw)))));

const out = (name, data) => fs.writeFileSync(path.join(__dirname, name), JSON.stringify(data, null, 1) + '\n');
out('catalog-filters.json', { source: 'data.js filterInstitutions', total: list.length, cases });
out('catalog-next-cycle.json', { source: 'data.js programForCycle', cycle: NEXT, count: programs.length, programs });
console.log(`catalog-filters.json: ${cases.length} cases; catalog-next-cycle.json: ${programs.length} programs`);
