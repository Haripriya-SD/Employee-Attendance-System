import pg from 'pg';

// Return DATE columns as plain 'YYYY-MM-DD' text (avoids timezone shifts)
pg.types.setTypeParser(1082, (v) => v);

const url = process.env.DATABASE_URL || '';
const useSsl = /supabase|pooler|neon\.tech|sslmode=require/.test(url);
const g = globalThis;

export const pool =
  g._hrmsPool ??
  (g._hrmsPool = new pg.Pool({
    connectionString: url,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: 5,
  }));

export const q = (text, params) => pool.query(text, params).then((r) => r.rows);

export const audit = (userId, action, entity, entityId, values) =>
  q(
    'INSERT INTO audit_logs(user_id, action, entity, entity_id, new_values) VALUES ($1,$2,$3,$4,$5)',
    [userId, action, entity, entityId, values ? JSON.stringify(values) : null]
  );
