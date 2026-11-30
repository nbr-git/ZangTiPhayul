import { useEffect, useState } from 'react';
import { celebrate } from '../motion';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, saved } from '../data/store';
import type { Order } from '../data/types';
import { Empty, Icon, inr } from '../components/ui';

type Payment = { id: string; amount: number; provider: 'test' | 'stripe'; status: 'pending' | 'paid' | 'failed'; reason?: string; last4?: string; ref?: string; orders: Order[]; url?: string };

/** Starts checkout for some of my orders and opens the payment page (or Stripe Checkout when configured). */
export async function startCheckout(orderIds: string[], nav: (to: string) => void): Promise<string | null> {
  try {
    await saved();
    const p = await api<Payment>('/api/pay/start', { method: 'POST', json: { orderIds } });
    if (p.provider === 'stripe' && p.url) { location.href = p.url; return null; }
    nav('/pay/' + p.id);
    return null;
  } catch (e) { return (e as Error).message; }
}

const UPI_STAGE = { requested: 'UPI · awaiting QR', qr: 'UPI · QR sent', transferred: 'UPI · to verify' } as const;

export function PayBadge({ o }: { o: Order }) {
  if (o.amount <= 0 || o.status === 'cancelled') return null;
  if (o.payment?.status === 'paid') {
    const how = o.payment.provider === 'test' ? ' · test' : o.payment.provider === 'upi' ? ' · UPI' : '';
    return <span className="pill pay-paid" data-testid="paid-badge"><Icon name="check" size={12} /> Paid{how}</span>;
  }
  if (o.upi) return <span className="pill pay-upi" data-testid="upi-badge">{UPI_STAGE[o.upi.stage]}</span>;
  return <span className="pill pay-due">Unpaid</span>;
}

export default function PayPage() {
  const { id = '' } = useParams();
  const [q] = useSearchParams();
  const nav = useNavigate();
  const [p, setP] = useState<Payment | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [card, setCard] = useState({ number: '', exp: '', cvc: '', name: '' });

  useEffect(() => {
    const path = q.get('session_id') ? `/api/pay/${id}/verify` : `/api/pay/${id}`;
    api<Payment>(path, q.get('session_id') ? { method: 'POST' } : {}).then(setP).catch(e => setErr((e as Error).message));
  }, [id, q]);

  if (err && !p) return <div className="page"><Empty icon="list" title="Payment not found">{err} <Link to="/history">My bookings</Link></Empty></div>;
  if (!p) return <div className="page"><p className="muted">Loading checkout…</p></div>;

  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { const r = await api<Payment>(`/api/pay/${id}/confirm`, { method: 'POST', json: card }); setP(r); if (r.status === 'paid') celebrate(); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  };
  const fmtCard = (v: string) => v.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 ');
  const fmtExp = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 4); return d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d; };

  return (
    <div className="page pay-page">
      {p.provider === 'test' && (
        <p className="test-pay-banner" role="note"><b>Test payment</b> · no real money moves. Use card 4242 4242 4242 4242, any future expiry and any CVC.</p>
      )}
      <h1 className="page-title">{p.status === 'paid' ? 'Payment complete' : 'Checkout'}</h1>
      <ul className="pay-items">
        {p.orders.map(o => <li key={o.id}><span className="grow"><strong>{o.title}</strong><small>{o.detail}</small></span><b>{inr(o.amount)}</b></li>)}
        <li className="pay-total"><span className="grow">Total</span><b>{inr(p.amount)}</b></li>
      </ul>

      {p.status === 'paid' ? (
        <div className="pay-done" data-testid="pay-done">
          <span className="pay-tick" aria-hidden="true"><Icon name="check" size={44} /></span>
          <h2>Paid {inr(p.amount)}</h2>
          <p className="muted">{p.provider === 'test' ? `Test card ending ${p.last4} · reference ${p.ref}` : `Stripe reference ${p.ref}`}. The host or seller sees it as paid.</p>
          <button className="btn primary block" onClick={() => nav('/history')}>View my bookings</button>
        </div>
      ) : p.provider === 'stripe' ? (
        <div className="pay-form">
          <p>{q.get('cancelled') ? 'Checkout was cancelled.' : 'Waiting for Stripe to confirm the payment…'}</p>
          {p.url && <a className="btn primary block" href={p.url}>Open Stripe Checkout</a>}
          {err && <p className="error" role="alert">{err}</p>}
        </div>
      ) : (
        <form className="pay-form form-grid" onSubmit={pay}>
          <label>Card number<input inputMode="numeric" autoComplete="off" placeholder="4242 4242 4242 4242" value={card.number} onChange={e => setCard({ ...card, number: fmtCard(e.target.value) })} /></label>
          <div className="pay-row">
            <label>Expiry<input inputMode="numeric" autoComplete="off" placeholder="MM/YY" value={card.exp} onChange={e => setCard({ ...card, exp: fmtExp(e.target.value) })} /></label>
            <label>CVC<input inputMode="numeric" autoComplete="off" placeholder="123" value={card.cvc} onChange={e => setCard({ ...card, cvc: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></label>
          </div>
          <label>Name on card<input autoComplete="off" value={card.name} onChange={e => setCard({ ...card, name: e.target.value })} /></label>
          {err && <p className="error" role="alert">{err}</p>}
          <button className="btn primary block" disabled={busy}>{busy ? 'Processing…' : `Pay ${inr(p.amount)} (test)`}</button>
          <small className="muted">Card details go only to this app's test processor and are not stored; only the last four digits are kept.</small>
        </form>
      )}
    </div>
  );
}
