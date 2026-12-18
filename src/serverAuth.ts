import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Auth } from 'firebase-admin/auth';
import { NextFunction, Request, RequestHandler, Response } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';

export type UserRole = 'citizen' | 'officer' | 'engineer' | 'admin';

export interface AuthenticatedUser {
  uid: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

export interface VerifiedFirebaseToken {
  uid: string;
  role?: unknown;
}

type TokenVerifier = (token: string) => Promise<VerifiedFirebaseToken>;

const invalidTokenCodes = new Set([
  'auth/argument-error',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/invalid-id-token',
  'auth/user-disabled',
  'auth/user-not-found',
]);

function isUserRole(role: unknown): role is UserRole {
  return role === 'citizen'
    || role === 'officer'
    || role === 'engineer'
    || role === 'admin';
}

function getRole(token: VerifiedFirebaseToken): UserRole | null {
  if (token.role === undefined) {
    return 'citizen';
  }
  return isUserRole(token.role) ? token.role : null;
}

function getFirebaseAuth(): Auth {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) {
    throw new Error('FIREBASE_PROJECT_ID is required for API authentication.');
  }

  const appName = 'civicloop-admin';
  const existingApp = getApps().find((app) => app.name === appName);
  const adminApp = existingApp || initializeApp(
    { credential: applicationDefault(), projectId },
    appName
  );
  return getAuth(adminApp);
}

export const verifyFirebaseIdToken: TokenVerifier = async (token) => {
  return getFirebaseAuth().verifyIdToken(token, true);
};

export function createAuthMiddleware(verifyToken: TokenVerifier): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    const authorization = req.get('authorization');
    const match = authorization?.match(/^Bearer\s+([^\s]+)$/i);
    if (!match) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    try {
      const decodedToken = await verifyToken(match[1]);
      const role = getRole(decodedToken);
      if (!role) {
        return res.status(403).json({ error: 'Unrecognized account role.' });
      }

      req.authUser = {
        uid: decodedToken.uid,
        role,
      };
      next();
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error
        ? error.code
        : undefined;
      if (typeof code === 'string' && invalidTokenCodes.has(code)) {
        return res.status(401).json({ error: 'Invalid or expired authentication token.' });
      }

      console.error('Firebase ID token verification is unavailable.', error);
      return res.status(503).json({ error: 'Authentication service unavailable.' });
    }
  };
}

export function createIntegrationTestTokenVerifier(secret:string):TokenVerifier {
  return async (token) => {
    const [payload,signature,...extra]=token.split('.');
    if(!payload||!signature||extra.length) throw new Error('Malformed integration test token.');
    const expected=createHmac('sha256',secret).update(payload).digest();
    let supplied:Buffer;
    try { supplied=Buffer.from(signature,'base64url'); } catch { throw new Error('Malformed integration test signature.'); }
    if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected)) throw new Error('Invalid integration test signature.');
    const claims=JSON.parse(Buffer.from(payload,'base64url').toString('utf8')) as {uid?:unknown;role?:unknown;expiresAt?:unknown};
    if(typeof claims.uid!=='string'||!claims.uid||typeof claims.expiresAt!=='number'||claims.expiresAt<=Date.now()) throw new Error('Expired or incomplete integration test token.');
    return {uid:claims.uid,role:claims.role};
  };
}

export const authenticate = createAuthMiddleware(verifyFirebaseIdToken);

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, res, next) => {
    if (!req.authUser || !roles.includes(req.authUser.role)) {
      return res.status(403).json({ error: 'Insufficient permissions.' });
    }
    next();
  };
}
