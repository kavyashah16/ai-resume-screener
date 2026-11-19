import { loginSchema, registerSchema } from '@screener/shared';
import { Router, type RequestHandler } from 'express';
import type { TokenService } from '../lib/jwt.js';
import {
  clearSessionCookie,
  getUserId,
  requireAuth,
  setSessionCookie,
  type SessionCookieConfig,
} from '../middleware/auth.js';
import type { AuthService } from '../services/auth-service.js';

interface AuthRouterDeps {
  auth: AuthService;
  tokens: TokenService;
  cookie: SessionCookieConfig;
  /** Applied to register and login. */
  rateLimit: RequestHandler;
}

export function authRouter({ auth, tokens, cookie, rateLimit }: AuthRouterDeps): Router {
  const router = Router();

  router.post('/register', rateLimit, async (req, res) => {
    const user = await auth.register(registerSchema.parse(req.body));
    setSessionCookie(res, await tokens.sign({ userId: user.id }), tokens.maxAgeMs, cookie);
    res.status(201).json({ user });
  });

  router.post('/login', rateLimit, async (req, res) => {
    const user = await auth.login(loginSchema.parse(req.body));
    setSessionCookie(res, await tokens.sign({ userId: user.id }), tokens.maxAgeMs, cookie);
    res.json({ user });
  });

  router.post('/logout', (_req, res) => {
    clearSessionCookie(res, cookie);
    res.status(204).end();
  });

  router.get('/me', requireAuth(tokens), async (req, res) => {
    res.json({ user: await auth.getById(getUserId(req)) });
  });

  return router;
}
