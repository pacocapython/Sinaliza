import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';

let server;
let base;
const uid = 'aaaaaaaa-1111-2222-3333-bbbbbbbbbbbb';

before(async () => {
  const { app } = await createApp({ DB_PROVIDER: 'memory', NODE_ENV: 'test' });
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const get = (p) => fetch(base + p).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));
const send = (method, p, body) =>
  fetch(base + p, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({
    status: r.status,
    body: await r.json().catch(() => null)
  }));

test('health', async () => {
  const r = await get('/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.provider, 'memory');
});

test('lista sinais e busca ignorando acentos', async () => {
  assert.equal((await get('/api/signs')).body.length, 25);
  const r = await get('/api/signs?q=agua');
  assert.ok(r.body.some((s) => s.id === 'agua'));
  const c = await get('/api/signs?category=saude');
  assert.ok(c.body.length > 0 && c.body.every((s) => s.category === 'saude'));
});

test('sinal inexistente e id inválido', async () => {
  assert.equal((await get('/api/signs/nao-existe')).status, 404);
  assert.equal((await get('/api/signs/A%20B')).status, 400);
});

test('favoritos: adicionar, listar, remover', async () => {
  assert.equal((await send('PUT', `/api/users/${uid}/favorites/agua`)).status, 204);
  assert.deepEqual((await get(`/api/users/${uid}/favorites`)).body, ['agua']);
  assert.equal((await send('PUT', `/api/users/${uid}/favorites/inexistente`)).status, 404);
  assert.equal((await send('DELETE', `/api/users/${uid}/favorites/agua`)).status, 204);
  assert.deepEqual((await get(`/api/users/${uid}/favorites`)).body, []);
});

test('tentativas: valida e grava', async () => {
  assert.equal((await send('POST', `/api/users/${uid}/attempts`, { lessonId: 'licao-basico', score: 9, total: 5 })).status, 400);
  assert.equal((await send('POST', `/api/users/${uid}/attempts`, { lessonId: 'licao-x', score: 1, total: 5 })).status, 404);
  assert.equal((await send('POST', `/api/users/${uid}/attempts`, { lessonId: 'licao-basico', score: 4, total: 5 })).status, 201);
  const list = (await get(`/api/users/${uid}/attempts`)).body;
  assert.equal(list.length, 1);
  assert.equal(list[0].score, 4);
});

test('apagar dados do usuário', async () => {
  await send('PUT', `/api/users/${uid}/favorites/casa`);
  assert.equal((await send('DELETE', `/api/users/${uid}`)).status, 204);
  assert.deepEqual((await get(`/api/users/${uid}/favorites`)).body, []);
  assert.deepEqual((await get(`/api/users/${uid}/attempts`)).body, []);
});

test('feedback valida mensagem', async () => {
  assert.equal((await send('POST', '/api/feedback', { message: 'a' })).status, 400);
  assert.equal((await send('POST', '/api/feedback', { message: 'Gostei muito do app' })).status, 201);
});

test('assistente: valida entrada e avisa quando a IA não está configurada', async () => {
  assert.equal((await send('POST', '/api/assistant', { message: '' })).status, 400);
  assert.equal((await send('POST', '/api/assistant', { message: 'oi', history: [{ role: 'system', content: 'x' }] })).status, 400);
  assert.equal((await send('POST', '/api/assistant', { message: 'Como se diz água?' })).status, 503);
});

test('serve o frontend e cabeçalhos de segurança', async () => {
  const r = await fetch(base + '/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.match(await r.text(), /Sinaliza/);
});

// ---------------- Contas ----------------
const auth = (token) => ({ Authorization: `Bearer ${token}` });
const call = (method, p, body, token) =>
  fetch(base + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? auth(token) : {}) },
    body: body ? JSON.stringify(body) : undefined
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

test('contas: cadastro valida dados, recusa e-mail repetido e guarda favoritos anônimos', async () => {
  const anon = 'cccccccc-1111-2222-3333-dddddddddddd';
  await send('PUT', `/api/users/${anon}/favorites/agua`);

  assert.equal((await send('POST', '/api/auth/register', { name: 'Ana', email: 'ana@exemplo.com', password: '123' })).status, 400);
  assert.equal((await send('POST', '/api/auth/register', { name: 'Ana', email: 'sem-arroba', password: 'senha-forte-1' })).status, 400);

  const ok = await send('POST', '/api/auth/register', { name: 'Ana', email: 'Ana@Exemplo.com', password: 'senha-forte-1', anonymousId: anon });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.user.email, 'ana@exemplo.com');
  assert.ok(ok.body.token.length >= 40);
  assert.equal('passwordHash' in ok.body.user, false);

  assert.equal((await send('POST', '/api/auth/register', { name: 'Outra', email: 'ana@exemplo.com', password: 'senha-forte-2' })).status, 409);

  // favoritos do aparelho foram para a conta e saíram do código anônimo
  const mine = await call('GET', `/api/users/${ok.body.user.id}/favorites`, null, ok.body.token);
  assert.deepEqual(mine.body, ['agua']);
  assert.deepEqual((await get(`/api/users/${anon}/favorites`)).body, []);
});

test('contas: login, me, proteção dos dados, logout e exclusão', async () => {
  const reg = await send('POST', '/api/auth/register', { name: 'Bruno', email: 'bruno@exemplo.com', password: 'outra-senha-9' });
  const { id } = reg.body.user;

  // dados de conta exigem login
  assert.equal((await get(`/api/users/${id}/favorites`)).status, 401);
  assert.equal((await call('PUT', `/api/users/${id}/favorites/agua`, null, 'x'.repeat(43))).status, 401);

  // login errado e certo (mesma mensagem para e-mail inexistente)
  const bad = await send('POST', '/api/auth/login', { email: 'bruno@exemplo.com', password: 'errada-errada' });
  const ghost = await send('POST', '/api/auth/login', { email: 'ninguem@exemplo.com', password: 'errada-errada' });
  assert.equal(bad.status, 401);
  assert.equal(ghost.status, 401);
  assert.equal(bad.body.error, ghost.body.error);

  const login = await send('POST', '/api/auth/login', { email: 'BRUNO@exemplo.com', password: 'outra-senha-9' });
  assert.equal(login.status, 200);
  const token = login.body.token;

  assert.equal((await call('GET', '/api/auth/me', null, token)).body.user.name, 'Bruno');
  assert.equal((await call('PUT', `/api/users/${id}/favorites/agua`, null, token)).status, 204);

  // outra conta não acessa os dados do Bruno
  const other = await send('POST', '/api/auth/register', { name: 'Carla', email: 'carla@exemplo.com', password: 'mais-uma-senha' });
  assert.equal((await call('GET', `/api/users/${id}/favorites`, null, other.body.token)).status, 401);

  // logout invalida só aquele token
  assert.equal((await call('POST', '/api/auth/logout', null, token)).status, 204);
  assert.equal((await call('GET', '/api/auth/me', null, token)).status, 401);
  assert.equal((await call('GET', '/api/auth/me', null, reg.body.token)).status, 200);

  // excluir conta apaga tudo e o login deixa de funcionar
  assert.equal((await call('DELETE', '/api/auth/me', null, reg.body.token)).status, 204);
  assert.equal((await call('GET', '/api/auth/me', null, reg.body.token)).status, 401);
  assert.equal((await send('POST', '/api/auth/login', { email: 'bruno@exemplo.com', password: 'outra-senha-9' })).status, 401);
});

test('contas: o app continua funcionando sem conta', async () => {
  const anon = 'eeeeeeee-1111-2222-3333-ffffffffffff';
  assert.equal((await send('PUT', `/api/users/${anon}/favorites/agua`)).status, 204);
  assert.deepEqual((await get(`/api/users/${anon}/favorites`)).body, ['agua']);
  assert.equal((await get('/api/auth/me')).status, 401);
});
