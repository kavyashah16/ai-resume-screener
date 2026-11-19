import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import { UnauthorizedError } from '../lib/errors.js';
import type { TokenService } from '../lib/jwt.js';

export const SESSION_COOKIE = 'rs_session';

export interface SessionCookieConfig {
  secure: boolean;
}

function cookieOptions(config: SessionCookieConfig): CookieOptions {
  return {
    httpOnly: true,
    secure: config.secure,
    // Lax: not sent on cross-site POST/PATCH/DELETE, which blocks CSRF on mutating routes.
    sameSite: 'lax',
    path: '/api',
  };
}

export function setSessionCookie(
  res: Response,
  token: string,
  maxAgeMs: number,
  config: SessionCookieConfig,
): void {
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(config), maxAge: maxAgeMs });
}

export function clearSessionCookie(res: Response, config: SessionCookieConfig): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions(config));
}

/** Rejects with 401 unless a valid session cookie is present. Sets `req.auth`. */
export function requireAuth(tokens: TokenService): RequestHandler {
  return async (req, _res, next) => {
    const token: unknown = (req.cookies as Record<string, unknown> | undefined)?.[SESSION_COOKIE];
    const claims = typeof token === 'string' ? await tokens.verify(token) : null;
    if (!claims) {
      next(new UnauthorizedError());
      return;
    }
    req.auth = { userId: claims.userId };
    next();
  };
}

/** The authenticated recruiter's id. Only call behind `requireAuth`. */
export function getUserId(req: Request): string {
  if (!req.auth) throw new UnauthorizedError();
  return req.auth.userId;
}
