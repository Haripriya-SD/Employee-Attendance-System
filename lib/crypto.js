import crypto from 'node:crypto';

export const hasKey = () => /^[0-9a-f]{64}$/i.test(process.env.ENCRYPTION_KEY || '');
const key = () => Buffer.from(process.env.ENCRYPTION_KEY, 'hex');

// AES-256-GCM for Aadhaar and bank account numbers
export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}
export function decrypt(s) {
  const [iv, tag, enc] = s.split('.').map((x) => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}
// Keyed hash: lets us detect duplicate Aadhaar numbers without storing them readable
export const hash = (text) => crypto.createHmac('sha256', key()).update(text).digest('hex');
