import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { AppError } from './config.ts';
export const randomToken = () => randomBytes(32).toString('base64url');
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
type ScryptCost = { ln: number; r: number; p: number };
// Hashes written before the cost was stored (scrypt$salt$hash) used N=2^15, r=8, p=1.
const LEGACY_COST: ScryptCost = { ln: 15, r: 8, p: 1 };
// OWASP's current minimum for scrypt: N=2^17 (128 MiB), r=8, p=1. New hashes store their cost so it can be raised again later.
export const PASSWORD_COST: ScryptCost = { ln: 17, r: 8, p: 1 };
function derive(password: string, salt: string, cost: ScryptCost): Promise<Buffer> {
  // scrypt needs 128 * N * r bytes; maxmem leaves headroom above that.
  const maxmem = 256 * 2 ** cost.ln * cost.r;
  return new Promise((resolve, reject) => scrypt(password, salt, 64, { N: 2 ** cost.ln, r: cost.r, p: cost.p, maxmem }, (error, key) => error ? reject(error) : resolve(key)));
}
function parseHash(encoded: string): { cost: ScryptCost; salt: string; hash: string } | null {
  const parts = encoded.split('$');
  if (parts[0] !== 'scrypt') return null;
  let cost = LEGACY_COST; let rest = parts.slice(1);
  if (parts.length === 4) {
    const match = /^ln=(\d{2}),r=(\d{1,2}),p=(\d)$/.exec(parts[1]); if (!match) return null;
    cost = { ln: Number(match[1]), r: Number(match[2]), p: Number(match[3]) }; rest = parts.slice(2);
    if (cost.ln < 14 || cost.ln > 20 || cost.r < 1 || cost.r > 16 || cost.p < 1) return null;
  } else if (parts.length !== 3) return null;
  const [salt, hash] = rest;
  if (!/^[a-f\d]{32}$/.test(salt || '') || !/^[a-f\d]{128}$/.test(hash || '')) return null;
  return { cost, salt, hash };
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex'); const { ln, r, p } = PASSWORD_COST;
  return `scrypt$ln=${ln},r=${r},p=${p}$${salt}$${(await derive(password, salt, PASSWORD_COST)).toString('hex')}`;
}
// True for hashes made with a lower cost than today's, so they can be upgraded at the next successful login.
export function needsRehash(encoded: string) {
  const parsed = parseHash(encoded); if (!parsed) return false;
  const { ln, r, p } = parsed.cost;
  return ln < PASSWORD_COST.ln || r < PASSWORD_COST.r || p < PASSWORD_COST.p;
}
export async function verifyPassword(password: string, encoded: string) {
  const parsed = parseHash(encoded); if (!parsed) return false;
  const candidate = await derive(password, parsed.salt, parsed.cost);
  return timingSafeEqual(candidate, Buffer.from(parsed.hash, 'hex'));
}
// Key rotation: TOKEN_ENCRYPTION_KEY_VERSION names the key that seals new values (default 1). Each version reads
// TOKEN_ENCRYPTION_KEY_V<n>; version 1 falls back to TOKEN_ENCRYPTION_KEY. Older versions stay configured until their values are resealed.
function currentKeyVersion() {
  const version = Number(process.env.TOKEN_ENCRYPTION_KEY_VERSION || 1);
  if (!Number.isInteger(version) || version < 1 || version > 999) throw new AppError('A proteção das credenciais OAuth ainda não foi configurada no servidor.', 503);
  return version;
}
function encryptionKey(version = 1) {
  const configured = process.env[`TOKEN_ENCRYPTION_KEY_V${version}`] || (version === 1 ? process.env.TOKEN_ENCRYPTION_KEY : '');
  const key = Buffer.from(configured || '', 'base64');
  if (key.length !== 32) throw new AppError('A proteção das credenciais OAuth ainda não foi configurada no servidor.', 503);
  return key;
}
// Sealed values look like v1.<iv>.<tag>.<data>: the version names the key, and the context (table, row and column) is
// authenticated data, so a value copied into another row or column no longer opens.
const SEALED = /^v(\d{1,3})\.([\w-]{16})\.([\w-]{22})\.([\w-]*)$/;
export function sealToken(value: string, context: string) {
  const version = currentKeyVersion();
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', encryptionKey(version), iv, { authTagLength: 16 });
  cipher.setAAD(Buffer.from(context, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [`v${version}`, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}
export function openToken(value: string, context: string) {
  const sealed = SEALED.exec(value);
  // Values written before versioning (<iv>.<tag>.<data>, no context) still open; they are sealed again at their next write.
  if (!sealed) return decrypt(value);
  const [, version, iv, tag, encrypted] = sealed;
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey(Number(version)), Buffer.from(iv, 'base64url'), { authTagLength: 16 });
  cipher.setAAD(Buffer.from(context, 'utf8')); cipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([cipher.update(Buffer.from(encrypted, 'base64url')), cipher.final()]).toString('utf8');
}
// Context strings: one per stored secret, naming where it lives.
export const tokenContext = (table: string, row: string, column: string) => `${table}:${row}:${column}`;
export function encrypt(value: string) {
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return [iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}
export function decrypt(value: string) {
  const [iv, tag, encrypted] = value.split('.');
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'));
  cipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([cipher.update(Buffer.from(encrypted, 'base64url')), cipher.final()]).toString('utf8');
}
