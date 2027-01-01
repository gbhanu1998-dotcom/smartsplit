// runs each new file in migrations/ once, in order. Vercel runs it before every live release
import { readdirSync, readFileSync } from 'node:fs'
import pg from 'pg'
export async function migrate(url = process.env.DATABASE_URL) {
  const db = new pg.Client(url); await db.connect()
  try {
    await db.query('BEGIN'); await db.query('SELECT pg_advisory_xact_lock(42)')
    await db.query('CREATE TABLE IF NOT EXISTS schema_steps(name text PRIMARY KEY, done_at timestamptz NOT NULL DEFAULT now())')
    const done = new Set((await db.query('SELECT name FROM schema_steps')).rows.map(r => r.name)), dir = new URL('./migrations/', import.meta.url), ran = []
    for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) if (!done.has(f)) {
      await db.query(readFileSync(new URL(f, dir), 'utf8')); await db.query('INSERT INTO schema_steps(name) VALUES($1)', [f]); ran.push(f)
    }
    await db.query('COMMIT'); return ran
  } catch (e) { await db.query('ROLLBACK'); throw e } finally { await db.end() }
}
if (process.argv[1]?.endsWith('migrate.mjs')) {
  // preview copies can share the live database, so only the live release may change it
  if (process.env.VERCEL && process.env.VERCEL_ENV !== 'production') console.log('preview: database left alone')
  else console.log('database steps run:', (await migrate()).join(', ') || 'none')
}
