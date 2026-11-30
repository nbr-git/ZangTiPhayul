import { useEffect, useRef, useState } from 'react';
import { api, onMusicChange } from '../data/store';
import { Icon, toast } from './ui';

type DriveStatus = { configured: boolean; linked: boolean; mode: 'google-drive' | 'local-standin'; account: string | null; linkedAt: number | null; missingEnv: string[] };
export type Track = { id: string; title: string; artist: string; mime: string; size: number; storage: 'google-drive' | 'local-standin'; at: number };

export function useTracks(): Track[] {
  const [tracks, setTracks] = useState<Track[]>([]);
  useEffect(() => {
    const load = () => api<{ tracks: Track[] }>('/api/music/tracks').then(r => setTracks(r.tracks)).catch(() => {});
    load();
    return onMusicChange(load);
  }, []);
  return tracks;
}

/** Admin-only: link or unlink the Google Drive that stores Valley Radio uploads. */
export function DriveLinkCard({ onStatus }: { onStatus?: (s: DriveStatus) => void }) {
  const [s, setS] = useState<DriveStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => api<DriveStatus>('/api/drive/status').then(x => { setS(x); onStatus?.(x); }).catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, []);
  if (!s) return <section className="form-card drive-card"><h3>Google Drive</h3><p className="muted">Checking…</p></section>;
  const standin = s.mode === 'local-standin';
  return (
    <section className="form-card drive-card" aria-labelledby="drive-h" data-testid="drive-card" data-linked={s.linked} data-mode={s.mode}>
      <h3 id="drive-h"><Icon name="music" size={20} /> Google Drive for music</h3>
      {s.linked ? (
        <p className="drive-status on" data-testid="drive-status">
          <span className="dot" /> Linked to <b>{s.account}</b>{standin ? ' · local stand-in, not Google' : ' · Google Drive'}
          {s.linkedAt && <small> since {new Date(s.linkedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</small>}
        </p>
      ) : <p className="drive-status off" data-testid="drive-status">Not linked. Music uploads need a linked Drive.</p>}
      {!s.configured && (
        <details className="standin-note" role="note">
          <summary><b>Google OAuth is not configured</b> · linking uses a labelled local stand-in. How to connect Google Drive</summary>
          <p>The stand-in keeps files on this server. To use your real Google Drive, set <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> (and optionally <code>GOOGLE_REDIRECT_URI</code>) on the server and add <code>/api/drive/callback</code> as an authorised redirect URI.</p>
        </details>
      )}
      {s.linked ? (
        <button className="btn ghost block" disabled={busy} onClick={async () => {
          if (!confirm('Unlink this Drive? Uploaded tracks stay in the Drive, but new uploads stop until you link again.')) return;
          setBusy(true); await api('/api/drive/unlink', { method: 'POST' }).catch(e => toast((e as Error).message)); setBusy(false); void load(); toast('Drive unlinked');
        }}>Unlink Drive</button>
      ) : (
        <button className="btn primary block" disabled={busy} onClick={async () => {
          setBusy(true);
          try { const { url } = await api<{ url: string }>('/api/drive/link', { method: 'POST' }); location.href = url; }
          catch (e) { toast((e as Error).message); setBusy(false); }
        }}>{s.configured ? 'Link Google Drive' : 'Link Drive (local stand-in)'}</button>
      )}
    </section>
  );
}

const fmtSize = (n: number) => (n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.round(n / 1e3) + ' KB');

/** Admin-only: upload original or licensed audio to the linked Drive, and remove tracks. */
export function MusicLibrary() {
  useEffect(() => {
    const q = new URLSearchParams(location.search).get('drive');
    if (!q) return;
    toast(q === 'linked' ? 'Drive linked' : q === 'cancelled' ? 'Drive linking cancelled' : 'Drive link failed');
    history.replaceState(null, '', location.pathname);
  }, []);
  const tracks = useTracks();
  const [drive, setDrive] = useState<DriveStatus | null>(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  return (
    <>
      <DriveLinkCard onStatus={setDrive} />
      <section className="form-card music-lib" aria-labelledby="lib-h">
        <h3 id="lib-h">Valley Radio uploads</h3>
        <p className="muted small">Uploaded tracks play in Valley Radio before the generated pieces, for every visitor, with no ads. Upload only music you made or have the rights to share.</p>
        <form className="form-grid" onSubmit={async e => {
          e.preventDefault();
          const f = file.current?.files?.[0];
          if (!f) return toast('Choose an audio file');
          setBusy(true);
          try {
            const r = await fetch('/api/music/tracks', {
              method: 'POST', credentials: 'same-origin', body: f,
              headers: { 'content-type': f.type || 'audio/mpeg', 'x-track-title': encodeURIComponent(title.trim() || f.name.replace(/\.[^.]+$/, '')), 'x-track-artist': encodeURIComponent(artist.trim()) },
            });
            const j = await r.json();
            if (!r.ok) throw new Error(j.error);
            toast(`Uploaded “${j.title}”`); setTitle(''); setArtist(''); setRights(false); file.current!.value = '';
          } catch (x) { toast((x as Error).message); } finally { setBusy(false); }
        }}>
          <label>Audio file<input ref={file} type="file" accept="audio/*" required /></label>
          <div className="form-grid two">
            <label>Title<input value={title} onChange={e => setTitle(e.target.value)} placeholder="From the file name" /></label>
            <label>Artist<input value={artist} onChange={e => setArtist(e.target.value)} placeholder="Who made it" /></label>
          </div>
          <label className="check"><input type="checkbox" checked={rights} onChange={e => setRights(e.target.checked)} required /> I made this audio or have the rights to stream it</label>
          <button className="btn primary block" disabled={busy || !drive?.linked}>{busy ? 'Uploading…' : drive?.linked ? `Upload to ${drive.mode === 'local-standin' ? 'local stand-in' : 'Google Drive'}` : 'Link a Drive first'}</button>
        </form>
        {tracks.length > 0 ? (
          <ol className="track-list">
            {tracks.map(t => (
              <li key={t.id}>
                <span className="grow"><strong>{t.title}</strong><small>{t.artist} · {fmtSize(t.size)} · {t.storage === 'google-drive' ? 'Google Drive' : 'local stand-in'}</small></span>
                <button className="icon-btn" aria-label={`Remove ${t.title}`} onClick={async () => {
                  if (!confirm(`Remove “${t.title}” from Valley Radio${t.storage === 'google-drive' ? ' and the Drive' : ''}?`)) return;
                  await api('/api/music/tracks/' + t.id, { method: 'DELETE' }).catch(e => toast((e as Error).message));
                  toast('Track removed');
                }}><Icon name="trash" size={18} /></button>
              </li>
            ))}
          </ol>
        ) : <p className="muted small">No uploads yet. Valley Radio plays its generated pieces until you add some.</p>}
      </section>
    </>
  );
}
