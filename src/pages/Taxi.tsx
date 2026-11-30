import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDB, useSession } from '../data/store';
import { bookTaxi, joinRide, offerRide, sendMessage } from '../data/actions';
import { VILLAGE_NAMES, roadKm } from '../data/geo';
import type { Taxi } from '../data/types';
import Art from '../components/Art';
import { useGuard } from '../components/social';
import { Avatar, Empty, Icon, Sheet, Toggle, fmtDateTime, fromDateInput, inr, toDateInput, toast } from '../components/ui';

export default function TaxiPage() {
  const db = useDB();
  const { me } = useSession();
  const guard = useGuard();
  const nav = useNavigate();
  const [tab, setTab] = useState<'drivers' | 'share'>('drivers');
  const [nearbyOnly, setNearbyOnly] = useState(true);
  const [here, setHere] = useState(me?.village && VILLAGE_NAMES.includes(me.village) ? me.village : 'Reckong Peo');
  const [contact, setContact] = useState<Taxi | null>(null);
  const [book, setBook] = useState<Taxi | null>(null);
  const [offer, setOffer] = useState(false);

  const taxis = db.taxis.filter(t => !t.takenDown)
    .map(t => ({ t, km: roadKm(here, t.village) }))
    .filter(x => !nearbyOnly || (x.t.available && x.km <= 60))
    .sort((a, b) => Number(b.t.available) - Number(a.t.available) || a.km - b.km);
  const rides = db.rides.filter(r => r.date > Date.now()).sort((a, b) => a.date - b.date);

  return (
    <div className="page">
      <div className="taxi-hero"><Art scene="taxi" seed="taxi-hero" palette={1} /><div><h1>Taxis & ride share</h1><p>Hindustan–Tibet road, valley by valley.</p></div></div>
      <div className="seg wide">
        <button className={tab === 'drivers' ? 'on' : ''} onClick={() => setTab('drivers')}><Icon name="car" /> Drivers</button>
        <button className={tab === 'share' ? 'on' : ''} onClick={() => setTab('share')}><Icon name="users" /> Ride share</button>
      </div>

      {tab === 'drivers' && (
        <>
          <div className="toggle-card">
            <div>
              <strong>Available nearby</strong>
              <small>{nearbyOnly ? 'Showing drivers on duty within 60 km' : 'Showing every registered driver'}</small>
            </div>
            <Toggle on={nearbyOnly} onChange={setNearbyOnly} label="Show only available taxis nearby" />
          </div>
          <label className="inline-select"><Icon name="pin" size={16} /> I'm in
            <select value={here} onChange={e => setHere(e.target.value)}>{VILLAGE_NAMES.map(v => <option key={v}>{v}</option>)}</select>
          </label>
          {taxis.length === 0 && <Empty icon="car" title="No drivers on duty nearby">Switch the toggle off to see all drivers, or try ride share.</Empty>}
          <div className="card-list">
            {taxis.map(({ t, km }) => (
              <article key={t.id} className={'driver' + (t.available ? '' : ' off')}>
                <div className="driver-top">
                  <Avatar user={db.users.find(u => u.id === t.ownerId)} size={48} />
                  <div className="grow">
                    <strong>{t.driverName}</strong>
                    <small>{t.vehicle} · {t.seats} seats · {inr(t.perKm)}/km</small>
                    <small><Icon name="pin" size={12} /> {t.village} · {km <= 1 ? 'right here' : `~${km} km away`}</small>
                  </div>
                  <span className={'status ' + (t.available ? 'on' : 'off')}>{t.available ? 'Available' : 'Off duty'}</span>
                </div>
                <div className="driver-actions">
                  <button className="btn ghost small" onClick={() => setContact(t)}><Icon name="phone" size={18} /> Contact</button>
                  <button className="btn ghost small" onClick={() => guard(() => nav('/inbox/' + t.ownerId))}><Icon name="chat" size={18} /> Message</button>
                  <button className="btn primary small" disabled={!t.available} onClick={() => guard(() => setBook(t))}>Book</button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      {tab === 'share' && (
        <>
          <button className="btn primary block" onClick={() => guard(() => setOffer(true))}><Icon name="plus" /> Offer seats in your car</button>
          {rides.length === 0 && <Empty icon="users" title="No shared rides yet" />}
          <div className="card-list">
            {rides.map(r => {
              const host = db.users.find(u => u.id === r.hostId);
              const left = r.seatsTotal - r.riders.length;
              const mine = !!me && r.riders.includes(me.id);
              return (
                <article key={r.id} className="ride">
                  <div className="ride-route"><span>{r.from}</span><i /><span>{r.to}</span></div>
                  <small className="muted">{fmtDateTime(r.date)} · ~{roadKm(r.from, r.to)} km · {r.note}</small>
                  <div className="row-between">
                    <span className="host"><Avatar user={host} size={28} /> {host?.name}</span>
                    <b>{inr(r.pricePerSeat)}<small>/seat</small></b>
                  </div>
                  <div className="seats" aria-label={`${left} seats left`}>
                    {Array.from({ length: r.seatsTotal }).map((_, i) => <span key={i} className={i < r.riders.length ? 'taken' : ''} />)}
                    <small>{left} left</small>
                  </div>
                  <button className="btn primary small block" disabled={mine || left === 0 || me?.id === r.hostId} onClick={() => guard(() => {
                    const res = joinRide(r.id);
                    toast(typeof res === 'string' ? res : 'Seat reserved — see History');
                  })}>{mine ? 'You\'re riding' : me?.id === r.hostId ? 'Your ride' : left === 0 ? 'Full' : 'Reserve a seat'}</button>
                </article>
              );
            })}
          </div>
        </>
      )}

      <Sheet open={!!contact} onClose={() => setContact(null)} title={contact?.driverName}>
        {contact && (
          <div className="contact-sheet">
            <p><b>{contact.vehicle}</b> · {contact.plate}</p>
            <p className="muted">Speaks {contact.languages.join(', ')} · <Icon name="star" size={14} fill /> {contact.rating}</p>
            <p className="phone-big">{contact.phone}</p>
            <a className="btn primary block" href={'tel:' + contact.phone.replace(/\s/g, '')}><Icon name="phone" /> Call now</a>
            <a className="btn ghost block" href={`https://wa.me/${contact.phone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">WhatsApp</a>
            <button className="btn ghost block" onClick={() => guard(() => {
              sendMessage(contact.ownerId, `Please call me back about a ride from ${here}. My number: ${me?.phone || 'in profile'}`, 'call');
              toast(`Call request sent to ${contact.driverName}`); setContact(null);
            })}><Icon name="phone" /> Request a call back</button>
            <Link className="btn ghost block" to={'/inbox/' + contact.ownerId} onClick={e => { if (!me) { e.preventDefault(); guard(() => {}); } }}><Icon name="chat" /> Message in app</Link>
          </div>
        )}
      </Sheet>

      <BookTaxiSheet taxi={book} from={here} onClose={() => setBook(null)} />
      <OfferRideSheet open={offer} onClose={() => setOffer(false)} />
    </div>
  );
}

function BookTaxiSheet({ taxi, from, onClose }: { taxi: Taxi | null; from: string; onClose: () => void }) {
  const [to, setTo] = useState('Chitkul');
  const [date, setDate] = useState(toDateInput(Date.now() + 86400000));
  if (!taxi) return null;
  const km = roadKm(from, to);
  const fare = Math.max(500, km * taxi.perKm);
  return (
    <Sheet open onClose={onClose} title={`Book ${taxi.driverName}`}>
      <div className="form-grid">
        <label>From<input value={from} readOnly /></label>
        <label>To<select value={to} onChange={e => setTo(e.target.value)}>{VILLAGE_NAMES.filter(v => v !== from).map(v => <option key={v}>{v}</option>)}</select></label>
        <label>Date<input type="date" value={date} min={toDateInput(Date.now())} onChange={e => setDate(e.target.value)} /></label>
      </div>
      <p className="fare">~{km} km · estimated fare <b>{inr(fare)}</b></p>
      <button className="btn primary block" onClick={() => { bookTaxi(taxi.id, from, to, km, fromDateInput(date, 8)); toast('Taxi requested — see History'); onClose(); }}>Request this taxi</button>
    </Sheet>
  );
}

function OfferRideSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { me } = useSession();
  const db = useDB();
  const myTaxi = db.taxis.find(t => t.ownerId === me?.id);
  const [f, setF] = useState({ from: 'Reckong Peo', to: 'Sangla', date: toDateInput(Date.now() + 86400000), seats: 3, price: 300, note: '' });
  return (
    <Sheet open={open} onClose={onClose} title="Offer a shared ride">
      <form className="form-grid" onSubmit={e => {
        e.preventDefault();
        if (f.from === f.to) return toast('Pick two different places');
        offerRide({ from: f.from, to: f.to, date: fromDateInput(f.date, 8), seatsTotal: f.seats, pricePerSeat: f.price, note: f.note || undefined, taxiId: myTaxi?.id });
        toast('Ride posted'); onClose();
      }}>
        <label>From<select value={f.from} onChange={e => setF({ ...f, from: e.target.value })}>{VILLAGE_NAMES.map(v => <option key={v}>{v}</option>)}</select></label>
        <label>To<select value={f.to} onChange={e => setF({ ...f, to: e.target.value })}>{VILLAGE_NAMES.map(v => <option key={v}>{v}</option>)}</select></label>
        <label>Date<input type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></label>
        <label>Seats<input type="number" min={1} max={12} value={f.seats} onChange={e => setF({ ...f, seats: +e.target.value })} /></label>
        <label>Price per seat (₹)<input type="number" min={0} value={f.price} onChange={e => setF({ ...f, price: +e.target.value })} /></label>
        <label>Note<input value={f.note} onChange={e => setF({ ...f, note: e.target.value })} placeholder="Stops, luggage space…" /></label>
        <button className="btn primary block">Post ride</button>
      </form>
    </Sheet>
  );
}
