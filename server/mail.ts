import { createHash, randomBytes } from 'node:crypto';
import nodemailer from 'nodemailer';
import { sql } from './db.ts';

/**
 * Password-reset mail. Env: SMTP_HOST, SMTP_PORT (default 587), SMTP_USER, SMTP_PASS, SMTP_SECURE ("1" for port 465),
 * MAIL_FROM (the admin address, e.g. "ZangTi Fayul <admin@zangti.in>").
 * Without SMTP_HOST and MAIL_FROM, mail goes to a clearly labelled local outbox and the reset link is shown on screen.
 */
export const RESET_MINUTES = 30;

sql.exec(`
  CREATE TABLE IF NOT EXISTS reset_tokens (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, to_addr TEXT NOT NULL, from_addr TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, at INTEGER NOT NULL);
`);

export const mailConfigured = () => !!(process.env.SMTP_HOST && process.env.MAIL_FROM);
const FROM = () => process.env.MAIL_FROM ?? 'ZangTi Fayul <admin@zangti.in>';
const sha = (t: string) => createHash('sha256').update(t).digest('hex');

export function issueResetToken(userId: string): string {
  const token = randomBytes(32).toString('base64url');
  sql.prepare('UPDATE reset_tokens SET used = 1 WHERE user_id = ?').run(userId);
  sql.prepare('INSERT INTO reset_tokens (hash, user_id, expires) VALUES (?, ?, ?)').run(sha(token), userId, Date.now() + RESET_MINUTES * 60_000);
  return token;
}

/** Returns the user id when the token is valid; `consume` marks it used so a link works once. */
export function checkResetToken(token: string, consume: boolean): string | null {
  const r = sql.prepare('SELECT user_id, expires, used FROM reset_tokens WHERE hash = ?').get(sha(token)) as { user_id: string; expires: number; used: number } | undefined;
  if (!r || r.used || r.expires < Date.now()) return null;
  if (consume) sql.prepare('UPDATE reset_tokens SET used = 1 WHERE hash = ?').run(sha(token));
  return r.user_id;
}

export async function sendResetMail(to: string, name: string, link: string): Promise<{ standin: boolean }> {
  const subject = 'Reset your ZangTi Fayul password';
  const text = `Namaste ${name},\n\nSomeone asked to reset the password for your ZangTi Fayul account. Open this link within ${RESET_MINUTES} minutes to choose a new password:\n\n${link}\n\nIf it wasn't you, ignore this email; your password stays the same.\n\nZangTi Fayul · Kinnaur`;
  if (!mailConfigured()) {
    sql.prepare('INSERT INTO outbox (to_addr, from_addr, subject, body, at) VALUES (?, ?, ?, ?, ?)').run(to, FROM(), subject, text, Date.now());
    return { standin: true };
  }
  const t = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT ?? 587), secure: process.env.SMTP_SECURE === '1',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  await t.sendMail({ from: FROM(), to, subject, text });
  return { standin: false };
}

export function outbox(limit = 20) {
  return sql.prepare('SELECT id, to_addr AS "to", from_addr AS "from", subject, body, at FROM outbox ORDER BY id DESC LIMIT ?').all(limit);
}
