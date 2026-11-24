// Creates all tables and the first Admin user. Safe to run twice.
import fs from 'node:fs';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const url = process.env.DATABASE_URL;
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!url || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error('Missing DATABASE_URL, ADMIN_EMAIL or ADMIN_PASSWORD in .env.local');
  process.exit(1);
}
if (ADMIN_PASSWORD.length < 8) { console.error('ADMIN_PASSWORD must be at least 8 characters'); process.exit(1); }

const ssl = /supabase|pooler|neon\.tech|sslmode=require/.test(url) ? { rejectUnauthorized: false } : false;
const db = new pg.Client({ connectionString: url, ssl });
await db.connect();

const { rows } = await db.query("SELECT to_regclass('public.users') AS t");
if (rows[0].t) {
  console.log('Tables already exist, skipping schema.');
} else {
  await db.query(fs.readFileSync(process.env.SCHEMA_FILE || 'db/schema.sql', 'utf8'));
  console.log('Schema created.');
}

// Apply any new database changes. Each file runs once and is remembered.
await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
const done = new Set((await db.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
for (const f of fs.existsSync('db/migrations') ? fs.readdirSync('db/migrations').filter((x) => x.endsWith('.sql')).sort() : []) {
  if (done.has(f)) continue;
  await db.query(fs.readFileSync(`db/migrations/${f}`, 'utf8'));
  await db.query('INSERT INTO schema_migrations(name) VALUES ($1)', [f]);
  console.log(`Database update applied: ${f}`);
}

const admins = await db.query("SELECT 1 FROM users u JOIN roles r ON r.id=u.role_id WHERE r.code='admin'");
if (admins.rowCount === 0) {
  const hash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  await db.query(
    "INSERT INTO users(email, password_hash, role_id, must_change_password) SELECT $1, $2, id, TRUE FROM roles WHERE code='admin'",
    [ADMIN_EMAIL, hash]
  );
  console.log(`Admin created: ${ADMIN_EMAIL} (you must change the password at first login).`);
} else {
  console.log('An Admin already exists.');
}
await db.end();
