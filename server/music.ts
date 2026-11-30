import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, rmSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { meta, sql } from './db.ts';

/**
 * Admin music catalogue stored in the admin's linked Google Drive.
 * Env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, optional GOOGLE_REDIRECT_URI (default <origin>/api/drive/callback).
 * Without them, a clearly labelled local stand-in runs the same link → consent → callback flow and keeps files on this server.
 */
const SCOPE = 'https://www.googleapis.com/auth/drive.file openid email';
const STANDIN_DIR = process.env.ZANGTI_STANDIN_DIR ?? 'data/drive-standin';
export const MAX_TRACK_BYTES = 30 * 1024 * 1024;
const AUDIO = /^audio\/(mpeg|mp3|ogg|wav|x-wav|wave|webm|mp4|aac|x-m4a|flac)$/;

sql.exec(`CREATE TABLE IF NOT EXISTS tracks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, artist TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL,
  storage TEXT NOT NULL, file_id TEXT NOT NULL, uploaded_by TEXT NOT NULL, at INTEGER NOT NULL)`);

export type Track = { id: string; title: string; artist: string; mime: string; size: number; storage: 'google-drive' | 'local-standin'; at: number };
type Row = Track & { file_id: string; uploaded_by: string };

export const oauthConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

type Link = { mode: 'google-drive' | 'local-standin'; email: string; refresh?: string; access?: string; expires?: number; folderId?: string; linkedAt: number };
const getLink = (): Link | null => { const v = meta.get('drive.link'); return v ? (JSON.parse(v) as Link) : null; };
const setLink = (l: Link | null) => { if (l) meta.set('drive.link', JSON.stringify(l)); else sql.prepare("DELETE FROM meta WHERE key = 'drive.link'").run(); };

export function driveStatus() {
  const l = getLink();
  return {
    configured: oauthConfigured(),
    linked: !!l,
    mode: l?.mode ?? (oauthConfigured() ? 'google-drive' : 'local-standin'),
    account: l?.email ?? null,
    linkedAt: l?.linkedAt ?? null,
    missingEnv: oauthConfigured() ? [] : ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  };
}

const redirectUri = (origin: string) => process.env.GOOGLE_REDIRECT_URI ?? origin + '/api/drive/callback';

/** Start linking: Google's consent screen, or the stand-in consent page. The state token guards the callback. */
export function linkStart(origin: string): string {
  const state = randomBytes(16).toString('hex');
  meta.set('drive.state', state);
  if (!oauthConfigured()) return '/api/drive/standin/consent?state=' + state;
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(origin), response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent', state, include_granted_scopes: 'true',
  });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + q;
}

export function standinConsentPage(state: string) {
  const esc = (s: string) => s.replace(/[^a-f0-9]/g, '');
  return `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Local Drive stand-in</title>
<body style="font-family:system-ui;max-width:440px;margin:40px auto;padding:0 16px;color:#2a1d14">
<p style="background:#fde9c8;border-left:4px solid #c9a24a;padding:10px 12px"><b>Local stand-in, not Google.</b> Google OAuth is not configured on this server
(set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET). Files will be kept on this server until a real Drive is linked.</p>
<h1 style="font-size:1.4rem">Allow ZangTi Fayul to store Valley Radio music?</h1>
<p>It can only see files it creates (same access as Google's drive.file scope).</p>
<form method="get" action="/api/drive/callback"><input type="hidden" name="state" value="${esc(state)}"><input type="hidden" name="code" value="standin">
<label>Account name <input name="email" value="admin@zangti.in" style="width:100%;padding:8px;margin:6px 0 14px"></label>
<button style="padding:12px 18px;background:#b23a26;color:#fff;border:0;border-radius:8px;font-weight:700">Allow</button>
<a href="/admin/music?drive=cancelled" style="margin-left:12px">Cancel</a></form></body>`;
}

async function tokenRequest(body: Record<string, string>) {
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
  const j = await r.json() as { access_token?: string; refresh_token?: string; expires_in?: number; id_token?: string; error_description?: string; error?: string };
  if (!r.ok || !j.access_token) throw new Error(j.error_description ?? j.error ?? 'Google token exchange failed');
  return j;
}

export async function linkCallback(origin: string, q: URLSearchParams): Promise<string> {
  const state = meta.get('drive.state');
  if (!state || q.get('state') !== state) throw new Error('Link request expired. Try again.');
  sql.prepare("DELETE FROM meta WHERE key = 'drive.state'").run();
  if (!oauthConfigured()) {
    const email = (q.get('email') || 'admin@zangti.in').slice(0, 120);
    setLink({ mode: 'local-standin', email, linkedAt: Date.now() });
    return email;
  }
  const t = await tokenRequest({ code: q.get('code') ?? '', client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: redirectUri(origin), grant_type: 'authorization_code' });
  const email = t.id_token ? (JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url').toString()) as { email?: string }).email ?? 'Google account' : 'Google account';
  setLink({ mode: 'google-drive', email, refresh: t.refresh_token, access: t.access_token, expires: Date.now() + (t.expires_in ?? 3000) * 1000, linkedAt: Date.now() });
  return email;
}

export async function unlink() {
  const l = getLink();
  if (l?.mode === 'google-drive' && (l.refresh || l.access)) {
    await fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(l.refresh ?? l.access!), { method: 'POST' }).catch(() => {});
  }
  setLink(null);
}

async function accessToken(): Promise<string> {
  const l = getLink();
  if (!l || l.mode !== 'google-drive') throw new Error('Google Drive is not linked.');
  if (l.access && (l.expires ?? 0) > Date.now() + 60_000) return l.access;
  if (!l.refresh) throw new Error('Drive link has no refresh token. Unlink and link again.');
  const t = await tokenRequest({ refresh_token: l.refresh, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, grant_type: 'refresh_token' });
  setLink({ ...l, access: t.access_token, expires: Date.now() + (t.expires_in ?? 3000) * 1000 });
  return t.access_token!;
}

async function driveFolder(token: string): Promise<string> {
  const l = getLink()!;
  if (l.folderId) return l.folderId;
  const r = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'ZangTi Valley Radio', mimeType: 'application/vnd.google-apps.folder' }),
  });
  const j = await r.json() as { id?: string };
  if (!j.id) throw new Error('Could not create the Drive folder');
  setLink({ ...l, folderId: j.id });
  return j.id;
}

export function listTracks(): Track[] {
  return (sql.prepare('SELECT id, title, artist, mime, size, storage, at FROM tracks ORDER BY at ASC').all() as Track[]).map(t => ({ ...t }));
}
const row = (id: string) => sql.prepare('SELECT * FROM tracks WHERE id = ?').get(id) as Row | undefined;

export async function uploadTrack(by: string, title: string, artist: string, mime: string, bytes: Buffer): Promise<Track> {
  const l = getLink();
  if (!l) throw new Error('Link a Google Drive in Settings before uploading music.');
  if (!AUDIO.test(mime)) throw new Error('Upload an audio file (MP3, OGG, WAV, M4A, WebM or FLAC).');
  if (!bytes.length || bytes.length > MAX_TRACK_BYTES) throw new Error('Audio files must be under 30 MB.');
  const id = 'tr-' + randomBytes(6).toString('hex');
  let fileId: string;
  if (l.mode === 'google-drive') {
    const token = await accessToken();
    const folder = await driveFolder(token);
    const boundary = 'zt' + randomBytes(8).toString('hex');
    const metaPart = JSON.stringify({ name: `${title}.${mime.split('/')[1]}`, parents: [folder], description: 'ZangTi Valley Radio track' });
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metaPart}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`),
      bytes, Buffer.from(`\r\n--${boundary}--`),
    ]);
    const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
      method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': `multipart/related; boundary=${boundary}` }, body,
    });
    const j = await r.json() as { id?: string; error?: { message: string } };
    if (!j.id) throw new Error('Drive upload failed: ' + (j.error?.message ?? r.status));
    fileId = j.id;
  } else {
    mkdirSync(STANDIN_DIR, { recursive: true });
    fileId = id;
    writeFileSync(join(STANDIN_DIR, fileId), bytes);
  }
  const t: Row = { id, title: title.slice(0, 80) || 'Untitled', artist: artist.slice(0, 80) || 'ZangTi admin', mime, size: bytes.length, storage: l.mode, at: Date.now(), file_id: fileId, uploaded_by: by };
  sql.prepare('INSERT INTO tracks (id, title, artist, mime, size, storage, file_id, uploaded_by, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(t.id, t.title, t.artist, t.mime, t.size, t.storage, t.file_id, t.uploaded_by, t.at);
  const { file_id: _f, uploaded_by: _u, ...pub } = t;
  return pub;
}

export async function removeTrack(id: string) {
  const t = row(id);
  if (!t) return;
  if (t.storage === 'google-drive') {
    const token = await accessToken().catch(() => null);
    if (token) await fetch('https://www.googleapis.com/drive/v3/files/' + t.file_id, { method: 'DELETE', headers: { authorization: 'Bearer ' + token } }).catch(() => {});
  } else rmSync(join(STANDIN_DIR, t.file_id), { force: true });
  sql.prepare('DELETE FROM tracks WHERE id = ?').run(id);
}

export function clearTracks() {
  sql.exec('DELETE FROM tracks');
  rmSync(STANDIN_DIR, { recursive: true, force: true });
}

/** Streams a track with HTTP Range support (so the player can seek and the browser can buffer). */
export async function streamTrack(id: string, req: IncomingMessage, res: ServerResponse) {
  const t = row(id);
  if (!t) { res.writeHead(404).end(); return; }
  if (t.storage === 'google-drive') {
    const token = await accessToken();
    const headers: Record<string, string> = { authorization: 'Bearer ' + token };
    if (req.headers.range) headers.range = String(req.headers.range);
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${t.file_id}?alt=media`, { headers });
    const out: Record<string, string> = { 'content-type': t.mime, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600' };
    for (const h of ['content-length', 'content-range']) { const v = r.headers.get(h); if (v) out[h] = v; }
    res.writeHead(r.status, out);
    if (r.body) for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) res.write(chunk);
    res.end();
    return;
  }
  const path = join(STANDIN_DIR, t.file_id);
  if (!existsSync(path)) { res.writeHead(404).end(); return; }
  const size = statSync(path).size;
  const data = readFileSync(path);
  const m = /bytes=(\d*)-(\d*)/.exec(String(req.headers.range ?? ''));
  if (m) {
    const start = m[1] ? Number(m[1]) : size - Number(m[2]);
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    res.writeHead(206, { 'content-type': t.mime, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
    res.end(data.subarray(start, end + 1));
  } else {
    res.writeHead(200, { 'content-type': t.mime, 'accept-ranges': 'bytes', 'content-length': size });
    res.end(data);
  }
}
