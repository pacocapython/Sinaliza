import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

// Custo do scrypt. Os valores ficam gravados em cada hash, então dá para aumentar no futuro.
const PARAMS = { N: 2 ** 15, r: 8, p: 1 };
const KEY_LENGTH = 64;
const MAX_MEMORY = 64 * 1024 * 1024;

export const SESSION_DAYS = 30;

/** Gera o hash da senha: scrypt$N$r$p$sal$hash (base64). A senha em si nunca é guardada. */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, { ...PARAMS, maxmem: MAX_MEMORY });
  return `scrypt$${PARAMS.N}$${PARAMS.r}$${PARAMS.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const [scheme, N, r, p, saltB64, keyB64] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltB64 || !keyB64) return false;
  const params = { N: Number(N), r: Number(r), p: Number(p) };
  if (!Number.isInteger(params.N) || params.N > 2 ** 17 || !Number.isInteger(params.r) || !Number.isInteger(params.p)) return false;
  const salt = Buffer.from(saltB64, 'base64');
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scrypt(password.normalize('NFKC'), salt, expected.length, { ...params, maxmem: MAX_MEMORY });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

let dummyHash;
/** Gasta o mesmo tempo de uma verificação real, para o login não revelar quais e-mails existem. */
export async function fakeVerify(password) {
  dummyHash ??= await hashPassword('senha-falsa-para-igualar-o-tempo');
  await verifyPassword(password, dummyHash);
}

export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token) => createHash('sha256').update(token).digest('hex');

export function bearerToken(req) {
  const match = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(req.get('authorization') || '');
  return match ? match[1] : null;
}

/** Retorna a conta ligada ao token da requisição, ou null. */
export async function authenticate(req, repo) {
  const token = bearerToken(req);
  if (!token) return null;
  return (await repo.getSessionUser(hashToken(token))) ?? null;
}

/** Cria uma sessão e devolve o token (só o hash vai para o banco). */
export async function startSession(repo, userId) {
  const token = newToken();
  await repo.createSession(hashToken(token), userId, SESSION_DAYS);
  return { token, expiresAt: new Date(Date.now() + SESSION_DAYS * 86400000).toISOString() };
}
