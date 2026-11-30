import { useState } from 'react';
import { api, saved, useDB } from '../data/store';
import type { Order } from '../data/types';
import { celebrate } from '../motion';
import { uploadImage } from './Photo';
import { Icon, inr, toast } from './ui';

type Step = 'request' | 'qr' | 'transferred' | 'approve' | 'reject';

/** One step of the direct UPI flow; the server records it and notifies the other side. Returns an error message or null. */
export async function upiAction(orderId: string, step: Step, body: Record<string, string> = {}): Promise<string | null> {
  try {
    await saved();
    await api(`/api/orders/${orderId}/upi/${step}`, { method: 'POST', json: body });
    return null;
  } catch (e) { return (e as Error).message; }
}

const openUpi = (o: Order) => !!o.upi && o.payment?.status !== 'paid' && o.status !== 'cancelled';

export function PayByUpiButton({ o }: { o: Order }) {
  const [busy, setBusy] = useState(false);
  return (
    <button className="btn small ghost upi-btn" disabled={busy} onClick={async () => {
      setBusy(true);
      const e = await upiAction(o.id, 'request');
      setBusy(false);
      toast(e ?? 'UPI payment requested. The business will send its QR.');
    }}>Pay by UPI</button>
  );
}

/** Buyer side: wait for the QR, scan it, then mark the amount as transferred. */
export function BuyerUpi({ o }: { o: Order }) {
  const db = useDB();
  const [utr, setUtr] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!openUpi(o)) return null;
  const u = o.upi!;
  const seller = db.users.find(x => x.id === o.sellerId)?.name ?? 'the business';
  const sent = async () => {
    setBusy(true); setErr('');
    const e = await upiAction(o.id, 'transferred', utr.trim() ? { utr: utr.trim() } : {});
    setBusy(false);
    if (e) setErr(e); else toast(`Marked ${inr(o.amount)} as transferred`);
  };
  return (
    <div className="upi-panel" data-testid="upi-buyer" data-stage={u.stage}>
      <span className="upi-tag"><Icon name="qr" size={14} /> UPI payment</span>
      {u.stage === 'requested' && <p>Waiting for {seller} to send their UPI QR. You'll get a notification when it arrives.</p>}
      {u.stage === 'qr' && <>
        {u.note && <p className="upi-note" role="alert">{u.note}</p>}
        <p>Scan with any UPI app and pay <b>{inr(o.amount)}</b> to {seller}.</p>
        <a className="upi-qr" href={u.qr} target="_blank" rel="noreferrer"><img src={u.qr} alt={`UPI QR code from ${seller}`} data-testid="upi-qr" /></a>
        {u.upiId && <p className="upi-id">UPI ID <b>{u.upiId}</b></p>}
        <label className="upi-field">UPI reference (UTR), optional
          <input inputMode="text" autoComplete="off" maxLength={22} value={utr} onChange={e => setUtr(e.target.value)} placeholder="e.g. 412345678901" />
        </label>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn primary block" disabled={busy} onClick={sent}>I've transferred {inr(o.amount)}</button>
      </>}
      {u.stage === 'transferred' && <p>You marked {inr(o.amount)} as transferred{u.utr ? ` (UTR ${u.utr})` : ''}. Waiting for {seller} to check and approve.</p>}
    </div>
  );
}

/** Business side: send the UPI QR back to the buyer, then approve once the money shows up. */
export function SellerUpi({ o }: { o: Order }) {
  const db = useDB();
  const [file, setFile] = useState<File | null>(null);
  const [upiId, setUpiId] = useState(o.upi?.upiId ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!openUpi(o)) return null;
  const u = o.upi!;
  const buyer = db.users.find(x => x.id === o.userId)?.name ?? 'The buyer';
  const run = async (step: Step, body?: Record<string, string>, done?: string) => {
    setBusy(true); setErr('');
    const e = await upiAction(o.id, step, body);
    setBusy(false);
    if (e) setErr(e); else if (done) toast(done);
    return !e;
  };
  const sendQr = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!file) { setErr('Choose your UPI QR image.'); return; }
    setBusy(true); setErr('');
    let qr: string;
    try { qr = await uploadImage(file, 1000); } catch (x) { setBusy(false); setErr((x as Error).message); return; }
    if (await run('qr', upiId.trim() ? { qr, upiId: upiId.trim() } : { qr }, 'UPI QR sent to ' + buyer)) setFile(null);
  };
  const qrForm = (label: string, full: boolean) => (
    <form className="upi-form" onSubmit={sendQr}>
      <label className="btn ghost small file-btn">{file ? file.name : label}<input type="file" accept="image/*" aria-label={label} onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
      {(full || file) && <>
        <label className="upi-field">Your UPI ID, optional<input autoComplete="off" value={upiId} onChange={e => setUpiId(e.target.value)} placeholder="name@okbank" /></label>
        <button className="btn small primary" disabled={busy || !file}>{busy ? 'Sending…' : 'Send QR to buyer'}</button>
      </>}
    </form>
  );
  return (
    <div className="upi-panel" data-testid="upi-seller" data-stage={u.stage}>
      <span className="upi-tag"><Icon name="qr" size={14} /> UPI payment</span>
      {u.stage === 'requested' && <><p><b>{buyer}</b> wants to pay {inr(o.amount)} by UPI. Send your UPI QR code.</p>{qrForm('Choose UPI QR image', true)}</>}
      {u.stage === 'qr' && <>
        <p>QR sent. Waiting for {buyer} to transfer {inr(o.amount)}.</p>
        <img className="upi-thumb" src={u.qr} alt="Your UPI QR as sent" />
        {qrForm('Replace QR image', false)}
      </>}
      {u.stage === 'transferred' && <>
        <p><b>{buyer}</b> marked {inr(o.amount)} as transferred{u.utr ? <> · UTR <b>{u.utr}</b></> : ''}. Check your UPI app, then approve.</p>
        <div className="upi-actions">
          <button className="btn small primary" disabled={busy} onClick={async e => { const el = e.currentTarget; if (await run('approve', {}, 'Payment approved · order confirmed')) celebrate(el); }}>Approve payment</button>
          <button className="btn small ghost" disabled={busy} onClick={() => run('reject', {}, 'Buyer told the transfer has not arrived')}>Not received</button>
        </div>
      </>}
      {err && <p className="error" role="alert">{err}</p>}
    </div>
  );
}
