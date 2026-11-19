import { jwtVerify, SignJWT } from 'jose';

const ALG = 'HS256';
const ISSUER = 'ai-resume-screener';

export interface SessionClaims {
  userId: string;
}

export class TokenService {
  private readonly key: Uint8Array;

  constructor(
    secret: string,
    private readonly ttlSeconds: number,
  ) {
    this.key = new TextEncoder().encode(secret);
  }

  get maxAgeMs(): number {
    return this.ttlSeconds * 1000;
  }

  sign(claims: SessionClaims): Promise<string> {
    return new SignJWT({})
      .setProtectedHeader({ alg: ALG })
      .setSubject(claims.userId)
      .setIssuer(ISSUER)
      .setIssuedAt()
      .setExpirationTime(`${this.ttlSeconds}s`)
      .sign(this.key);
  }

  /** Returns the claims, or null for any invalid/expired token. */
  async verify(token: string): Promise<SessionClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: [ALG], issuer: ISSUER });
      return payload.sub ? { userId: payload.sub } : null;
    } catch {
      return null;
    }
  }
}
