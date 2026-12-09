import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import type { WamDatabase } from './db/database.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: {
    userId: number;
    username: string;
    role: string;
    tokenHash: string;
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function hashSessionToken(token: string, sessionSecret: string): string {
  return crypto.createHmac('sha256', sessionSecret).update(token).digest('hex');
}

export function getEnvAdminPassword(): string {
  return (process.env.WAM_ADMIN_PASSWORD || '').trim();
}

export class AuthService {
  private readonly db: WamDatabase;
  public readonly sessionSecret: string;
  private readonly sessionTtlMs = 1000 * 60 * 60 * 12; // 12 hours

  constructor(db: WamDatabase, sessionSecret?: string) {
    this.db = db;
    this.sessionSecret =
      sessionSecret && sessionSecret.length >= 16
        ? sessionSecret
        : process.env.WAM_SESSION_SECRET && process.env.WAM_SESSION_SECRET.length >= 16
          ? process.env.WAM_SESSION_SECRET
          : crypto.randomBytes(32).toString('hex');
  }

  public getAuthStatus(): { needsSetup: boolean; envPasscodeConfigured: boolean } {
    const envPass = getEnvAdminPassword();
    const adminCount = this.db.getAdminCount();
    return {
      needsSetup: envPass.length === 0 && adminCount === 0,
      envPasscodeConfigured: envPass.length > 0,
    };
  }

  public setupFirstAdmin(username: string, password: string): { token: string; username: string; expiresAt: string } {
    const envPass = getEnvAdminPassword();
    if (envPass.length > 0) {
      throw new Error('ADMIN_ALREADY_CONFIGURED_VIA_ENV');
    }
    if (this.db.getAdminCount() > 0) {
      throw new Error('ADMIN_ALREADY_CLAIMED');
    }
    const passwordHash = hashPassword(password);
    const userId = this.db.createAdminUser(username, passwordHash);
    return this.issueSession(userId, username);
  }

  public login(username: string, password: string): { token: string; username: string; expiresAt: string } | null {
    const admin = this.db.getAdminByUsername(username);
    if (admin && verifyPassword(password, admin.password_hash)) {
      return this.issueSession(admin.id, admin.username);
    }

    const envPass = getEnvAdminPassword();
    if (envPass.length > 0 && timingSafeStringEqual(password, envPass)) {
      if (!admin) {
        const userId = this.db.createAdminUser(username, hashPassword(envPass));
        return this.issueSession(userId, username);
      }
      return this.issueSession(admin.id, admin.username);
    }

    return null;
  }

  private issueSession(userId: number, username: string): { token: string; username: string; expiresAt: string } {
    this.db.purgeExpiredSessions();
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashSessionToken(rawToken, this.sessionSecret);
    const expiresAt = new Date(Date.now() + this.sessionTtlMs).toISOString();
    this.db.createSession(tokenHash, userId, expiresAt);
    return { token: rawToken, username, expiresAt };
  }

  public verifyBearerToken(rawToken: string | undefined): {
    userId: number;
    username: string;
    role: string;
    tokenHash: string;
  } | null {
    if (!rawToken) return null;
    const tokenHash = hashSessionToken(rawToken, this.sessionSecret);
    const session = this.db.getSession(tokenHash);
    if (!session) return null;
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      this.db.deleteSession(tokenHash);
      return null;
    }
    return {
      userId: session.user_id,
      username: session.username,
      role: session.role,
      tokenHash,
    };
  }

  public logout(rawToken: string): void {
    const tokenHash = hashSessionToken(rawToken, this.sessionSecret);
    this.db.deleteSession(tokenHash);
  }

  public requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    const token = header && header.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
    const verified = this.verifyBearerToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Unauthorized: valid admin session required' });
      return;
    }
    req.authUser = verified;
    next();
  };
}

export const authRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please wait one minute.' },
});

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'API rate limit exceeded.' },
});
