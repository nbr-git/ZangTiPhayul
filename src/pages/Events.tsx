import { useState } from 'react';
import { useDB, useSession } from '../data/store';
import { toggleEventSignup } from '../data/actions';
import type { Attachment, EventItem } from '../data/types';
import Art from '../components/Art';
import { ShareSheet, useGuard } from '../components/social';
import { Empty, Icon, daysUntil, fmtDate, inr, toast } from '../components/ui';
import { useHashScroll } from './Adventures';

export default function Events() {
  const db = useDB();
  const { me } = useSession();
  const guard = useGuard();
  const [kind, setKind] = useState<'all' | EventItem['kind']>('all');
  const [share, setShare] = useState<Attachment | null>(null);
  useHashScroll();
  const events = db.events.filter(e => !e.takenDown && e.date > Date.now() - 86400000 && (kind === 'all' || e.kind === kind)).sort((a, b) => a.date - b.date);

  return (
    <div className="page">
      <h1 className="page-title">Events & festivals</h1>
      <p className="muted">Village fairs, folk nights and winter adventures.</p>
      <div className="chips">
        {(['all', 'festival', 'event', 'adventure'] as const).map(k => <button key={k} className={'chip' + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>{k === 'all' ? 'All' : k[0].toUpperCase() + k.slice(1) + 's'}</button>)}
      </div>
      {events.length === 0 && <Empty icon="calendar" title="No upcoming events here" />}
      <div className="timeline">
        {events.map(e => {
          const going = !!me && e.attendees.includes(me.id);
          const full = !!e.capacity && e.attendees.length >= e.capacity && !going;
          const host = db.users.find(u => u.id === e.ownerId);
          return (
            <article key={e.id} id={e.id} className="event-card">
              <div className="event-date"><b>{new Date(e.date).getDate()}</b><span>{fmtDate(e.date, { month: 'short' })}</span><small>{fmtDate(e.date, { weekday: 'short' })}</small></div>
              <div className="event-main">
                <div className="event-art"><Art scene={e.scene} seed={e.id} /><span className="tag on-art">{e.kind}</span></div>
                <h3>{e.title}</h3>
                <small><Icon name="pin" size={12} /> {e.village} · {daysUntil(e.date)} · by {host?.name}</small>
                <p>{e.description}</p>
                <div className="row-between">
                  <span className="muted small"><Icon name="users" size={14} /> {e.attendees.length}{e.capacity ? ` / ${e.capacity}` : ''} going · {inr(e.price)}</span>
                  <div className="row">
                    <button className="icon-btn" aria-label="Share event" onClick={() => setShare({ type: 'event', id: e.id, title: e.title })}><Icon name="share" /></button>
                    <button className={'btn small ' + (going ? 'ghost' : 'primary')} disabled={full} onClick={() => guard(() => {
                      toggleEventSignup(e.id); toast(going ? 'Removed from your events' : 'You\'re in! Added to upcoming');
                    })}>{going ? <><Icon name="check" size={16} /> Going</> : full ? 'Full' : 'Sign up'}</button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <ShareSheet item={share} open={!!share} onClose={() => setShare(null)} />
    </div>
  );
}
