import pg from 'pg';
import { hashPassword } from '../src/lib/password.ts';

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase() ?? '';
const password = process.env.ADMIN_PASSWORD ?? '';
const url = process.env.DATABASE_URL;
if (!url || !/^[^\s@]+@[^\s@]+$/.test(email) || password.length < 10 || password.length > 128) {
  console.error('Set DATABASE_URL, ADMIN_EMAIL and ADMIN_PASSWORD (10 to 128 characters).');
  process.exit(1);
}
const ssl = process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : false;
const client = new pg.Client({ connectionString: url, ssl });
try {
  await client.connect();
  const result = await client.query(
    `INSERT INTO users (full_name, email, password_hash, role) VALUES ($1, $2, $3, 'admin') ON CONFLICT DO NOTHING RETURNING id`,
    [process.env.ADMIN_NAME?.trim() || 'Administrator', email, await hashPassword(password)],
  );
  console.log(result.rows.length ? 'Administrator created' : 'A user with this email already exists');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.end();
}
