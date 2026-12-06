// api.js testi:  node --test backend/tests/Plans/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Api = require(path.join(__dirname, '..', '..', '..', 'api.js'));

function res(status, body) {
  const text = body === undefined ? '' : (typeof body === 'string' ? body : JSON.stringify(body));
  return { ok: status >= 200 && status < 300, status, text: async () => text };
}
function mock(handler) {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return handler(url, init, calls); };
  return { client: Api.createClient({ fetchImpl }), calls };
}

test('health(): hech qachon rad etilmaydi', async () => {
  assert.equal(await mock(() => res(200, { data: { status: 'ok' } })).client.health(), true);
  assert.equal(await mock(() => { throw new TypeError('Failed to fetch'); }).client.health(), false);
  assert.equal(await mock(() => res(404, '<html>')).client.health(), false);
  assert.equal(await mock(() => res(200, 'not json')).client.health(), false);
  assert.equal(await mock(() => res(500, { error: { code: 'server_error', message: 'x' } })).client.health(), false);
  assert.equal(await Api.createClient({ fetchImpl: null }).health().catch(() => 'rejected'), false);   // fetch yo'q (eski brauzer)
});

test('GET: CSRF so‘ralmaydi; POST: token avtomatik olinadi va keshlanadi', async () => {
  const { client, calls } = mock((url, init) => {
    if (url === '/api/auth/csrf') return res(200, { data: { token: 'T1' } });
    return res(200, { data: { results: [], summary: {} } });
  });
  await client.catalog.meta();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].init.headers['X-CSRF-Token'], undefined);
  await client.evaluate({ programId: 'AL-01:3910002' });
  await client.evaluate({ programId: 'AL-01:3910002' });
  assert.deepEqual(calls.map((c) => c.url), ['/api/catalog/meta', '/api/auth/csrf', '/api/evaluate', '/api/evaluate']);
  assert.equal(calls[2].init.headers['X-CSRF-Token'], 'T1');
  assert.equal(calls[2].init.credentials, 'same-origin');
  assert.equal(JSON.parse(calls[2].init.body).programId, 'AL-01:3910002');
});

test('csrf_failed: token yangilanib, bir marta qayta uriniladi', async () => {
  let n = 0;
  const { client, calls } = mock((url, init) => {
    if (url === '/api/auth/csrf') return res(200, { data: { token: 'T' + (++n) } });
    return init.headers['X-CSRF-Token'] === 'T2' ? res(200, { data: { ok: 1 } }) : res(403, { error: { code: 'csrf_failed', message: 'x' } });
  });
  assert.deepEqual(await client.profile.put({ grade: 'grade9' }), { ok: 1 });
  assert.equal(n, 2);
  assert.equal(calls.filter((c) => c.url === '/api/profile').length, 2);
});

test('xato javoblari QadamApiError ga aylanadi (status, code, message, details)', async () => {
  const { client } = mock(() => res(422, { error: { code: 'validation_failed', message: 'Проверьте поля.', details: { fields: { grade: 'invalid_value' } } } }));
  await assert.rejects(client.profile.get(), (e) => {
    assert.ok(e instanceof Api.QadamApiError);
    assert.equal(e.status, 422); assert.equal(e.code, 'validation_failed'); assert.equal(e.details.fields.grade, 'invalid_value');
    return true;
  });
  const net = mock(() => { throw new TypeError('x'); }).client;
  await assert.rejects(net.plans.list(), (e) => e instanceof Api.QadamApiError && e.status === 0 && e.code === 'network_error');
  await assert.rejects(mock(() => res(200, '<html>')).client.plans.list(), (e) => e.code === 'bad_response');
  await assert.rejects(mock(() => res(502, '<html>')).client.plans.list(), (e) => e instanceof Api.QadamApiError && e.status === 502);
});

test('me(): 401 -> null; boshqa xato rad etiladi', async () => {
  assert.equal(await mock(() => res(401, { error: { code: 'unauthorized', message: 'x' } })).client.me(), null);
  assert.deepEqual(await mock(() => res(200, { data: { user: { id: 1, email: 'a@b.uz' } } })).client.me(), { id: 1, email: 'a@b.uz' });
  await assert.rejects(mock(() => res(500, { error: { code: 'server_error', message: 'x' } })).client.me(), (e) => e.status === 500);
});

test('kalit va ID lar URL-encode qilinadi; query parametrlar', async () => {
  const { client, calls } = mock((url) => (url === '/api/auth/csrf' ? res(200, { data: { token: 't' } }) : res(200, { data: [], meta: { total: 0 } })));
  const key = 'AL-01|AL-01:3940000:ingliz-tili|2026/2027';
  await client.plans.mark(key, 'photo', true);
  assert.equal(calls[1].url, '/api/plans/' + encodeURIComponent(key) + '/marks');
  assert.equal(calls[1].url.includes('|'), false);
  const r = await client.catalog.institutions({ category: 'lyceum', q: "o'zbek", region: '', page: 2 });
  assert.equal(calls[calls.length - 1].url, "/api/catalog/institutions?category=lyceum&q=o'zbek&page=2".replace("'", encodeURIComponent("'")));
  assert.deepEqual(r.meta, { total: 0 });
  await client.catalog.program('AL-01:3910002', '2027/2028');
  assert.equal(calls[calls.length - 1].url, '/api/catalog/programs/AL-01%3A3910002?cycle=2027%2F2028');
  assert.equal(client.planKey({ institutionId: 'AL-01', id: 'AL-01:3910002', admissionCycle: '2026/2027' }), 'AL-01|AL-01:3910002|2026/2027');
});

test('login/logout sessiyani almashtiradi: keyingi POST yangi CSRF oladi', async () => {
  let n = 0;
  const { client, calls } = mock((url) => (url === '/api/auth/csrf' ? res(200, { data: { token: 'T' + (++n) } }) : res(200, { data: { user: { id: 1 } } })));
  await client.login('a@b.uz', 'x');
  await client.plans.submitted('k', true);
  assert.equal(n, 2);
  assert.equal(calls.filter((c) => c.url === '/api/auth/csrf').length, 2);
});
