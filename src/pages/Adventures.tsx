import { useEffect, useState } from 'react';
import { celebrate } from '../motion';
import { Cover } from '../components/Photo';
import { startCheckout } from './Pay';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDB } from '../data/store';
import { bookActivity } from '../data/actions';
import type { Activity, ActivityType, Attachment } from '../data/types';
import { ShareSheet, useGuard } from '../components/social';
import { Avatar, Empty, Icon, Sheet, fmtDate, inr, toast } from '../components/ui';

const TYPES: { key: ActivityType | 'all'; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'trek', label: 'Treks' }, { key: 'climb', label: 'Climbing' },
  { key: 'snow', label: 'Snow & wildlife' }, { key: 'cycling', label: 'Cycling' },
];

export function useHashScroll() {
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const el = document.getElementById(hash.slice(1));
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); }
  }, [hash]);
}

export default function Adventures() {
  const db = useDB();
  const guard = useGuard();
  const nav = useNavigate();
  const [tab, setTab] = useState<'activities' | 'guides'>('activities');
  const [type, setType] = useState<(typeof TYPES)[number]['key']>('all');
  const [book, setBook] = useState<Activity | null>(null);
  const [share, setShare] = useState<Attachment | null>(null);
  useHashScroll();
  const acts = db.activities.filter(a => !a.takenDown && (type === 'all' || a.type === type)).sort((a, b) => a.nextDate - b.nextDate);
  const guides = db.guides.filter(g => !g.takenDown);

  return (
    <div className="page">
      <h1 className="page-title">Adventures & trek guides</h1>
      <p className="muted">Posted by local guides. Book a seat on the next batch.</p>
      <div className="seg wide">
        <button className={tab === 'activities' ? 'on' : ''} onClick={() => setTab('activities')}><Icon name="mountain" /> Activities</button>
        <button className={tab === 'guides' ? 'on' : ''} onClick={() => setTab('guides')}><Icon name="users" /> Guides</button>
      </div>
      {tab === 'activities' && <>
        <div className="chips">{TYPES.map(t => <button key={t.key} className={'chip' + (type === t.key ? ' on' : '')} onClick={() => setType(t.key)}>{t.label}</button>)}</div>
        {acts.length === 0 && <Empty title="Nothing scheduled in this category" />}
        <div className="card-list">
          {acts.map(a => {
            const guide = db.guides.find(g => g.id === a.guideId);
            const left = a.slots - a.booked;
            return (
              <article key={a.id} id={a.id} className="activity">
                <div className="activity-art">
                  <Cover item={a} />
                  <span className={'diff d-' + a.difficulty.toLowerCase()}>{a.difficulty}</span>
                </div>
                <div className="activity-body">
                  <h3>{a.title}</h3>
                  <small><Icon name="pin" size={12} /> {a.location}</small>
                  <div className="facts">
                    <span><b>{a.days}</b> day{a.days > 1 ? 's' : ''}</span>
                    {a.maxAlt && <span><b>{a.maxAlt.toLocaleString('en-IN')}</b> m max</span>}
                    <span><b>{fmtDate(a.nextDate)}</b> next</span>
                    <span><b>{left}</b> slots</span>
                  </div>
                  <p>{a.description}</p>
                  {guide && <p className="guide-line"><Icon name="user" size={14} /> Led by {guide.name}, {guide.years} yrs</p>}
                  <div className="row-between">
                    <b className="price">{inr(a.price)}<small>/person</small></b>
                    <div className="row">
                      <button className="icon-btn" aria-label="Share" onClick={() => setShare({ type: 'activity', id: a.id, title: a.title })}><Icon name="share" /></button>
                      <button className="btn primary small" disabled={left <= 0} onClick={() => guard(() => setBook(a))}>{left <= 0 ? 'Full' : 'Book'}</button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </>}
      {tab === 'guides' && (
        <div className="card-list">
          {guides.map(g => (
            <article key={g.id} className="guide">
              <div className="driver-top">
                <Avatar user={db.users.find(u => u.id === g.ownerId)} size={52} />
                <div className="grow"><strong>{g.name}</strong><small><Icon name="pin" size={12} /> {g.village} · {g.years} years · {inr(g.perDay)}/day</small></div>
              </div>
              <p>{g.bio}</p>
              <div className="amenities">{g.specialties.map(s => <span key={s} className="chip static">{s}</span>)}</div>
              <small className="muted">Speaks {g.languages.join(', ')}</small>
              <div className="driver-actions">
                <a className="btn ghost small" href={'tel:' + g.phone.replace(/\s/g, '')}><Icon name="phone" size={18} /> Call</a>
                <button className="btn primary small" onClick={() => guard(() => nav('/inbox/' + g.ownerId))}><Icon name="chat" size={18} /> Message</button>
              </div>
            </article>
          ))}
        </div>
      )}
      <BookActivity act={book} onClose={() => setBook(null)} />
      <ShareSheet item={share} open={!!share} onClose={() => setShare(null)} />
    </div>
  );
}

function BookActivity({ act, onClose }: { act: Activity | null; onClose: () => void }) {
  const [people, setPeople] = useState(1);
  const nav = useNavigate();
  if (!act) return null;
  return (
    <Sheet open onClose={onClose} title={act.title}>
      <p className="muted">{fmtDate(act.nextDate, { weekday: 'long', day: 'numeric', month: 'long' })} · {act.location}</p>
      <div className="stepper big">
        <button onClick={() => setPeople(p => Math.max(1, p - 1))} aria-label="Fewer people">−</button>
        <span>{people} {people > 1 ? 'people' : 'person'}</span>
        <button onClick={() => setPeople(p => Math.min(act.slots - act.booked, p + 1))} aria-label="More people">+</button>
      </div>
      <p className="fare">Total <b>{inr(people * act.price)}</b></p>
      <button className="btn primary block" onClick={async () => {
        const r = bookActivity(act.id, people);
        if (typeof r === 'string') { toast(r); return; }
        celebrate(); toast('Booked!'); onClose();
        const e = await startCheckout([r.id], nav); if (e) toast(e);
      }}>Book & pay {inr(people * act.price)} · test</button>
      <button className="btn ghost block" onClick={() => {
        const r = bookActivity(act.id, people);
        if (typeof r !== 'string') celebrate();
        toast(typeof r === 'string' ? r : 'Booked! See History');
        if (typeof r !== 'string') onClose();
      }}>Confirm booking</button>
    </Sheet>
  );
}
