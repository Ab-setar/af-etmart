import { createHash, randomBytes } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';

export const ROLES = ['customer', 'seller', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export interface AccessClaims {
  userId: string;
  role: Role;
}

export interface TokenSettings {
  secret: string;
  ttlSeconds: number;
}

const ISSUER = 'af-etmart';
const AUDIENCE = 'af-etmart-api';
const encode = (secret: string) => new TextEncoder().encode(secret);

export function signAccessToken(claims: AccessClaims, settings: TokenSettings): Promise<string> {
  const now = Math.floor(Date.now() / 1000);

  return new SignJWT({ role: claims.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(now + settings.ttlSeconds)
    .sign(encode(settings.secret));
}

// Throws when the token is invalid, expired or tampered with.
export async function verifyAccessToken(token: string, secret: string): Promise<AccessClaims> {
  const { payload } = await jwtVerify(token, encode(secret), {
    algorithms: ['HS256'],
    issuer: ISSUER,
    audience: AUDIENCE,
  });

  const role = ROLES.find((candidate) => candidate === payload.role);
  if (!payload.sub || !role) throw new Error('Token is missing required claims');

  return { userId: payload.sub, role };
}

export const hashRefreshToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

// The token goes to the client once. Only its hash is stored.
export function createRefreshToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashRefreshToken(token) };
}
