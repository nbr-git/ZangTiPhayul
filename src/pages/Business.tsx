import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDB, useSession } from '../data/store';
import {
  addActivity, addEvent, addGood, addGuide, addRoom, addStay, addTaxi, createPost, setOrderStatus, setTaxiAvailable, toggleRoom,
} from '../data/actions';
import { VILLAGE_NAMES } from '../data/geo';
import type { ActivityType, EventItem, Good, Scene } from '../data/types';
import Art from '../components/Art';
import { RequireView } from '../components/Layout';
import { Empty, Icon, Toggle, fmtDate, fromDateInput, inr, toDateInput, toast } from '../components/ui';

export default function BusinessHome() {
  return <RequireView views={['business']}><Dashboard /></RequireView>;
}

function Dashboard() {
  const db = useDB();
  const { me, session } = useSession();
  const id = me!.id;
  const stays = db.stays.filter(s => s.ownerId === id);
  const taxis = db.taxis.filter(t => t.ownerId === id);
  const guides = db.guides.filter(g => g.ownerId === id);
  const acts = db.activities.filter(a => a.ownerId === id);
  const events = db.events.filter(e => e.ownerId === id);
  const goods = db.goods.filter(g => g.ownerId === id);
  const ads = db.posts.filter(p => p.authorId === id);
  const orders = db.orders.filter(o => o.sellerId === id && o.status !== 'cancelled');
  const revenue = orders.reduce((s, o) => s + o.amount, 0);
  const open = orders.filter(o => o.status === 'placed').length;
  const total = stays.length + taxis.length + guides.length + acts.length + events.length + goods.length + ads.length;
  const adminPreview = me!.role === 'admin';

  return (
    <div className="page">
      <section className="biz-head">
        <span className="eyebrow">{adminPreview ? 'Admin preview · Business view' : 'Business dashboard'}</span>
        <h1>{me!.name}</h1>
        <div className="stats">
          <div><b>{total}</b><small>listings</small></div>
          <div><b>{open}</b><small>new bookings</small></div>
          <div><b>₹{revenue.toLocaleString('en-IN')}</b><small>booked value</small></div>
        </div>
      </section>

      <Link to="/business/new" className="btn primary block big-cta"><Icon name="plus" /> Post a listing, ad or event</Link>

      {total === 0 && (
        <Empty icon="store" title="Nothing listed yet">Post your homestay, taxi, guide profile, goods, an ad or an event. It appears to travellers right away.</Empty>
      )}

      {stays.map(s => {
        const occ = s.rooms.filter(r => r.occupied).length;
        return (
          <section key={s.id} className="dash-card">
            <div className="dash-card-head">
              <div><span className="tag">{s.type}</span><h3>{s.name}</h3><small>{s.village} · {inr(s.pricePerNight)}/night</small></div>
              {s.takenDown && <span className="pill s-cancelled">Taken down</span>}
            </div>
            <div className="occ-bar" aria-label={`${occ} of ${s.rooms.length} rooms occupied`}><span style={{ width: `${(occ / Math.max(1, s.rooms.length)) * 100}%` }} /></div>
            <p className="small"><b>{occ}</b> occupied · <b>{s.rooms.length - occ}</b> empty — tap a room to change</p>
            <div className="rooms manage">
              {s.rooms.map(r => (
                <button key={r.id} className={'room' + (r.occupied ? ' occupied' : ' free')} onClick={() => { toggleRoom(s.id, r.id); toast(`${r.name} marked ${r.occupied ? 'empty' : 'occupied'}`); }}>
                  <Icon name="bed" /><span>{r.name}</span><small>{r.occupied ? `Occupied${r.guest ? ' · ' + r.guest : ''}` : 'Empty'}</small>
                </button>
              ))}
              <AddRoom stayId={s.id} />
            </div>
          </section>
        );
      })}

      {taxis.map(t => (
        <section key={t.id} className="dash-card">
          <div className="dash-card-head">
            <div><span className="tag">taxi</span><h3>{t.vehicle}</h3><small>{t.plate} · {t.village}</small></div>
            <div className="toggle-wrap"><small>{t.available ? 'On duty' : 'Off duty'}</small><Toggle on={t.available} onChange={v => { setTaxiAvailable(t.id, v); toast(v ? 'You are visible as available' : 'You are off duty'); }} label="Available for rides" /></div>
          </div>
          <p className="small muted">Travellers with "Available nearby" on can see and book you while you're on duty.</p>
        </section>
      ))}

      <ListingGroup title="Guide profiles" items={guides.map(g => ({ id: g.id, title: g.name, sub: g.specialties.join(', '), down: g.takenDown }))} />
      <ListingGroup title="Adventure activities" items={acts.map(a => ({ id: a.id, title: a.title, sub: `${fmtDate(a.nextDate)} · ${a.booked}/${a.slots} booked`, down: a.takenDown, scene: a.scene }))} />
      <ListingGroup title="Events" items={events.map(e => ({ id: e.id, title: e.title, sub: `${fmtDate(e.date)} · ${e.attendees.length} signed up`, down: e.takenDown, scene: e.scene }))} />
      <ListingGroup title="Products" items={goods.map(g => ({ id: g.id, title: g.name, sub: `${inr(g.price)} · ${g.stock} in stock`, down: g.takenDown, scene: g.scene }))} />
      <ListingGroup title="Ads & posts" items={ads.map(p => ({ id: p.id, title: p.title ?? p.text.slice(0, 40), sub: `${p.kind} · ${p.likes.length} likes · ${p.comments.length} comments`, down: p.takenDown, scene: p.scene }))} />
      {session && <p className="muted small center">Tip: use the view switch at the top to see the app as a traveller.</p>}
    </div>
  );
}

function AddRoom({ stayId }: { stayId: string }) {
  const [name, setName] = useState('');
  return (
    <form className="room add" onSubmit={e => { e.preventDefault(); addRoom(stayId, name.trim()); setName(''); toast('Room added'); }}>
      <input value={name} onChange={e => setName(e.target.value)} placeholder="New room name" aria-label="New room name" />
      <button className="btn small ghost">Add</button>
    </form>
  );
}

function ListingGroup({ title, items }: { title: string; items: { id: string; title: string; sub: string; down?: boolean; scene?: Scene }[] }) {
  if (!items.length) return null;
  return (
    <section className="section">
      <h3 className="sub">{title}</h3>
      <ul className="mini-list">
        {items.map(i => (
          <li key={i.id}>
            {i.scene && <span className="thumb"><Art scene={i.scene} seed={i.id} /></span>}
            <span className="grow"><strong>{i.title}</strong><small>{i.sub}</small></span>
            {i.down && <span className="pill s-cancelled">Taken down</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

const KINDS = [
  { key: 'product', icon: 'bag', title: 'Product for sale', sub: 'Shawls, caps, dry fruit, crafts' },
  { key: 'ad', icon: 'flag', title: 'Advertisement', sub: 'Promote an offer in the feed' },
  { key: 'stay', icon: 'bed', title: 'Hotel or homestay', sub: 'Rooms with live availability' },
  { key: 'taxi', icon: 'car', title: 'Taxi driver', sub: 'Your vehicle, rates, on-duty toggle' },
  { key: 'guide', icon: 'users', title: 'Trek guide', sub: 'Profile with specialties & rate' },
  { key: 'event', icon: 'calendar', title: 'Event or adventure', sub: 'Festival, folk night, trek batch' },
] as const;

export function BusinessNew() {
  return <RequireView views={['business']}><NewInner /></RequireView>;
}

function NewInner() {
  const { kind } = useParams();
  const k = KINDS.find(x => x.key === kind);
  if (!k) return (
    <div className="page">
      <h1 className="page-title">What would you like to post?</h1>
      <div className="kind-grid">
        {KINDS.map(x => (
          <Link key={x.key} to={'/business/new/' + x.key} className="kind-card"><Icon name={x.icon} size={28} /><strong>{x.title}</strong><small>{x.sub}</small></Link>
        ))}
      </div>
    </div>
  );
  return (
    <div className="page">
      <Link to="/business/new" className="back-link"><Icon name="back" size={18} /> All listing types</Link>
      <h1 className="page-title">{k.title}</h1>
      {kind === 'product' && <ProductForm />}
      {kind === 'ad' && <AdForm />}
      {kind === 'stay' && <StayForm />}
      {kind === 'taxi' && <TaxiForm />}
      {kind === 'guide' && <GuideForm />}
      {kind === 'event' && <EventForm />}
    </div>
  );
}

function useDone(to: string, msg: string) {
  const nav = useNavigate();
  return () => { toast(msg); nav(to); };
}
function Form({ onSubmit, children, cta }: { onSubmit: () => void; children: ReactNode; cta: string }) {
  return <form className="form-card" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>{children}<button className="btn primary block">{cta}</button></form>;
}
const VillageSelect = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <label>Village<select value={value} onChange={e => onChange(e.target.value)} required>{VILLAGE_NAMES.map(v => <option key={v}>{v}</option>)}</select></label>
);
const list = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);

function ProductForm() {
  const done = useDone('/business', 'Product listed in the shop');
  const [f, setF] = useState({ name: '', category: 'Clothing' as Good['category'], price: 1000, stock: 10, description: '' });
  return (
    <Form cta="List product" onSubmit={() => { addGood({ ...f, scene: f.category === 'Food' ? 'orchard' : 'goods', pattern: 0 }); done(); }}>
      <label>Product name<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required placeholder="e.g. Kinnauri shawl, maroon border" /></label>
      <label>Category<select value={f.category} onChange={e => setF({ ...f, category: e.target.value as Good['category'] })}>{['Clothing', 'Food', 'Craft', 'Jewellery'].map(c => <option key={c}>{c}</option>)}</select></label>
      <div className="form-grid two">
        <label>Price (₹)<input type="number" min={1} value={f.price} onChange={e => setF({ ...f, price: +e.target.value })} /></label>
        <label>Stock<input type="number" min={0} value={f.stock} onChange={e => setF({ ...f, stock: +e.target.value })} /></label>
      </div>
      <label>Description<textarea rows={3} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></label>
    </Form>
  );
}

function AdForm() {
  const { me } = useSession();
  const done = useDone('/business', 'Ad is live in the feed');
  const [f, setF] = useState({ title: '', text: '', cta: 'Book stays', scene: 'peak' as Scene, village: me!.village && VILLAGE_NAMES.includes(me!.village) ? me!.village : 'Kalpa' });
  return (
    <Form cta="Publish ad" onSubmit={() => { createPost({ kind: 'ad', ...f }); done(); }}>
      <div className="ad-preview"><Art scene={f.scene} seed={f.title || 'ad'} /><span>{f.title || 'Your headline'}</span></div>
      <label>Headline<input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} required /></label>
      <label>Text<textarea rows={3} value={f.text} onChange={e => setF({ ...f, text: e.target.value })} required /></label>
      <div className="form-grid two">
        <label>Button<select value={f.cta} onChange={e => setF({ ...f, cta: e.target.value })}>{['Book stays', 'See adventures', 'Shop goods', 'See events'].map(c => <option key={c}>{c}</option>)}</select></label>
        <label>Artwork<select value={f.scene} onChange={e => setF({ ...f, scene: e.target.value as Scene })}>{(['peak', 'village', 'waterfall', 'trek', 'climb', 'lake', 'orchard', 'festival', 'goods'] as Scene[]).map(s => <option key={s}>{s}</option>)}</select></label>
      </div>
      <VillageSelect value={f.village} onChange={v => setF({ ...f, village: v })} />
    </Form>
  );
}

function StayForm() {
  const done = useDone('/business', 'Stay listed — manage rooms from your dashboard');
  const { me } = useSession();
  const [f, setF] = useState({ name: '', type: 'homestay' as 'hotel' | 'homestay', village: 'Sangla', price: 2000, rooms: 3, amenities: 'Mountain view, Hot water, Home food', description: '', phone: me!.phone });
  return (
    <Form cta="List property" onSubmit={() => {
      addStay({ name: f.name, type: f.type, village: f.village, pricePerNight: f.price, amenities: list(f.amenities), description: f.description, phone: f.phone, scene: f.type === 'hotel' ? 'river' : 'stay',
        rooms: Array.from({ length: Math.max(1, f.rooms) }, (_, i) => ({ id: 'r' + (i + 1), name: `Room ${i + 1}`, occupied: false })) });
      done();
    }}>
      <label>Property name<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required /></label>
      <div className="seg">
        <button type="button" className={f.type === 'homestay' ? 'on' : ''} onClick={() => setF({ ...f, type: 'homestay' })}>Homestay</button>
        <button type="button" className={f.type === 'hotel' ? 'on' : ''} onClick={() => setF({ ...f, type: 'hotel' })}>Hotel</button>
      </div>
      <VillageSelect value={f.village} onChange={v => setF({ ...f, village: v })} />
      <div className="form-grid two">
        <label>Price / night (₹)<input type="number" min={100} value={f.price} onChange={e => setF({ ...f, price: +e.target.value })} /></label>
        <label>Rooms<input type="number" min={1} max={40} value={f.rooms} onChange={e => setF({ ...f, rooms: +e.target.value })} /></label>
      </div>
      <label>Amenities (comma separated)<input value={f.amenities} onChange={e => setF({ ...f, amenities: e.target.value })} /></label>
      <label>Phone<input type="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} required /></label>
      <label>Description<textarea rows={3} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></label>
    </Form>
  );
}

function TaxiForm() {
  const { me } = useSession();
  const done = useDone('/business', 'You are listed as a taxi driver');
  const [f, setF] = useState({ driverName: me!.name, vehicle: 'Mahindra Bolero', plate: 'HP-25-', seats: 7, perKm: 22, phone: me!.phone, village: 'Reckong Peo', languages: 'Hindi, Kinnauri' });
  return (
    <Form cta="List my taxi" onSubmit={() => { addTaxi({ ...f, languages: list(f.languages), available: true }); done(); }}>
      <label>Driver name<input value={f.driverName} onChange={e => setF({ ...f, driverName: e.target.value })} required /></label>
      <label>Vehicle<input value={f.vehicle} onChange={e => setF({ ...f, vehicle: e.target.value })} required /></label>
      <label>Number plate<input value={f.plate} onChange={e => setF({ ...f, plate: e.target.value })} required /></label>
      <div className="form-grid two">
        <label>Seats<input type="number" min={1} max={20} value={f.seats} onChange={e => setF({ ...f, seats: +e.target.value })} /></label>
        <label>Rate ₹/km<input type="number" min={1} value={f.perKm} onChange={e => setF({ ...f, perKm: +e.target.value })} /></label>
      </div>
      <VillageSelect value={f.village} onChange={v => setF({ ...f, village: v })} />
      <label>Phone<input type="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} required /></label>
      <label>Languages<input value={f.languages} onChange={e => setF({ ...f, languages: e.target.value })} /></label>
    </Form>
  );
}

function GuideForm() {
  const { me } = useSession();
  const done = useDone('/business', 'Guide profile published');
  const [f, setF] = useState({ name: me!.name, village: 'Sangla', specialties: 'Kinner Kailash parikrama, Day hikes', languages: 'Hindi, English', years: 5, perDay: 2500, phone: me!.phone, bio: '' });
  return (
    <Form cta="Publish guide profile" onSubmit={() => { addGuide({ ...f, specialties: list(f.specialties), languages: list(f.languages) }); done(); }}>
      <label>Name<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required /></label>
      <VillageSelect value={f.village} onChange={v => setF({ ...f, village: v })} />
      <label>Specialties (comma separated)<input value={f.specialties} onChange={e => setF({ ...f, specialties: e.target.value })} /></label>
      <div className="form-grid two">
        <label>Years guiding<input type="number" min={0} value={f.years} onChange={e => setF({ ...f, years: +e.target.value })} /></label>
        <label>Rate ₹/day<input type="number" min={0} value={f.perDay} onChange={e => setF({ ...f, perDay: +e.target.value })} /></label>
      </div>
      <label>Languages<input value={f.languages} onChange={e => setF({ ...f, languages: e.target.value })} /></label>
      <label>Phone<input type="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} required /></label>
      <label>About you<textarea rows={3} value={f.bio} onChange={e => setF({ ...f, bio: e.target.value })} /></label>
    </Form>
  );
}

function EventForm() {
  const db = useDB();
  const { me } = useSession();
  const done = useDone('/business', 'Published');
  const myGuides = db.guides.filter(g => g.ownerId === me!.id);
  const [mode, setMode] = useState<'event' | 'activity'>('event');
  const [f, setF] = useState({ title: '', village: 'Kalpa', date: toDateInput(Date.now() + 7 * 86400000), description: '', price: 0, capacity: 50, kind: 'event' as EventItem['kind'],
    type: 'trek' as ActivityType, difficulty: 'Moderate' as 'Easy' | 'Moderate' | 'Hard' | 'Expert', days: 1, slots: 10 });
  const sceneFor: Record<ActivityType, Scene> = { trek: 'trek', climb: 'climb', rafting: 'river', cycling: 'river', camping: 'stay', snow: 'lake', culture: 'village' };
  return (
    <>
      <div className="seg wide">
        <button type="button" className={mode === 'event' ? 'on' : ''} onClick={() => setMode('event')}>Local event / festival</button>
        <button type="button" className={mode === 'activity' ? 'on' : ''} onClick={() => setMode('activity')}>Guided activity</button>
      </div>
      <Form cta={mode === 'event' ? 'Publish event' : 'Publish activity'} onSubmit={() => {
        if (mode === 'event') addEvent({ title: f.title, kind: f.kind, village: f.village, date: fromDateInput(f.date, 11), description: f.description, price: f.price, capacity: f.capacity || undefined, scene: f.kind === 'adventure' ? 'trek' : 'festival' });
        else addActivity({ title: f.title, type: f.type, location: f.village, difficulty: f.difficulty, days: f.days, price: f.price, nextDate: fromDateInput(f.date, 7), slots: f.slots, description: f.description, scene: sceneFor[f.type], guideId: myGuides[0]?.id });
        done();
      }}>
        <label>Title<input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} required placeholder={mode === 'event' ? 'e.g. Phulaich flower festival walk' : 'e.g. Rupin Pass trek'} /></label>
        {mode === 'event' ? (
          <label>Type<select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value as EventItem['kind'] })}><option value="event">Local event</option><option value="festival">Festival</option><option value="adventure">Adventure event</option></select></label>
        ) : (
          <div className="form-grid two">
            <label>Activity<select value={f.type} onChange={e => setF({ ...f, type: e.target.value as ActivityType })}>{(['trek', 'climb', 'snow', 'cycling', 'camping', 'rafting', 'culture'] as ActivityType[]).map(t => <option key={t}>{t}</option>)}</select></label>
            <label>Difficulty<select value={f.difficulty} onChange={e => setF({ ...f, difficulty: e.target.value as typeof f.difficulty })}>{['Easy', 'Moderate', 'Hard', 'Expert'].map(d => <option key={d}>{d}</option>)}</select></label>
          </div>
        )}
        <VillageSelect value={f.village} onChange={v => setF({ ...f, village: v })} />
        <div className="form-grid two">
          <label>Date<input type="date" value={f.date} min={toDateInput(Date.now())} onChange={e => setF({ ...f, date: e.target.value })} /></label>
          <label>Price (₹, 0 = free)<input type="number" min={0} value={f.price} onChange={e => setF({ ...f, price: +e.target.value })} /></label>
        </div>
        {mode === 'event' ? (
          <label>Capacity<input type="number" min={0} value={f.capacity} onChange={e => setF({ ...f, capacity: +e.target.value })} /></label>
        ) : (
          <div className="form-grid two">
            <label>Days<input type="number" min={1} value={f.days} onChange={e => setF({ ...f, days: +e.target.value })} /></label>
            <label>Slots<input type="number" min={1} value={f.slots} onChange={e => setF({ ...f, slots: +e.target.value })} /></label>
          </div>
        )}
        <label>Description<textarea rows={3} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></label>
      </Form>
    </>
  );
}

export function BusinessOrders() {
  return <RequireView views={['business']}><OrdersInner /></RequireView>;
}

function OrdersInner() {
  const db = useDB();
  const { me } = useSession();
  const orders = db.orders.filter(o => o.sellerId === me!.id).sort((a, b) => b.at - a.at);
  return (
    <div className="page">
      <h1 className="page-title">Bookings & orders</h1>
      {orders.length === 0 && <Empty icon="list" title="No bookings yet">Bookings for your rooms, rides, activities and goods show up here.</Empty>}
      <ul className="order-list">
        {orders.map(o => {
          const buyer = db.users.find(u => u.id === o.userId);
          return (
            <li key={o.id} className="order">
              <div className="grow">
                <small className="order-kind">{o.type} · {fmtDate(o.serviceDate)}</small>
                <strong>{o.title}</strong>
                <small>{o.detail}</small>
                <small>By {buyer?.name} · {buyer?.phone}</small>
              </div>
              <div className="order-side">
                <b>{inr(o.amount)}</b>
                <span className={'pill s-' + o.status}>{o.status}</span>
                {o.status === 'placed' && <button className="btn small primary" onClick={() => { setOrderStatus(o.id, 'confirmed'); toast('Confirmed'); }}>Confirm</button>}
                {o.status === 'confirmed' && <button className="btn small ghost" onClick={() => { setOrderStatus(o.id, 'completed'); toast('Marked complete'); }}>Complete</button>}
                {buyer && <Link className="link-btn" to={'/inbox/' + buyer.id}>Message</Link>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
