import { useRef, useState } from 'react';
import type { Scene } from '../data/types';
import Art from './Art';
import { Icon, toast } from './ui';

async function decode(file: File): Promise<{ width: number; height: number } & CanvasImageSource> {
  try { return await createImageBitmap(file); }
  catch {
    // <img> decoding is more forgiving (e.g. PNGs with a bad checksum) than createImageBitmap
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return Object.assign(img, { width: img.naturalWidth, height: img.naturalHeight });
    } catch { throw new Error('Could not read that image. Try a JPEG or PNG.'); }
    finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  }
}

/** Resizes in the browser (longest side ≤ max) and uploads as JPEG; returns the photo URL served by the API. */
export async function uploadImage(file: File, max = 1600): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  const bmp = await decode(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Could not read that image.'))), 'image/jpeg', 0.85));
  const r = await fetch('/api/uploads', { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob, credentials: 'same-origin' });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? 'Upload failed');
  return j.url as string;
}

/** Uploaded cover photo when there is one; generated art otherwise. */
export function Cover({ item, scene, className }: { item: { id: string; scene?: Scene; photos?: string[] }; scene?: Scene; className?: string }) {
  const src = item.photos?.[0];
  if (src) return <img className={'cover-photo ' + (className ?? '')} src={src} alt="" loading="lazy" decoding="async" />;
  return <Art scene={scene ?? item.scene ?? 'peak'} seed={item.id} className={className} />;
}

export function Gallery({ photos, title }: { photos?: string[]; title: string }) {
  if (!photos || photos.length < 2) return null;
  return (
    <div className="gallery" role="list" aria-label={`${title} photos`}>
      {photos.map((p, i) => <a key={p} href={p} target="_blank" rel="noreferrer" role="listitem"><img src={p} alt={`${title} photo ${i + 1}`} loading="lazy" /></a>)}
    </div>
  );
}

/** Pick, upload, reorder (first = cover) and remove photos for a listing. */
export function PhotoPicker({ value, onChange, max = 6, label = 'Photos' }: { value: string[]; onChange: (v: string[]) => void; max?: number; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = [...files].slice(0, max - value.length);
    setBusy(list.length);
    const urls: string[] = [];
    for (const f of list) {
      try { urls.push(await uploadImage(f)); } catch (e) { toast((e as Error).message); }
      setBusy(n => n - 1);
    }
    onChange([...value, ...urls]);
    if (input.current) input.current.value = '';
  };
  return (
    <fieldset className="photo-picker">
      <legend>{label} <small className="muted">({value.length}/{max}, first is the cover)</small></legend>
      <div className="photo-grid">
        {value.map((p, i) => (
          <figure key={p} className={i === 0 ? 'cover' : ''}>
            <img src={p} alt={`Photo ${i + 1}`} />
            {i === 0 && <figcaption>Cover</figcaption>}
            <div className="photo-actions">
              {i > 0 && <button type="button" className="icon-btn" aria-label={`Make photo ${i + 1} the cover`} onClick={() => onChange([p, ...value.filter(x => x !== p)])}><Icon name="star" size={16} /></button>}
              <button type="button" className="icon-btn" aria-label={`Remove photo ${i + 1}`} onClick={() => onChange(value.filter(x => x !== p))}><Icon name="trash" size={16} /></button>
            </div>
          </figure>
        ))}
        {Array.from({ length: busy }).map((_, i) => <figure key={'b' + i} className="uploading" aria-label="Uploading" />)}
        {value.length + busy < max && (
          <button type="button" className="photo-add" onClick={() => input.current?.click()}>
            <Icon name="camera" size={22} /><span>Add photos</span>
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={e => void add(e.target.files)} aria-label={'Upload ' + label.toLowerCase()} />
    </fieldset>
  );
}
