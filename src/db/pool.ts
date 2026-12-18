import pg from 'pg';

const { Pool } = pg;

let pool: pg.Pool | undefined;

export function getPool(): pg.Pool {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error('DATABASE_URL is required for PostgreSQL operations.');
  }

  const configuredMax = process.env.PG_POOL_MAX?.trim();
  const max = configuredMax ? Number(configuredMax) : 10;
  if (!Number.isInteger(max) || max < 1 || max > 100) {
    throw new Error('PG_POOL_MAX must be an integer between 1 and 100.');
  }

  pool = new Pool({
    connectionString,
    max,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    statement_timeout: 15000,
    application_name: 'civicloop-api',
    ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: true } : undefined,
  });
  pool.on('error', (error) => {
    console.error('Unexpected idle PostgreSQL client error.', error.message);
  });
  return pool;
}

export async function closePool(): Promise<void> {
  if (!pool) return;
  const activePool = pool;
  pool = undefined;
  await activePool.end();
}
