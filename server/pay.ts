import { randomBytes } from 'node:crypto';
import { getRec, putRec, sql, type Rec } from './db.ts';
import type { Order } from '../src/data/types.ts';

/**
 * Payments for bookings and goods. With STRIPE_SECRET_KEY set, checkout goes through Stripe Checkout (test or live keys).
 * Without it, the built-in test provider takes test card numbers only and never moves money; the UI labels it "Test payment".
 */
export type Payment = {
  id: string; userId: string; orderIds: string[]; amount: number; currency: 'INR'; provider: 'test' | 'stripe' | 'upi';
  status: 'pending' | 'paid' | 'failed'; reason?: string; last4?: string; ref?: string; stripeSession?: string; at: number; paidAt?: number;
};

export const provider = () => (process.env.STRIPE_SECRET_KEY ? 'stripe' : 'test') as Payment['provider'];
const save = (p: Payment) => {
  sql.prepare('INSERT INTO payments (id, user_id, data, at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data').run(p.id, p.userId, JSON.stringify(p), p.at);
};
export const getPayment = (id: string) => {
  const r = sql.prepare('SELECT data FROM payments WHERE id = ?').get(id) as { data: string } | undefined;
  return r ? (JSON.parse(r.data) as Payment) : undefined;
};

export async function startPayment(userId: string, orderIds: string[], origin: string): Promise<Payment & { url?: string; orders: Order[] }> {
  const orders = orderIds.map(id => getRec<Order>('orders', id));
  if (!orders.length || orders.some(o => !o || o.userId !== userId)) throw new Error('Those orders are not yours.');
  if (orders.some(o => o!.status === 'cancelled')) throw new Error('A cancelled order cannot be paid.');
  if (orders.some(o => o!.payment?.status === 'paid')) throw new Error('Already paid.');
  if (orders.some(o => o!.upi)) throw new Error('A UPI payment is already in progress for this order.');
  const amount = orders.reduce((a, o) => a + o!.amount, 0);
  if (amount <= 0) throw new Error('Nothing to pay: this booking is free.');
  const p: Payment = { id: 'pay_' + randomBytes(8).toString('hex'), userId, orderIds, amount, currency: 'INR', provider: provider(), status: 'pending', at: Date.now() };
  let url: string | undefined;
  if (p.provider === 'stripe') {
    const body = new URLSearchParams({
      mode: 'payment', client_reference_id: p.id,
      success_url: `${origin}/pay/${p.id}?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${origin}/pay/${p.id}?cancelled=1`,
      'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': 'inr',
      'line_items[0][price_data][unit_amount]': String(amount * 100),
      'line_items[0][price_data][product_data][name]': orders.length === 1 ? orders[0]!.title : `${orders.length} ZangTi Fayul items`,
    });
    const r = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: 'Bearer ' + process.env.STRIPE_SECRET_KEY }, body });
    const j = await r.json() as { id?: string; url?: string; error?: { message: string } };
    if (!j.url) throw new Error('Stripe: ' + (j.error?.message ?? r.status));
    p.stripeSession = j.id; url = j.url;
  }
  save(p);
  return { ...p, url, orders: orders as Order[] };
}

const luhn = (n: string) => {
  let sum = 0;
  for (let i = 0; i < n.length; i++) { let d = Number(n[n.length - 1 - i]); if (i % 2) { d *= 2; if (d > 9) d -= 9; } sum += d; }
  return sum % 10 === 0;
};
/** Test cards: 4242 4242 4242 4242 succeeds, 4000 0000 0000 0002 is declined, 4000 0000 0000 9995 has insufficient funds. */
export function chargeTestCard(p: Payment, card: { number: string; exp: string; cvc: string; name: string }): { ok: true } | { ok: false; error: string } {
  const n = card.number.replace(/\D/g, '');
  const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(card.exp.trim());
  if (n.length < 13 || !luhn(n)) return { ok: false, error: 'That card number is not valid.' };
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 12) return { ok: false, error: 'Expiry should look like MM/YY.' };
  const exp = new Date(2000 + Number(m[2]), Number(m[1]), 1).getTime();
  if (exp <= Date.now()) return { ok: false, error: 'That card has expired.' };
  if (!/^\d{3,4}$/.test(card.cvc.trim())) return { ok: false, error: 'CVC should be 3 or 4 digits.' };
  if (!card.name.trim()) return { ok: false, error: 'Enter the name on the card.' };
  if (n === '4000000000000002') return fail(p, n, 'Card declined (test card).');
  if (n === '4000000000009995') return fail(p, n, 'Insufficient funds (test card).');
  if (n !== '4242424242424242') return { ok: false, error: 'Test mode: use test card 4242 4242 4242 4242. Real cards are never charged here.' };
  p.last4 = n.slice(-4);
  return { ok: true };
}
function fail(p: Payment, n: string, error: string) { p.status = 'failed'; p.reason = error; p.last4 = n.slice(-4); save(p); return { ok: false as const, error }; }

export async function verifyStripe(p: Payment): Promise<boolean> {
  if (p.provider !== 'stripe' || !p.stripeSession) return false;
  const r = await fetch('https://api.stripe.com/v1/checkout/sessions/' + p.stripeSession, { headers: { authorization: 'Bearer ' + process.env.STRIPE_SECRET_KEY } });
  const j = await r.json() as { payment_status?: string; payment_intent?: string };
  if (j.payment_status !== 'paid') return false;
  p.ref = j.payment_intent;
  return true;
}

/** Marks the payment and its orders paid; returns the changed order records for broadcasting. */
export function markPaid(p: Payment): Rec[] {
  p.status = 'paid'; p.paidAt = Date.now(); p.ref ??= 'test_' + randomBytes(6).toString('hex');
  save(p);
  const changed: Rec[] = [];
  for (const id of p.orderIds) {
    const o = getRec<Order>('orders', id);
    if (!o) continue;
    o.payment = { status: 'paid', id: p.id, provider: p.provider, last4: p.last4, ref: p.ref, at: p.paidAt };
    putRec('orders', o as unknown as Rec);
    changed.push(o as unknown as Rec);
  }
  return changed;
}

// ---------- direct UPI payment to the business (no gateway) ----------
export type UpiStep = 'request' | 'qr' | 'transferred' | 'approve' | 'reject';
type Notice = { to: string; title: string; body: string; url: string };
const QR_URL = /^\/api\/uploads\/(img-[a-f0-9]+)$/;
const UPI_ID = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9.-]{1,32}$/;

/**
 * Moves an order one step through the UPI flow. Buyer: request → (business: qr) → buyer: transferred → business: approve | reject.
 * Returns the updated order and who to notify, or throws a message for the user.
 */
export function upiStep(actorId: string, orderId: string, step: UpiStep, body: { qr?: string; upiId?: string; utr?: string }): { order: Order; notice: Notice } {
  const o = getRec<Order>('orders', orderId);
  if (!o) throw new Error('Order not found.');
  const buyer = o.userId === actorId, seller = o.sellerId === actorId;
  const amt = `₹${o.amount.toLocaleString('en-IN')}`;
  if (o.status === 'cancelled') throw new Error('This order was cancelled.');
  if (o.payment?.status === 'paid') throw new Error('This order is already paid.');
  const now = Date.now();
  let notice: Notice;
  switch (step) {
    case 'request': {
      if (!buyer) throw new Error('Only the buyer can start this payment.');
      if (o.amount <= 0) throw new Error('Nothing to pay: this booking is free.');
      if (o.upi) throw new Error('A UPI payment is already in progress for this order.');
      o.upi = { stage: 'requested', requestedAt: now };
      notice = { to: o.sellerId, title: 'Payment requested · send your UPI QR', body: `${o.title} · ${amt}`, url: '/business/orders' };
      break;
    }
    case 'qr': {
      if (!seller) throw new Error('Only the business on this order can send its UPI QR.');
      if (!o.upi || o.upi.stage === 'transferred') throw new Error(o.upi ? 'The buyer already marked this as transferred.' : 'The buyer has not asked to pay by UPI.');
      const m = QR_URL.exec(String(body.qr ?? ''));
      const up = m && (sql.prepare('SELECT owner FROM uploads WHERE id = ?').get(m[1]) as { owner: string } | undefined);
      if (!up || up.owner !== actorId) throw new Error('Upload your UPI QR image first.');
      const upiId = String(body.upiId ?? '').trim();
      if (upiId && !UPI_ID.test(upiId)) throw new Error('That UPI ID does not look right (e.g. name@okbank).');
      o.upi = { ...o.upi, stage: 'qr', qr: body.qr, upiId: upiId || undefined, qrAt: now, note: undefined };
      notice = { to: o.userId, title: 'UPI QR received · scan to pay', body: `${o.title} · ${amt}`, url: '/history' };
      break;
    }
    case 'transferred': {
      if (!buyer) throw new Error('Only the buyer can mark the amount as transferred.');
      if (o.upi?.stage !== 'qr') throw new Error('Wait for the business to send its UPI QR.');
      const utr = String(body.utr ?? '').replace(/\s/g, '');
      if (utr && !/^[A-Za-z0-9]{6,22}$/.test(utr)) throw new Error('The UPI reference (UTR) should be 6–22 letters or digits.');
      o.upi = { ...o.upi, stage: 'transferred', utr: utr || undefined, transferredAt: now, note: undefined };
      notice = { to: o.sellerId, title: `${amt} marked as transferred`, body: `${o.title} · check your UPI app and approve`, url: '/business/orders' };
      break;
    }
    case 'approve': {
      if (!seller) throw new Error('Only the business on this order can approve the payment.');
      if (o.upi?.stage !== 'transferred') throw new Error('The buyer has not marked this as transferred yet.');
      const p: Payment = { id: 'upi_' + randomBytes(8).toString('hex'), userId: o.userId, orderIds: [o.id], amount: o.amount, currency: 'INR', provider: 'upi', status: 'paid', ref: o.upi.utr, at: o.upi.requestedAt, paidAt: now };
      save(p);
      o.payment = { status: 'paid', id: p.id, provider: 'upi', ref: o.upi.utr, at: now };
      if (o.status === 'placed') o.status = 'confirmed';
      notice = { to: o.userId, title: 'Payment approved · order confirmed', body: `${o.title} · ${amt} via UPI`, url: '/history' };
      break;
    }
    case 'reject': {
      if (!seller) throw new Error('Only the business on this order can report a missing transfer.');
      if (o.upi?.stage !== 'transferred') throw new Error('The buyer has not marked this as transferred yet.');
      o.upi = { ...o.upi, stage: 'qr', utr: undefined, transferredAt: undefined, note: 'The business has not received this transfer yet. Check your UPI app, then mark it again.' };
      notice = { to: o.userId, title: 'UPI transfer not received yet', body: `${o.title} · ${amt}`, url: '/history' };
      break;
    }
    default: throw new Error('Unknown step.');
  }
  putRec('orders', o as unknown as Rec);
  return { order: o, notice };
}
