import { randomUUID } from 'node:crypto';
import type { Pool, QueryResultRow } from 'pg';
import { conflictError, unauthorizedError } from '../../lib/errors.ts';
import { hashPassword, verifyPassword } from '../../lib/password.ts';
import {
  createRefreshToken,
  hashRefreshToken,
  signAccessToken,
  type Role,
  type TokenSettings,
} from '../../lib/tokens.ts';
import type { LoginInput, RegisterInput } from './schemas.ts';

export interface AuthDependencies {
  db: Pick<Pool, 'query' | 'connect'>;
  token: TokenSettings;
  refreshTtlDays: number;
}

type Run = <R extends QueryResultRow>(
  text: string,
  values?: unknown[],
) => Promise<{ rows: R[] }>;

type UserRow = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  password_hash: string;
  role: Role;
  status: string;
};

type TokenRow = {
  id: string;
  user_id: string;
  family_id: string;
  used_at: Date | null;
  revoked_at: Date | null;
  expired: boolean;
};

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

const USER_COLUMNS = 'id, full_name, email, phone, password_hash, role, status';

const publicUser = (row: UserRow) => ({
  id: row.id,
  fullName: row.full_name,
  email: row.email,
  phone: row.phone,
  role: row.role,
});

const hasCode = (error: unknown, code: string) =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === code;

async function issueTokens(
  run: Run,
  deps: AuthDependencies,
  user: UserRow,
  familyId: string,
): Promise<Tokens> {
  const refresh = createRefreshToken();
  await run(
    `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(days => $4))`,
    [user.id, familyId, refresh.hash, deps.refreshTtlDays],
  );
  const accessToken = await signAccessToken({ userId: user.id, role: user.role }, deps.token);

  return { accessToken, refreshToken: refresh.token, expiresIn: deps.token.ttlSeconds };
}

export async function register(deps: AuthDependencies, input: RegisterInput) {
  const run: Run = (text, values) => deps.db.query(text, values);
  const passwordHash = await hashPassword(input.password);

  let user: UserRow | undefined;
  try {
    // The role is never read from the request: new accounts are customers.
    const result = await run<UserRow>(
      `INSERT INTO users (full_name, email, phone, password_hash)
       VALUES ($1, $2, $3, $4) RETURNING ${USER_COLUMNS}`,
      [input.fullName, input.email, input.phone ?? null, passwordHash],
    );
    user = result.rows[0];
  } catch (error) {
    if (hasCode(error, '23505')) {
      throw conflictError('An account with this email or phone already exists', 'ACCOUNT_EXISTS');
    }
    throw error;
  }
  if (!user) throw new Error('Registration returned no user');

  return { user: publicUser(user), tokens: await issueTokens(run, deps, user, randomUUID()) };
}

// Checked even for unknown emails, so response time does not reveal which emails exist.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword('dummy-password-for-timing'));

export async function login(deps: AuthDependencies, input: LoginInput) {
  const run: Run = (text, values) => deps.db.query(text, values);
  const { rows } = await run<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE lower(email) = $1`,
    [input.email],
  );
  const user = rows[0];

  const valid = await verifyPassword(user?.password_hash ?? (await getDummyHash()), input.password);
  if (!user || !valid || user.status !== 'active') {
    throw unauthorizedError('Invalid email or password');
  }

  return { user: publicUser(user), tokens: await issueTokens(run, deps, user, randomUUID()) };
}

const revokeFamily = (run: Run, familyId: string) =>
  run('UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL', [
    familyId,
  ]);

// Returns null when the token cannot be used. Runs inside a transaction.
async function rotate(run: Run, deps: AuthDependencies, token: string): Promise<Tokens | null> {
  // Locking the row makes two requests with the same token wait for each other.
  const { rows } = await run<TokenRow>(
    `SELECT id, user_id, family_id, used_at, revoked_at, expires_at <= now() AS expired
     FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`,
    [hashRefreshToken(token)],
  );
  const row = rows[0];
  if (!row) return null;

  // A used or revoked token coming back means it may have been stolen.
  if (row.used_at || row.revoked_at) {
    await revokeFamily(run, row.family_id);
    return null;
  }
  if (row.expired) return null;

  const found = await run<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [row.user_id]);
  const user = found.rows[0];
  if (!user || user.status !== 'active') return null;

  await run('UPDATE refresh_tokens SET used_at = now() WHERE id = $1', [row.id]);
  return issueTokens(run, deps, user, row.family_id);
}

export async function refresh(deps: AuthDependencies, token: string): Promise<Tokens> {
  const client = await deps.db.connect();
  const run: Run = (text, values) => client.query(text, values);

  let tokens: Tokens | null;
  try {
    await client.query('BEGIN');
    tokens = await rotate(run, deps, token);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  if (!tokens) throw unauthorizedError('Invalid refresh token');
  return tokens;
}

// Always succeeds, so it does not reveal whether a token existed.
export async function logout(deps: AuthDependencies, token: string): Promise<void> {
  await deps.db.query(
    `UPDATE refresh_tokens SET revoked_at = now()
     WHERE revoked_at IS NULL
       AND family_id = (SELECT family_id FROM refresh_tokens WHERE token_hash = $1)`,
    [hashRefreshToken(token)],
  );
}

export async function getProfile(deps: AuthDependencies, userId: string) {
  const { rows } = await deps.db.query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE id = $1`,
    [userId],
  );
  const user = rows[0];
  if (!user || user.status !== 'active') throw unauthorizedError();

  return publicUser(user);
}
