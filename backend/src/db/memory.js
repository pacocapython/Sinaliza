import { loadSeed, normalize } from '../../data/seed.js';
import { DuplicateEmailError } from './errors.js';

const publicSign = ({ searchText, ...sign }) => sign;

/** Repositório em memória: ótimo para desenvolvimento e testes. Os dados somem ao reiniciar. */
export class MemoryRepository {
  provider = 'memory';

  constructor() {
    this.data = loadSeed();
    this.favorites = new Map(); // userId -> Set(signId)
    this.attempts = []; // { userId, lessonId, score, total, createdAt }
    this.feedback = [];
    this.users = new Map(); // id -> { id, name, email, passwordHash, createdAt, lastLoginAt }
    this.sessions = new Map(); // tokenHash -> { userId, expiresAt }
  }

  async ping() {
    return true;
  }

  async listCategories() {
    return [...this.data.categories].sort((a, b) => a.sortOrder - b.sortOrder).map(({ sortOrder, ...c }) => c);
  }

  async listSigns({ q, category, limit = 200 } = {}) {
    const term = normalize(q);
    return this.data.signs
      .filter((s) => (!category || s.category === category) && (!term || s.searchText.includes(term)))
      .sort((a, b) => a.word.localeCompare(b.word, 'pt-BR'))
      .slice(0, limit)
      .map(publicSign);
  }

  async getSign(id) {
    const sign = this.data.signs.find((s) => s.id === id);
    return sign ? publicSign(sign) : null;
  }

  async listLessons() {
    return [...this.data.lessons].sort((a, b) => a.sortOrder - b.sortOrder).map(({ sortOrder, ...l }) => l);
  }

  async listPhrases() {
    return this.data.phrases;
  }

  async listFavorites(userId) {
    return [...(this.favorites.get(userId) ?? [])];
  }

  async addFavorite(userId, signId) {
    if (!this.favorites.has(userId)) this.favorites.set(userId, new Set());
    this.favorites.get(userId).add(signId);
  }

  async removeFavorite(userId, signId) {
    this.favorites.get(userId)?.delete(signId);
  }

  async listAttempts(userId) {
    return this.attempts
      .filter((a) => a.userId === userId)
      .slice(-100)
      .reverse()
      .map(({ userId: _u, ...a }) => a);
  }

  async saveAttempt(userId, { lessonId, score, total }) {
    this.attempts.push({ userId, lessonId, score, total, createdAt: new Date().toISOString() });
  }

  async deleteUserData(userId) {
    this.favorites.delete(userId);
    this.attempts = this.attempts.filter((a) => a.userId !== userId);
  }

  async addFeedback({ userId, message, contact }) {
    this.feedback.push({ userId, message, contact, createdAt: new Date().toISOString() });
  }

  // ---- Contas ----
  async createUser({ id, name, email, passwordHash }) {
    const key = email.toLowerCase();
    if ([...this.users.values()].some((u) => u.email === key)) throw new DuplicateEmailError();
    const now = new Date().toISOString();
    this.users.set(id, { id, name, email: key, passwordHash, createdAt: now, lastLoginAt: null });
    return { id, name, email: key };
  }

  async getUserByEmail(email) {
    const key = email.toLowerCase();
    return [...this.users.values()].find((u) => u.email === key) ?? null;
  }

  async getUserById(id) {
    return this.users.get(id) ?? null;
  }

  async touchLogin(userId) {
    const user = this.users.get(userId);
    if (user) user.lastLoginAt = new Date().toISOString();
  }

  async createSession(tokenHash, userId, days) {
    this.sessions.set(tokenHash, { userId, expiresAt: Date.now() + days * 86400000 });
  }

  async getSessionUser(tokenHash) {
    const session = this.sessions.get(tokenHash);
    if (!session) return null;
    if (session.expiresAt <= Date.now()) {
      this.sessions.delete(tokenHash);
      return null;
    }
    const user = this.users.get(session.userId);
    return user ? { id: user.id, name: user.name, email: user.email } : null;
  }

  async deleteSession(tokenHash) {
    this.sessions.delete(tokenHash);
  }

  async deleteExpiredSessions() {
    for (const [hash, s] of this.sessions) if (s.expiresAt <= Date.now()) this.sessions.delete(hash);
  }

  async deleteAccount(userId) {
    await this.deleteUserData(userId);
    for (const f of this.feedback) if (f.userId === userId) f.userId = null;
    for (const [hash, s] of this.sessions) if (s.userId === userId) this.sessions.delete(hash);
    this.users.delete(userId);
  }

  /** Move favoritos e pontuações do código anônimo do aparelho para a conta. */
  async mergeUserData(fromId, toId) {
    if (fromId === toId) return;
    const from = this.favorites.get(fromId);
    if (from) {
      if (!this.favorites.has(toId)) this.favorites.set(toId, new Set());
      for (const signId of from) this.favorites.get(toId).add(signId);
      this.favorites.delete(fromId);
    }
    for (const a of this.attempts) if (a.userId === fromId) a.userId = toId;
  }

  async seed() {
    this.data = loadSeed();
  }
}
