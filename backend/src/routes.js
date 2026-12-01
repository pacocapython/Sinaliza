import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { askAssistant } from './assistant.js';
import { DuplicateEmailError } from './db/errors.js';
import { authenticate, bearerToken, fakeVerify, hashPassword, hashToken, startSession, verifyPassword } from './auth.js';

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Identificadores: letras, números e hífen (UUID, slugs dos sinais etc.)
const userIdSchema = z.string().regex(/^[a-zA-Z0-9-]{8,64}$/, 'Identificador de usuário inválido.');
const slugSchema = z.string().regex(/^[a-z0-9-]{1,60}$/, 'Identificador inválido.');

const attemptSchema = z
  .object({
    lessonId: slugSchema,
    score: z.number().int().min(0).max(100),
    total: z.number().int().min(1).max(100)
  })
  .refine((a) => a.score <= a.total, { message: 'A pontuação não pode ser maior que o total.' });

const feedbackSchema = z.object({
  userId: userIdSchema.optional(),
  message: z.string().trim().min(3, 'Escreva uma mensagem.').max(1000, 'Mensagem muito longa (máx. 1000 caracteres).'),
  contact: z.string().trim().max(200).optional()
});

const emailSchema = z.string().trim().toLowerCase().max(254).email('Digite um e-mail válido.');
const passwordSchema = z
  .string()
  .min(8, 'A senha precisa ter pelo menos 8 caracteres.')
  .max(128, 'A senha pode ter no máximo 128 caracteres.');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Digite seu nome.').max(100, 'Nome muito longo.'),
  email: emailSchema,
  password: passwordSchema,
  anonymousId: userIdSchema.optional()
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Digite a senha.').max(128),
  anonymousId: userIdSchema.optional()
});

const assistantSchema = z.object({
  message: z.string().trim().min(1, 'Escreva uma mensagem.').max(500, 'Mensagem muito longa (máx. 500 caracteres).'),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(700) }))
    .max(6)
    .default([])
});

const signsQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  category: slugSchema.optional(),
  limit: z.coerce.number().int().min(1).max(500).optional()
});

class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues.map((i) => i.message);
    throw new HttpError(400, details[0] ?? 'Dados inválidos.', details);
  }
  return result.data;
}

export function buildRouter(repo, env = process.env) {
  const router = Router();

  const assistantLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 15,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Muitas perguntas seguidas. Aguarde um instante.' }
  });

  const feedbackLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Muitos envios. Tente novamente mais tarde.' }
  });

  // Tentativas de login erradas: limite por IP. Logins corretos não contam.
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Muitas tentativas de entrada. Aguarde alguns minutos.' }
  });

  const registerLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Muitos cadastros deste endereço. Tente novamente mais tarde.' }
  });

  const requireAuth = async (req) => {
    const user = await authenticate(req, repo);
    if (!user) throw new HttpError(401, 'Entre na sua conta para continuar.');
    return user;
  };

  // Leva para a conta os favoritos e pontuações feitos antes do cadastro/login neste aparelho.
  const adoptAnonymousData = async (anonymousId, userId) => {
    if (!anonymousId || anonymousId === userId) return;
    if (await repo.getUserById(anonymousId)) return; // nunca mescla de outra conta
    await repo.mergeUserData(anonymousId, userId);
  };

  const sessionResponse = async (user) => {
    const { token, expiresAt } = await startSession(repo, user.id);
    return { token, expiresAt, user: { id: user.id, name: user.name, email: user.email } };
  };

  // --- Contas (opcionais: o app funciona sem entrar) ------------
  router.post(
    '/auth/register',
    registerLimiter,
    asyncHandler(async (req, res) => {
      const { name, email, password, anonymousId } = parse(registerSchema, req.body);
      const passwordHash = await hashPassword(password);
      let user;
      try {
        user = await repo.createUser({ id: randomUUID(), name, email, passwordHash });
      } catch (err) {
        if (err instanceof DuplicateEmailError) throw new HttpError(409, 'Este e-mail já tem cadastro. Use "Entrar".');
        throw err;
      }
      await adoptAnonymousData(anonymousId, user.id);
      repo.deleteExpiredSessions().catch(() => {});
      res.status(201).json(await sessionResponse(user));
    })
  );

  router.post(
    '/auth/login',
    loginLimiter,
    asyncHandler(async (req, res) => {
      const { email, password, anonymousId } = parse(loginSchema, req.body);
      const user = await repo.getUserByEmail(email);
      // Mesma mensagem e mesmo tempo para e-mail inexistente ou senha errada.
      if (!user) {
        await fakeVerify(password);
        throw new HttpError(401, 'E-mail ou senha incorretos.');
      }
      if (!(await verifyPassword(password, user.passwordHash))) throw new HttpError(401, 'E-mail ou senha incorretos.');
      await repo.touchLogin(user.id);
      await adoptAnonymousData(anonymousId, user.id);
      repo.deleteExpiredSessions().catch(() => {});
      res.json(await sessionResponse(user));
    })
  );

  router.post(
    '/auth/logout',
    asyncHandler(async (req, res) => {
      const token = bearerToken(req);
      if (token) await repo.deleteSession(hashToken(token));
      res.status(204).end();
    })
  );

  router.get(
    '/auth/me',
    asyncHandler(async (req, res) => {
      res.json({ user: await requireAuth(req) });
    })
  );

  // Exclui a conta e tudo que está ligado a ela (favoritos, pontuações, sessões).
  router.delete(
    '/auth/me',
    asyncHandler(async (req, res) => {
      const user = await requireAuth(req);
      await repo.deleteAccount(user.id);
      res.status(204).end();
    })
  );

  router.get(
    '/health',
    asyncHandler(async (_req, res) => {
      let database = 'ok';
      try {
        await repo.ping();
      } catch {
        database = 'erro';
      }
      res.status(database === 'ok' ? 200 : 503).json({ status: database === 'ok' ? 'ok' : 'degradado', provider: repo.provider, database });
    })
  );

  router.get('/categories', asyncHandler(async (_req, res) => res.json(await repo.listCategories())));

  router.get(
    '/signs',
    asyncHandler(async (req, res) => {
      const query = parse(signsQuerySchema, req.query);
      res.json(await repo.listSigns(query));
    })
  );

  router.get(
    '/signs/:id',
    asyncHandler(async (req, res) => {
      const id = parse(slugSchema, req.params.id);
      const sign = await repo.getSign(id);
      if (!sign) throw new HttpError(404, 'Sinal não encontrado.');
      res.json(sign);
    })
  );

  router.get('/lessons', asyncHandler(async (_req, res) => res.json(await repo.listLessons())));
  router.get('/phrases', asyncHandler(async (_req, res) => res.json(await repo.listPhrases())));

  // --- Dados do usuário ------------------------------------------
  // Códigos anônimos (UUID do aparelho) continuam abertos. Se o id pertence a uma conta,
  // só quem entrou nela (token válido) acessa.
  router.use(
    '/users/:userId',
    asyncHandler(async (req, _res, next) => {
      const userId = parse(userIdSchema, req.params.userId);
      if (await repo.getUserById(userId)) {
        const user = await authenticate(req, repo);
        if (!user || user.id !== userId) throw new HttpError(401, 'Entre na sua conta para continuar.');
      }
      next();
    })
  );

  router.get(
    '/users/:userId/favorites',
    asyncHandler(async (req, res) => {
      const userId = parse(userIdSchema, req.params.userId);
      res.json(await repo.listFavorites(userId));
    })
  );

  router.put(
    '/users/:userId/favorites/:signId',
    asyncHandler(async (req, res) => {
      const userId = parse(userIdSchema, req.params.userId);
      const signId = parse(slugSchema, req.params.signId);
      if (!(await repo.getSign(signId))) throw new HttpError(404, 'Sinal não encontrado.');
      await repo.addFavorite(userId, signId);
      res.status(204).end();
    })
  );

  router.delete(
    '/users/:userId/favorites/:signId',
    asyncHandler(async (req, res) => {
      const userId = parse(userIdSchema, req.params.userId);
      const signId = parse(slugSchema, req.params.signId);
      await repo.removeFavorite(userId, signId);
      res.status(204).end();
    })
  );

  router.get(
    '/users/:userId/attempts',
    asyncHandler(async (req, res) => {
      const userId = parse(userIdSchema, req.params.userId);
      res.json(await repo.listAttempts(userId));
    })
  );

  router.post(
    '/users/:userId/attempts',
    asyncHandler(async (req, res) => {
      const userId = parse(userIdSchema, req.params.userId);
      const attempt = parse(attemptSchema, req.body);
      const lessons = await repo.listLessons();
      if (!lessons.some((l) => l.id === attempt.lessonId)) throw new HttpError(404, 'Lição não encontrada.');
      await repo.saveAttempt(userId, attempt);
      res.status(201).json({ ok: true });
    })
  );

  // Direito de exclusão (LGPD): apaga favoritos e pontuações do código anônimo.
  router.delete(
    '/users/:userId',
    asyncHandler(async (req, res) => {
      const userId = parse(userIdSchema, req.params.userId);
      await repo.deleteUserData(userId);
      res.status(204).end();
    })
  );

  router.post(
    '/assistant',
    assistantLimiter,
    asyncHandler(async (req, res) => {
      const data = parse(assistantSchema, req.body);
      let answer;
      try {
        answer = await askAssistant(data, repo, env);
      } catch (err) {
        console.error('Assistente:', err.message);
        throw new HttpError(502, 'O assistente não respondeu agora. Tente de novo.');
      }
      if (answer === null) throw new HttpError(503, 'Assistente de IA não configurado neste servidor.');
      res.json(answer);
    })
  );

  router.post(
    '/feedback',
    feedbackLimiter,
    asyncHandler(async (req, res) => {
      const data = parse(feedbackSchema, req.body);
      if (data.userId && (await repo.getUserById(data.userId))) {
        // id de conta só vale com login; senão, grava sem identificar
        const user = await authenticate(req, repo);
        if (!user || user.id !== data.userId) data.userId = undefined;
      }
      await repo.addFeedback(data);
      res.status(201).json({ ok: true });
    })
  );

  return router;
}

export { HttpError };
