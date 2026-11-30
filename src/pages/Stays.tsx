import { useState } from 'react';
import { celebrate } from '../motion';
import { Cover, Gallery } from '../components/Photo';
import { startCheckout } from './Pay';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDB, useSession } from '../data/store';
import { bookStay } from '../data/actions';
import type { Attachment, Order } from '../data/types';
import { ShareSheet, useGuard } from '../components/social';
import { Empty, Icon, Sheet, fmtDate, fromDateInput, inr, toDateInput, toast } from '../components/ui';

export default function Stays() {
  const db = useDB();
  const [type, setType] = useState<'all' | 'hotel' | 'homestay'>('all');
  const [village, setVillage] = useState('');
  const stays = db.stays.filter(s => !s.takenDown && (type === 'all' || s.type === type) && (!village || s.village === village));
  const villages = [...new Set(db.stays.filter(s => !s.takenDown).map(s => s.village))];
  return (
    <div className="page">
      <h1 className="page-title">Hotels & homestays</h1>
      <p className="muted">Live room availability, straight from the owners.</p>
      <div className="chips">
        {(['all', 'homestay', 'hotel'] as const).map(t => <button key={t} className={'chip' + (type === t ? ' on' : '')} onClick={() => setType(t)}>{t === 'all' ? 'All' : t === 'hotel' ? 'Hotels' : 'Homestays'}</button>)}
        <select className="chip-select" value={village} onChange={e => setVillage(e.target.value)} aria-label="Filter by village">
          <option value="">Any village</option>{villages.map(v => <option key={v}>{v}</option>)}
        </select>
      </div>
      {stays.length === 0 && <Empty icon="bed" title="No stays match">Try another village.</Empty>}
      <div className="card-list">
        {stays.map(s => {
          const free = s.rooms.filter(r => !r.occupied).length;
          return (
            <Link to={'/stays/' + s.id} key={s.id} className="list-card">
              <Cover item={s} />
              <div className="list-card-body">
                <div className="row-between"><span className="tag">{s.type}</span><span className="rating"><Icon name="star" size={14} fill /> {s.rating.toFixed(1)}</span></div>
                <h3>{s.name}</h3>
                <small><Icon name="pin" size={12} /> {s.village}</small>
                <div className="row-between">
                  <b>{inr(s.pricePerNight)}<small>/night</small></b>
                  <span className={'avail ' + (free ? 'ok' : 'full')}>{free ? `${free} of ${s.rooms.length} rooms free` : 'Full tonight'}</span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function StayDetail() {
  const { id } = useParams();
  const db = useDB();
  const { me } = useSession();
  const guard = useGuard();
  const nav = useNavigate();
  const stay = db.stays.find(s => s.id === id && !s.takenDown);
  const [roomId, setRoomId] = useState('');
  const [checkIn, setCheckIn] = useState(toDateInput(Date.now() + 86400000 * 3));
  const [nights, setNights] = useState(2);
  const [done, setDone] = useState<Order | null>(null);
  const [share, setShare] = useState<Attachment | null>(null);
  if (!stay) return <div className="page"><Empty icon="bed" title="Stay not found"><Link to="/stays">Back to stays</Link></Empty></div>;
  const owner = db.users.find(u => u.id === stay.ownerId);
  const room = stay.rooms.find(r => r.id === roomId);
  const total = nights * stay.pricePerNight;

  return (
    <div className="page detail">
      <div className="detail-hero">
        <Cover item={stay} />
        <button className="icon-btn floating left" onClick={() => nav(-1)} aria-label="Back"><Icon name="back" /></button>
        <button className="icon-btn floating right" onClick={() => setShare({ type: 'stay', id: stay.id, title: stay.name })} aria-label="Share"><Icon name="share" /></button>
      </div>
      <div className="detail-body">
        <span className="tag">{stay.type}</span>
        <h1>{stay.name}</h1>
        <Gallery photos={stay.photos} title={stay.name} />
        <p className="muted"><Icon name="pin" size={14} /> {stay.village} · <Icon name="star" size={14} fill /> {stay.rating.toFixed(1)} · hosted by {owner?.name}</p>
        <p>{stay.description}</p>
        <div className="amenities">{stay.amenities.map(a => <span key={a} className="chip static">{a}</span>)}</div>

        <h3 className="sub">Choose a room</h3>
        <div className="rooms">
          {stay.rooms.map(r => (
            <button key={r.id} disabled={r.occupied} className={'room' + (r.occupied ? ' occupied' : '') + (roomId === r.id ? ' picked' : '')} onClick={() => setRoomId(r.id)} aria-pressed={roomId === r.id}>
              <Icon name="bed" /><span>{r.name}</span><small>{r.occupied ? 'Occupied' : 'Available'}</small>
            </button>
          ))}
        </div>

        <div className="form-grid two">
          <label>Check-in<input type="date" value={checkIn} min={toDateInput(Date.now())} onChange={e => setCheckIn(e.target.value)} /></label>
          <label>Nights
            <div className="stepper">
              <button type="button" onClick={() => setNights(n => Math.max(1, n - 1))} aria-label="Fewer nights">−</button>
              <span>{nights}</span>
              <button type="button" onClick={() => setNights(n => Math.min(14, n + 1))} aria-label="More nights">+</button>
            </div>
          </label>
        </div>
        <div className="contact-row">
          <a className="btn ghost" href={'tel:' + stay.phone.replace(/\s/g, '')}><Icon name="phone" /> Call host</a>
          {me && owner && <Link className="btn ghost" to={'/inbox/' + owner.id}><Icon name="chat" /> Message</Link>}
        </div>
      </div>
      <div className="sticky-cta">
        <div><b>{inr(total)}</b><small>{nights} night{nights > 1 ? 's' : ''} · {room ? room.name : 'pick a room'}</small></div>
        <button className="btn primary" disabled={!room} onClick={() => guard(() => {
          const o = bookStay(stay.id, room!.id, fromDateInput(checkIn, 14), nights);
          setDone(o); setRoomId(''); celebrate(); toast('Room booked');
        })}>Book room</button>
      </div>
      <Sheet open={!!done} onClose={() => setDone(null)} title="Booking placed">
        {done && <div className="confirm">
          <Icon name="check" size={40} />
          <h3>{done.title}</h3>
          <p>{done.detail}</p>
          <p className="muted">{fmtDate(done.serviceDate, { weekday: 'short', day: 'numeric', month: 'short' })} → {fmtDate(done.endDate!, { weekday: 'short', day: 'numeric', month: 'short' })}</p>
          <b>{inr(done.amount)}</b>
          <button className="btn primary block" onClick={async () => { const e = await startCheckout([done.id], nav); if (e) toast(e); }}>Pay now {inr(done.amount)} · test payment</button>
          <Link to="/history" className="btn ghost block">Pay at the property</Link>
        </div>}
      </Sheet>
      <ShareSheet item={share} open={!!share} onClose={() => setShare(null)} />
    </div>
  );
}
