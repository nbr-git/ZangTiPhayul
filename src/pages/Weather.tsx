import { Lungta } from '../components/Lungta';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDB } from '../data/store';
import { SNOW_GUIDES, type DayForecast, type GuideItem, type VillageForecast } from '../data/weather';
import { useForecast, type Forecast } from '../data/forecast';
import Art from '../components/Art';
import { Empty, Icon, daysUntil, fmtDate, inr } from '../components/ui';

const FEATURED = 5;
const SKY_LABEL: Record<DayForecast['sky'], string> = { snow: 'Snow', flurries: 'Flurries', cloudy: 'Cloudy', clear: 'Clear' };

export function useSnowRanking() {
  return useForecast().forecasts;
}

export function featuredOf(ranked: VillageForecast[]) {
  return ranked.filter(f => SNOW_GUIDES[f.village]).slice(0, FEATURED);
}

function SourceNote({ f }: { f: Forecast }) {
  if (f.loading) return <p className="wx-source small" data-source="loading">Loading the live forecast…</p>;
  const time = new Date(f.fetchedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  return f.source === 'open-meteo'
    ? <p className="wx-source live small" data-source="open-meteo"><span className="dot" /> Live forecast from <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> for each village's altitude · updated {time}</p>
    : <p className="wx-source model small" data-source="model"><b>Modelled estimate, not a live forecast.</b> {f.note ?? ''} Figures come from altitude, valley exposure and the season.</p>;
}

function Flake({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
      <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 2 3-2M9 20l3-2 3 2" />
    </svg>
  );
}

function DayStrip({ days }: { days: DayForecast[] }) {
  return (
    <div className="day-strip" role="list" aria-label="7-day snow outlook">
      {days.map(d => (
        <div key={d.date} role="listitem" className={'day sky-' + d.sky} aria-label={`${fmtDate(d.date, { weekday: 'long' })}: ${SKY_LABEL[d.sky]}, ${d.snowCm} cm, ${d.chance}% chance`}>
          <small>{new Date(d.date).toLocaleDateString('en-IN', { weekday: 'short' })}</small>
          <Flake size={18} />
          <b>{d.snowCm > 0 ? `${d.snowCm} cm` : '—'}</b>
          <small>{d.chance}%</small>
          <small className="temps">{d.max}° / {d.min}°</small>
        </div>
      ))}
    </div>
  );
}

export function SnowBanner() {
  const ranked = useSnowRanking();
  const top = ranked[0];
  if (!top) return null;
  const dry = top.totalCm <= 0;
  return (
    <Link to="/weather" className="snow-banner" aria-label="Open snow weather outlook">
      <Art scene="village" seed="snow-banner" palette={3} snowy />
      <div>
        <span className="eyebrow">Snow watch · next 7 days</span>
        <strong>{dry ? 'No snow forecast at village level' : `${top.village} leads with ~${top.totalCm} cm`}</strong>
        <small>{dry ? `Best chance: ${top.village} (${top.peakChance}%)` : ranked.slice(1, 3).map(f => `${f.village} ${f.totalCm} cm`).join(' · ')} · see all villages →</small>
      </div>
    </Link>
  );
}

export default function WeatherPage() {
  const forecast = useForecast();
  const ranked = forecast.forecasts;
  const featured = featuredOf(ranked);
  const max = Math.max(1, ...ranked.map(f => f.totalCm));
  return (
    <div className="page weather">
      <section className="wx-hero">
        <Art scene="temple" seed="weather-hero" palette={3} snowy side />
        <div>
          <span className="eyebrow">Weather · Kinnaur</span>
          <h1>Snow outlook</h1>
          <p>Where the snow is heading this week, from Tapri on the Sutlej up to Nako below Reo Purgyil.</p>
        </div>
      </section>

      <Lungta className="title-lungta" sag={4} size={9} gap={14} />
      <div className="section-head wx-head"><h2>Most snow this week</h2><small className="muted">{fmtDate(Date.now())} – {fmtDate(Date.now() + 6 * 86400000)}</small></div>
      <SourceNote f={forecast} />
      <div className="featured-snow">
        {featured.map((f, i) => (
          <Link key={f.village} to={'/weather/' + encodeURIComponent(f.village)} className={'snow-card' + (i === 0 ? ' lead' : '')} data-rank={i + 1}>
            <Art scene={f.village === 'Nako' ? 'lake' : 'village'} seed={'wx-' + f.village} palette={i % 2 ? 1 : 3} snowy />
            <div className="snow-card-body">
              <span className="rank">#{i + 1}</span>
              <h3>{f.village}</h3>
              <div className="snow-stat"><Flake /> <b>{f.totalCm} cm</b><small>· up to {f.peakChance}% chance</small></div>
              <p>{f.outlook}</p>
              <span className="link-like">Things to do, cafés & itinerary →</span>
            </div>
          </Link>
        ))}
      </div>

      <h3 className="sub">All villages, ranked</h3>
      <ol className="wx-list">
        {ranked.map((f, i) => {
          const guide = !!SNOW_GUIDES[f.village];
          const body = (
            <>
              <span className="wx-rank">{i + 1}</span>
              <span className="grow">
                <strong>{f.village}</strong>
                <small>{f.altitude.toLocaleString('en-IN')} m · {f.outlook}</small>
                <span className="wx-bar" aria-hidden="true"><span style={{ width: `${(f.totalCm / max) * 100}%` }} /></span>
              </span>
              <span className="wx-amount"><b>{f.totalCm > 0 ? `${f.totalCm} cm` : 'No snow'}</b><small>{f.peakChance}% peak</small></span>
            </>
          );
          return <li key={f.village} className="wx-row">{guide ? <Link to={'/weather/' + encodeURIComponent(f.village)}>{body}</Link> : <div>{body}</div>}</li>;
        })}
      </ol>
      <p className="wx-note small muted">
        {forecast.source === 'open-meteo' ? 'Snowfall is the forecast total at each village\'s altitude; road advice is our own rule of thumb.' : 'Indicative outlook modelled from altitude, valley exposure and the season\'s western disturbances. It is not a live forecast.'}
        {' '}Before driving, check IMD Shimla and the HP Police road status for NH-5 and the Sangla–Chitkul road.
      </p>
    </div>
  );
}

function GuideList({ id, icon, title, items }: { id: string; icon: string; title: string; items: GuideItem[] }) {
  if (!items.length) return null;
  return (
    <section className="guide-sec" id={id} aria-labelledby={id + '-h'}>
      <h3 id={id + '-h'}><Icon name={icon} size={20} /> {title}</h3>
      <ul>{items.map(it => <li key={it.name}><strong>{it.name}</strong><p><span className="expect-label">What to expect:</span> {it.expect}</p></li>)}</ul>
    </section>
  );
}

export function SnowVillage() {
  const { village = '' } = useParams();
  const name = decodeURIComponent(village);
  const nav = useNavigate();
  const db = useDB();
  const forecast = useForecast();
  const ranked = forecast.forecasts;
  const guide = SNOW_GUIDES[name];
  if (!guide) return <div className="page"><Empty icon="mountain" title="No snow guide for this village yet"><Link to="/weather">Back to the snow outlook</Link></Empty></div>;
  const f = ranked.find(x => x.village === name)!;
  const rank = ranked.findIndex(x => x.village === name) + 1;
  const liveEvents = db.events.filter(e => !e.takenDown && e.village === name && e.date > Date.now()).sort((a, b) => a.date - b.date);
  const liveActs = db.activities.filter(a => !a.takenDown && a.location.includes(name)).sort((a, b) => a.nextDate - b.nextDate);
  const stays = db.stays.filter(s => !s.takenDown && s.village === name);
  const sections = [['todo', 'Things to do'], ['views', 'Viewpoints'], ['acts', 'Activities'], ['cafes', 'Cafés'], ['events', 'Events'], ['plan', 'Itinerary']];

  return (
    <div className="page detail snow-village">
      <div className="detail-hero">
        <Art scene={name === 'Nako' ? 'lake' : 'village'} seed={'wx-' + name} palette={3} snowy />
        <button className="icon-btn floating left" onClick={() => nav(-1)} aria-label="Back"><Icon name="back" /></button>
        <div className="wx-badge"><Flake size={18} /> #{rank} for snow · {f.totalCm} cm</div>
      </div>
      <div className="detail-body">
        <span className="eyebrow">{f.altitude.toLocaleString('en-IN')} m · Snow guide</span>
        <h1>{name}</h1>
        <p className="muted">{guide.tagline}</p>

        <DayStrip days={f.days} />
        <SourceNote f={forecast} />
        <div className="wx-outlook"><strong>Outlook</strong><p>{f.outlook}</p><p className="small"><Icon name="car" size={16} /> {f.road}</p></div>

        <nav className="chips jump" aria-label="Jump to section">
          {sections.map(([id, label]) => <a key={id} className="chip" href={'#' + id}>{label}</a>)}
        </nav>

        <section className="guide-sec expect" aria-labelledby="expect-h">
          <h3 id="expect-h"><Icon name="eye" size={20} /> What to expect</h3>
          <p>{guide.expect}</p>
        </section>

        <GuideList id="todo" icon="compass" title="Things to do" items={guide.thingsToDo} />
        <GuideList id="views" icon="mountain" title="Viewpoints" items={guide.viewpoints} />

        <section className="guide-sec" id="acts" aria-labelledby="acts-h">
          <h3 id="acts-h"><Icon name="flag" size={20} /> Activities</h3>
          <ul>{guide.activities.map(it => <li key={it.name}><strong>{it.name}</strong><p><span className="expect-label">What to expect:</span> {it.expect}</p></li>)}</ul>
          {liveActs.length > 0 && <>
            <h4 className="sheet-sub">Bookable now</h4>
            <div className="mini-rows">{liveActs.map(a => (
              <Link key={a.id} to={'/adventures#' + a.id} className="mini-row"><span className="grow"><strong>{a.title}</strong><small>{fmtDate(a.nextDate)} · {a.difficulty} · {inr(a.price)}</small></span><Icon name="back" className="flip" size={18} /></Link>
            ))}</div>
          </>}
        </section>

        <GuideList id="cafes" icon="bag" title="Cafés" items={guide.cafes} />

        <section className="guide-sec" id="events" aria-labelledby="events-h">
          <h3 id="events-h"><Icon name="calendar" size={20} /> Events</h3>
          {liveEvents.length > 0 && <div className="mini-rows">{liveEvents.map(e => (
            <Link key={e.id} to={'/events#' + e.id} className="mini-row"><span className="grow"><strong>{e.title}</strong><small>{fmtDate(e.date)} · {daysUntil(e.date)} · {inr(e.price)}</small></span><Icon name="back" className="flip" size={18} /></Link>
          ))}</div>}
          <ul>{guide.events.map(it => <li key={it.name}><strong>{it.name}</strong><p><span className="expect-label">What to expect:</span> {it.expect}</p></li>)}</ul>
        </section>

        <section className="guide-sec" id="plan" aria-labelledby="plan-h">
          <h3 id="plan-h"><Icon name="clock" size={20} /> Simple itinerary</h3>
          <ol className="itinerary">
            {guide.itinerary.map(d => (
              <li key={d.day}><b>{d.day}</b><ul>{d.plan.map(p => <li key={p}>{p}</li>)}</ul></li>
            ))}
          </ol>
        </section>

        {stays.length > 0 && (
          <section className="guide-sec">
            <h3><Icon name="bed" size={20} /> Stay in {name}</h3>
            <div className="mini-rows">{stays.map(s => (
              <Link key={s.id} to={'/stays/' + s.id} className="mini-row"><span className="grow"><strong>{s.name}</strong><small>{inr(s.pricePerNight)}/night · {s.rooms.filter(r => !r.occupied).length} rooms free</small></span><Icon name="back" className="flip" size={18} /></Link>
            ))}</div>
          </section>
        )}
        <Link to="/weather" className="btn ghost block"><Icon name="back" size={18} /> All villages</Link>
      </div>
    </div>
  );
}
