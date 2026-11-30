import { Link, Navigate } from 'react-router-dom';
import { Cover } from '../components/Photo';
import { useDB, useSession } from '../data/store';
import Art from '../components/Art';
import { CATEGORIES } from '../components/categories';
import { Icon, daysUntil, fmtDate, inr } from '../components/ui';
import UserHome from './UserHome';
import { SnowBanner } from './Weather';
import { RadioCard } from '../components/Radio';

export default function Landing() {
  const { view } = useSession();
  if (view === 'admin') return <Navigate to="/admin" replace />;
  if (view === 'business') return <Navigate to="/business" replace />;
  if (view === 'user') return <UserHome />;
  return <PublicHome />;
}

function PublicHome() {
  const db = useDB();
  const peaks = db.places.filter(p => p.kind === 'peak');
  const events = db.events.filter(e => !e.takenDown && e.date > Date.now()).sort((a, b) => a.date - b.date).slice(0, 4);
  const acts = db.activities.filter(a => !a.takenDown).slice(0, 4);
  const stays = db.stays.filter(s => !s.takenDown).slice(0, 4);

  return (
    <div className="page landing">
      <section className="hero">
        <div className="hero-frame"><Art scene="temple" seed="kinner-kailash-hero" palette={0} className="hero-art" /></div>
        <div className="kin-border" aria-hidden="true" />
        <div className="hero-copy">
          <span className="eyebrow">Kinnaur · Himachal Pradesh</span>
          <h1>Beyond the last<br />village on the road.</h1>
          <p>Homestays in apple country, drivers who know every switchback, guides for Charang La, and the festivals of the Sutlej and Baspa valleys.</p>
          <div className="hero-cta">
            <Link to="/explore" className="btn primary">Explore Kinnaur</Link>
            <Link to="/signup" className="btn glass">Create account</Link>
          </div>
        </div>
      </section>

      <section className="section"><SnowBanner /></section>
      <section className="section"><RadioCard /></section>

      <section className="section">
        <div className="section-head"><h2>Plan your trip</h2><Link to="/explore">All</Link></div>
        <div className="cat-grid">
          {CATEGORIES.map(c => (
            <Link key={c.key} to={c.to} className={'cat-card ' + c.tone}>
              <Art scene={c.scene} seed={c.key} />
              <div className="cat-label"><Icon name={c.icon} /><span><strong>{c.title}</strong><small>{c.blurb}</small></span></div>
            </Link>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head"><h2>Peaks on the horizon</h2></div>
        <div className="hscroll">
          {peaks.map(p => (
            <Link to="/explore" key={p.id} className="peak-card">
              <Cover item={p} scene="peak" />
              <div><strong>{p.name}</strong><span>{p.altitude.toLocaleString('en-IN')} m</span></div>
            </Link>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head"><h2>Coming up in the valleys</h2><Link to="/events">Events</Link></div>
        <div className="event-strip">
          {events.map(e => (
            <Link to={'/events#' + e.id} key={e.id} className="event-row">
              <div className="date-chip"><b>{new Date(e.date).getDate()}</b><span>{fmtDate(e.date, { month: 'short' })}</span></div>
              <div><strong>{e.title}</strong><small><Icon name="pin" size={12} /> {e.village} · {daysUntil(e.date)}</small></div>
              <span className="tag">{e.kind}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head"><h2>Treks & climbs</h2><Link to="/adventures">All</Link></div>
        <div className="hscroll">
          {acts.map(a => (
            <Link to={'/adventures#' + a.id} key={a.id} className="mini-card">
              <Cover item={a} />
              <div><strong>{a.title}</strong><small>{a.difficulty} · {a.days}d · {inr(a.price)}</small></div>
            </Link>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="section-head"><h2>Where to sleep</h2><Link to="/stays">All stays</Link></div>
        <div className="hscroll">
          {stays.map(s => (
            <Link to={'/stays/' + s.id} key={s.id} className="mini-card">
              <Cover item={s} />
              <div><strong>{s.name}</strong><small>{s.village} · {inr(s.pricePerNight)}/night</small></div>
            </Link>
          ))}
        </div>
      </section>

      <section className="section join-card">
        <h2>Run a homestay, taxi or trek company?</h2>
        <p>List rooms, publish your next parikrama batch, toggle yourself available for rides, and sell Kinnauri goods.</p>
        <Link to="/signup?role=business" className="btn primary">Sign up as a business</Link>
        <p className="muted small">Already a member? <Link to="/login">Log in</Link></p>
      </section>
      <footer className="foot">ZangTi Fayul · Made for Kinnaur · <Link to="/feed">Community feed</Link></footer>
    </div>
  );
}
