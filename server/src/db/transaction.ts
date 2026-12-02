import type { Pool, QueryResultRow } from 'pg';

export type Run = <R extends QueryResultRow>(
  text: string,
  values?: unknown[],
) => Promise<{ rows: R[] }>;

// Runs the work in one transaction: all of it is saved, or none of it.
export async function withTransaction<T>(
  db: Pick<Pool, 'connect'>,
  work: (run: Run) => Promise<T>,
): Promise<T> {
  const client = await db.connect();
  const run: Run = (text, values) => client.query(text, values);

  try {
    await client.query('BEGIN');
    const result = await work(run);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
