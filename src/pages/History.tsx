import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PayBadge, startCheckout } from './Pay';
import { BuyerUpi, PayByUpiButton } from '../components/UpiPay';
import { Link } from 'react-router-dom';
import { useDB, useSession } from '../data/store';
import { setOrderStatus } from '../data/actions';
import type { Order } from '../data/types';
import { RequireView } from '../components/Layout';
import { Empty, Icon, daysUntil, fmtDate, inr, toast } from '../components/ui';

const ICON: Record<Order['type'], string> = { stay: 'bed', activity: 'mountain', goods: 'bag', ride: 'users', taxi: 'car', event: 'calendar' };
const LABEL: Record<Order['type'], string> = { stay: 'Stay', activity: 'Adventure', goods: 'Order', ride: 'Shared ride', taxi: 'Taxi', event: 'Event' };

export default function History() {
  return <RequireView views={['user', 'business', 'admin']}><HistoryInner /></RequireView>;
}

function HistoryInner() {
  const db = useDB();
  const { me } = useSession();
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const now = Date.now();
  const mine = db.orders.filter(o => o.userId === me!.id);
  const upcoming = mine.filter(o => o.status !== 'cancelled' && o.status !== 'completed' && (o.endDate ?? o.serviceDate) >= now).sort((a, b) => a.serviceDate - b.serviceDate);
  const past = mine.filter(o => !upcoming.includes(o)).sort((a, b) => b.serviceDate - a.serviceDate);
  const events = upcoming.filter(o => o.type === 'event');
  const bookings = upcoming.filter(o => o.type !== 'event');
  const list = tab === 'upcoming' ? null : past;

  return (
    <div className="page">
      <h1 className="page-title">My trips & orders</h1>
      <div className="seg wide">
        <button className={tab === 'upcoming' ? 'on' : ''} onClick={() => setTab('upcoming')}>Upcoming ({upcoming.length})</button>
        <button className={tab === 'past' ? 'on' : ''} onClick={() => setTab('past')}>Past ({past.length})</button>
      </div>
      {tab === 'upcoming' && <>
        <h3 className="sub">Upcoming bookings & orders</h3>
        {bookings.length === 0 && <Empty icon="clock" title="Nothing booked yet"><Link to="/stays">Find a stay</Link> or <Link to="/adventures">a trek</Link>.</Empty>}
        <ul className="order-list">{bookings.map(o => <OrderRow key={o.id} o={o} upcoming />)}</ul>
        <h3 className="sub">Events you signed up for</h3>
        {events.length === 0 && <Empty icon="calendar" title="No events yet"><Link to="/events">Browse festivals</Link></Empty>}
        <ul className="order-list">{events.map(o => <OrderRow key={o.id} o={o} upcoming />)}</ul>
      </>}
      {list && <>
        {list.length === 0 && <Empty icon="clock" title="No past bookings" />}
        <ul className="order-list">{list.map(o => <OrderRow key={o.id} o={o} />)}</ul>
      </>}
    </div>
  );
}

function OrderRow({ o, upcoming }: { o: Order; upcoming?: boolean }) {
  const nav = useNavigate();
  const canPay = o.amount > 0 && o.status !== 'cancelled' && o.payment?.status !== 'paid' && !o.upi;
  const upiOpen = !!o.upi && o.status !== 'cancelled' && o.payment?.status !== 'paid';
  return (
    <li className={'order t-' + o.type + (upiOpen ? ' with-upi' : '')}>
      <span className="order-icon"><Icon name={ICON[o.type]} /></span>
      <div className="grow">
        <small className="order-kind">{LABEL[o.type]} · {upcoming ? daysUntil(o.serviceDate) : fmtDate(o.serviceDate, { day: 'numeric', month: 'short', year: 'numeric' })}</small>
        <strong>{o.title}</strong>
        <small>{o.detail}</small>
        <small>{fmtDate(o.serviceDate, { weekday: 'short', day: 'numeric', month: 'short' })}{o.endDate ? ' → ' + fmtDate(o.endDate, { weekday: 'short', day: 'numeric', month: 'short' }) : ''}</small>
      </div>
      <div className="order-side">
        <b>{inr(o.amount)}</b>
        <span className={'pill s-' + o.status}>{o.status}</span>
        <PayBadge o={o} />
        {canPay && <button className="btn small primary pay-btn" onClick={async () => { const e = await startCheckout([o.id], nav); if (e) toast(e); }}>Pay {inr(o.amount)}</button>}
        {canPay && <PayByUpiButton o={o} />}
        {upcoming && o.type !== 'event' && o.status === 'placed' && <button className="link-btn" onClick={() => { setOrderStatus(o.id, 'cancelled'); toast('Cancelled'); }}>Cancel</button>}
      </div>
      <BuyerUpi o={o} />
    </li>
  );
}
