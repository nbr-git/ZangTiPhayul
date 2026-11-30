import { useState, type FormEvent, type ReactNode } from 'react';
import { Cover, PhotoPicker } from '../components/Photo';
import { PayBadge } from './Pay';
import { SellerUpi } from '../components/UpiPay';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { uid, useDB, useSession } from '../data/store';
import {
  addActivity, addEvent, addGood, addGuide, addRoom, addStay, addTaxi, createPost, setOrderStatus, setTaxiAvailable, toggleRoom,
  updateActivity, updateEvent, updateGood, updateGuide, updatePost, updateStay, updateTaxi,
} from '../data/actions';
import { VILLAGE_NAMES } from '../data/geo';
import type { Activity, ActivityType, EventItem, Good, Guide, Post, Room, Scene, Stay, Taxi } from '../data/types';
import Art from '../components/Art';
import { RequireView } from '../components/Layout';
import { TempleTower } from '../components/Temple';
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
        <TempleTower size={150} mono="rgba(255,255,255,.1)" className="biz-temple" />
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

      <div className="dash-cols">
      <div className="dash-main">
      {stays.map(s => {
        const occ = s.rooms.filter(r => r.occupied).length;
        return (
          <section key={s.id} className="dash-card">
            <div className="dash-card-head">
              <div><span className="tag">{s.type}</span><h3>{s.name}</h3><small>{s.village} · {inr(s.pricePerNight)}/night</small></div>
              <div className="dash-actions">
                {s.takenDown && <span className="pill s-cancelled">Taken down</span>}
                <EditLink to={`/business/edit/stay/${s.id}`} label={s.name} />
              </div>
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
            <div><span className="tag">taxi</span><h3>{t.vehicle}</h3><small>{t.plate} · {t.village} · {inr(t.perKm)}/km</small>
              <div className="dash-actions left">{t.takenDown && <span className="pill s-cancelled">Taken down</span>}<EditLink to={`/business/edit/taxi/${t.id}`} label={t.vehicle} /></div>
            </div>
            <div className="toggle-wrap"><small>{t.available ? 'On duty' : 'Off duty'}</small><Toggle on={t.available} onChange={v => { setTaxiAvailable(t.id, v); toast(v ? 'You are visible as available' : 'You are off duty'); }} label="Available for rides" /></div>
          </div>
          <p className="small muted">Travellers with "Available nearby" on can see and book you while you're on duty.</p>
        </section>
      ))}
      </div>

      <div className="dash-side">
      <ListingGroup title="Guide profiles" items={guides.map(g => ({ edit: `/business/edit/guide/${g.id}`, id: g.id, title: g.name, sub: g.specialties.join(', '), down: g.takenDown }))} />
      <ListingGroup title="Adventure activities" items={acts.map(a => ({ edit: `/business/edit/activity/${a.id}`, id: a.id, title: a.title, sub: `${fmtDate(a.nextDate)} · ${a.booked}/${a.slots} booked`, down: a.takenDown, scene: a.scene, photos: a.photos }))} />
      <ListingGroup title="Events" items={events.map(e => ({ edit: `/business/edit/event/${e.id}`, id: e.id, title: e.title, sub: `${fmtDate(e.date)} · ${e.attendees.length} signed up`, down: e.takenDown, scene: e.scene, photos: e.photos }))} />
      <ListingGroup title="Products" items={goods.map(g => ({ edit: `/business/edit/product/${g.id}`, id: g.id, title: g.name, sub: `${inr(g.price)} · ${g.stock} in stock`, down: g.takenDown, scene: g.scene, photos: g.photos }))} />
      <ListingGroup title="Ads & posts" items={ads.map(p => ({ edit: `/business/edit/ad/${p.id}`, id: p.id, title: p.title ?? p.text.slice(0, 40), sub: `${p.kind} · ${p.likes.length} likes · ${p.comments.length} comments`, down: p.takenDown, scene: p.scene, photos: p.image ? [p.image] : undefined }))} />
      </div>
      </div>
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

function EditLink({ to, label }: { to: string; label: string }) {
  return <Link to={to} className="btn ghost small edit-btn" aria-label={'Edit ' + label}><Icon name="edit" size={16} /> Edit</Link>;
}

function ListingGroup({ title, items }: { title: string; items: { id: string; edit: string; title: string; sub: string; down?: boolean; scene?: Scene; photos?: string[] }[] }) {
  if (!items.length) return null;
  return (
    <section className="section">
      <h3 className="sub">{title}</h3>
      <ul className="mini-list">
        {items.map(i => (
          <li key={i.id}>
            {i.scene && <span className="thumb"><Cover item={{ id: i.id, scene: i.scene, photos: i.photos }} /></span>}
            <span className="grow"><strong>{i.title}</strong><small>{i.sub}</small></span>
            {i.down && <span className="pill s-cancelled">Taken down</span>}
            <EditLink to={i.edit} label={i.title} />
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

const EDIT_TITLES: Record<string, string> = {
  product: 'Edit product', ad: 'Edit ad', stay: 'Edit property', taxi: 'Edit taxi listing', guide: 'Edit guide profile', event: 'Edit event', activity: 'Edit activity',
};

export function BusinessEdit() {
  return <RequireView views={['business']}><EditInner /></RequireView>;
}

function EditInner() {
  const { kind = '', id = '' } = useParams();
  const db = useDB();
  const { me } = useSession();
  const mine = (o?: { ownerId?: string; authorId?: string }) => !!o && ((o.ownerId ?? o.authorId) === me!.id || me!.role === 'admin');
  const item =
    kind === 'product' ? db.goods.find(x => x.id === id) :
    kind === 'ad' ? db.posts.find(x => x.id === id) :
    kind === 'stay' ? db.stays.find(x => x.id === id) :
    kind === 'taxi' ? db.taxis.find(x => x.id === id) :
    kind === 'guide' ? db.guides.find(x => x.id === id) :
    kind === 'event' ? db.events.find(x => x.id === id) :
    kind === 'activity' ? db.activities.find(x => x.id === id) : undefined;
  if (!item || !mine(item)) return <div className="page"><Empty icon="store" title="Listing not found">It may have been removed, or it belongs to another business. <Link to="/business">Back to dashboard</Link></Empty></div>;
  return (
    <div className="page">
      <Link to="/business" className="back-link"><Icon name="back" size={18} /> Dashboard</Link>
      <h1 className="page-title">{EDIT_TITLES[kind]}</h1>
      {item.takenDown && <p className="notice">An admin has taken this listing down. Your edits are saved, but travellers won't see it until an admin restores it.</p>}
      {kind === 'product' && <ProductForm existing={item as Good} key={id} />}
      {kind === 'ad' && <AdForm existing={item as Post} key={id} />}
      {kind === 'stay' && <StayForm existing={item as Stay} key={id} />}
      {kind === 'taxi' && <TaxiForm existing={item as Taxi} key={id} />}
      {kind === 'guide' && <GuideForm existing={item as Guide} key={id} />}
      {kind === 'event' && <EventForm existingEvent={item as EventItem} key={id} />}
      {kind === 'activity' && <EventForm existingActivity={item as Activity} key={id} />}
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
const homeVillage = (v?: string, fallback = 'Kalpa') => v && VILLAGE_NAMES.includes(v) ? v : fallback;

function ProductForm({ existing }: { existing?: Good }) {
  const done = useDone('/business', existing ? 'Product updated' : 'Product listed in the shop');
  const [f, setF] = useState({
    name: existing?.name ?? '', category: existing?.category ?? 'Clothing' as Good['category'],
    price: existing?.price ?? 1000, stock: existing?.stock ?? 10, description: existing?.description ?? '', photos: existing?.photos ?? [] as string[],
  });
  return (
    <Form cta={existing ? 'Save changes' : 'List product'} onSubmit={() => {
      const scene: Scene = f.category === 'Food' ? 'orchard' : 'goods';
      if (existing) updateGood(existing.id, { ...f, name: f.name.trim(), scene });
      else addGood({ ...f, name: f.name.trim(), scene, pattern: 0 });
      done();
    }}>
      <label>Product name<input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} required placeholder="e.g. Kinnauri shawl, maroon border" /></label>
      <label>Category<select value={f.category} onChange={e => setF({ ...f, category: e.target.value as Good['category'] })}>{['Clothing', 'Food', 'Craft', 'Jewellery'].map(c => <option key={c}>{c}</option>)}</select></label>
      <div className="form-grid two">
        <label>Price (₹)<input type="number" min={1} value={f.price} onChange={e => setF({ ...f, price: +e.target.value })} /></label>
        <label>Stock<input type="number" min={0} value={f.stock} onChange={e => setF({ ...f, stock: +e.target.value })} /></label>
      </div>
      <label>Description<textarea rows={3} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></label>
      <PhotoPicker value={f.photos} onChange={photos => setF({ ...f, photos })} />
    </Form>
  );
}

function AdForm({ existing }: { existing?: Post }) {
  const { me } = useSession();
  const done = useDone('/business', existing ? 'Ad updated' : 'Ad is live in the feed');
  const isPost = existing?.kind === 'post';
  const [f, setF] = useState({
    title: existing?.title ?? '', text: existing?.text ?? '', cta: existing?.cta ?? 'Book stays',
    scene: existing?.scene ?? 'peak' as Scene, village: existing?.village ?? homeVillage(me!.village),
    image: existing?.image,
  });
  return (
    <Form cta={existing ? 'Save changes' : 'Publish ad'} onSubmit={() => {
      const data = { ...f, title: f.title.trim() || undefined, text: f.text.trim(), cta: isPost ? undefined : f.cta };
      if (existing) updatePost(existing.id, data);
      else createPost({ kind: 'ad', ...data });
      done();
    }}>
      {f.image ? <div className="ad-preview"><img className="cover-photo" src={f.image} alt="" /><span>{f.title || (isPost ? '' : 'Your headline')}</span></div> : <div className="ad-preview"><Art scene={f.scene} seed={existing?.id ?? (f.title || 'ad')} /><span>{f.title || (isPost ? '' : 'Your headline')}</span></div>}
      <PhotoPicker label="Photo" max={1} value={f.image ? [f.image] : []} onChange={v => setF({ ...f, image: v[0] })} />
      <label>{isPost ? 'Title (optional)' : 'Headline'}<input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} required={!isPost} /></label>
      <label>Text<textarea rows={3} value={f.text} onChange={e => setF({ ...f, text: e.target.value })} required /></label>
      <div className="form-grid two">
        {!isPost && <label>Button<select value={f.cta} onChange={e => setF({ ...f, cta: e.target.value })}>{['Book stays', 'See adventures', 'Shop goods', 'See events'].map(c => <option key={c}>{c}</option>)}</select></label>}
        {!f.image && <label>Artwork<select value={f.scene} onChange={e => setF({ ...f, scene: e.target.value as Scene })}>{(['peak', 'village', 'waterfall', 'trek', 'climb', 'lake', 'orchard', 'festival', 'goods'] as Scene[]).map(s => <option key={s}>{s}</option>)}</select></label>}
      </div>
      <VillageSelect value={f.village} onChange={v => setF({ ...f, village: v })} />
    </Form>
  );
}

function StayForm({ existing }: { existing?: Stay }) {
  const done = useDone('/business', existing ? 'Property updated' : 'Stay listed — manage rooms from your dashboard');
  const { me } = useSession();
  const [f, setF] = useState({
    name: existing?.name ?? '', type: existing?.type ?? 'homestay' as 'hotel' | 'homestay', village: existing?.village ?? 'Sangla',
    price: existing?.pricePerNight ?? 2000, rooms: 3, amenities: existing?.amenities.join(', ') ?? 'Mountain view, Hot water, Home food',
    description: existing?.description ?? '', phone: existing?.phone ?? me!.phone, photos: existing?.photos ?? [] as string[],
  });
  const [rooms, setRooms] = useState<Room[]>(existing?.rooms ?? []);
  const [newRoom, setNewRoom] = useState('');
  return (
    <Form cta={existing ? 'Save changes' : 'List property'} onSubmit={() => {
      const base = { name: f.name.trim(), type: f.type, village: f.village, pricePerNight: f.price, amenities: list(f.amenities), description: f.description, phone: f.phone, photos: f.photos };
      if (existing) {
        if (!rooms.length) return toast('Keep at least one room');
        updateStay(existing.id, { ...base, rooms: rooms.map(r => ({ ...r, name: r.name.trim() || 'Room' })) });
      } else {
        addStay({ ...base, scene: f.type === 'hotel' ? 'river' : 'stay',
          rooms: Array.from({ length: Math.max(1, f.rooms) }, (_, i) => ({ id: 'r' + (i + 1), name: `Room ${i + 1}`, occupied: false })) });
      }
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
        {!existing && <label>Rooms<input type="number" min={1} max={40} value={f.rooms} onChange={e => setF({ ...f, rooms: +e.target.value })} /></label>}
      </div>
      {existing && (
        <fieldset className="room-editor">
          <legend>Rooms</legend>
          {rooms.map((r, i) => (
            <div key={r.id} className="room-edit-row">
              <input value={r.name} aria-label={`Room ${i + 1} name`} onChange={e => setRooms(rs => rs.map(x => x.id === r.id ? { ...x, name: e.target.value } : x))} />
              <span className={'pill ' + (r.occupied ? 's-cancelled' : 's-completed')}>{r.occupied ? 'Occupied' : 'Empty'}</span>
              <button type="button" className="icon-btn" disabled={r.occupied} aria-label={`Remove ${r.name}`} title={r.occupied ? 'Mark empty on the dashboard before removing' : 'Remove room'}
                onClick={() => setRooms(rs => rs.filter(x => x.id !== r.id))}><Icon name="trash" size={18} /></button>
            </div>
          ))}
          <div className="room-edit-row">
            <input value={newRoom} onChange={e => setNewRoom(e.target.value)} placeholder="Add a room" aria-label="New room name" />
            <button type="button" className="btn small ghost" onClick={() => { setRooms(rs => [...rs, { id: uid('r'), name: newRoom.trim() || `Room ${rs.length + 1}`, occupied: false }]); setNewRoom(''); }}>Add</button>
          </div>
          <small className="muted">Occupied rooms can't be removed. Mark them empty from the dashboard first.</small>
        </fieldset>
      )}
      <label>Amenities (comma separated)<input value={f.amenities} onChange={e => setF({ ...f, amenities: e.target.value })} /></label>
      <label>Phone<input type="tel" value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} required /></label>
      <label>Description<textarea rows={3} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></label>
      <PhotoPicker value={f.photos} onChange={photos => setF({ ...f, photos })} />
    </Form>
  );
}

function TaxiForm({ existing }: { existing?: Taxi }) {
  const { me } = useSession();
  const done = useDone('/business', existing ? 'Taxi listing updated' : 'You are listed as a taxi driver');
  const [f, setF] = useState({
    driverName: existing?.driverName ?? me!.name, vehicle: existing?.vehicle ?? 'Mahindra Bolero', plate: existing?.plate ?? 'HP-25-',
    seats: existing?.seats ?? 7, perKm: existing?.perKm ?? 22, phone: existing?.phone ?? me!.phone,
    village: existing?.village ?? 'Reckong Peo', languages: existing?.languages.join(', ') ?? 'Hindi, Kinnauri', photos: existing?.photos ?? [] as string[],
  });
  return (
    <Form cta={existing ? 'Save changes' : 'List my taxi'} onSubmit={() => {
      if (existing) updateTaxi(existing.id, { ...f, languages: list(f.languages) });
      else addTaxi({ ...f, languages: list(f.languages), available: true });
      done();
    }}>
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
      <PhotoPicker label="Car photos" value={f.photos} onChange={photos => setF({ ...f, photos })} />
    </Form>
  );
}

function GuideForm({ existing }: { existing?: Guide }) {
  const { me } = useSession();
  const done = useDone('/business', existing ? 'Guide profile updated' : 'Guide profile published');
  const [f, setF] = useState({
    name: existing?.name ?? me!.name, village: existing?.village ?? 'Sangla',
    specialties: existing?.specialties.join(', ') ?? 'Kinner Kailash parikrama, Day hikes', languages: existing?.languages.join(', ') ?? 'Hindi, English',
    years: existing?.years ?? 5, perDay: existing?.perDay ?? 2500, phone: existing?.phone ?? me!.phone, bio: existing?.bio ?? '', photos: existing?.photos ?? [] as string[],
  });
  return (
    <Form cta={existing ? 'Save changes' : 'Publish guide profile'} onSubmit={() => {
      const data = { ...f, specialties: list(f.specialties), languages: list(f.languages) };
      if (existing) updateGuide(existing.id, data); else addGuide(data);
      done();
    }}>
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
      <PhotoPicker value={f.photos} onChange={photos => setF({ ...f, photos })} />
    </Form>
  );
}

const SCENE_FOR: Record<ActivityType, Scene> = { trek: 'trek', climb: 'climb', rafting: 'river', cycling: 'river', camping: 'stay', snow: 'lake', culture: 'village' };

function EventForm({ existingEvent, existingActivity }: { existingEvent?: EventItem; existingActivity?: Activity }) {
  const db = useDB();
  const { me } = useSession();
  const editing = !!(existingEvent || existingActivity);
  const done = useDone('/business', editing ? 'Changes saved' : 'Published');
  const myGuides = db.guides.filter(g => g.ownerId === me!.id);
  const [mode, setMode] = useState<'event' | 'activity'>(existingActivity ? 'activity' : 'event');
  const e0 = existingEvent, a0 = existingActivity;
  const [f, setF] = useState({
    title: e0?.title ?? a0?.title ?? '',
    village: e0?.village ?? (a0 && VILLAGE_NAMES.includes(a0.location) ? a0.location : 'Kalpa'),
    location: a0?.location ?? '',
    date: toDateInput(e0?.date ?? a0?.nextDate ?? Date.now() + 7 * 86400000),
    description: e0?.description ?? a0?.description ?? '', price: e0?.price ?? a0?.price ?? 0,
    capacity: e0?.capacity ?? 50, kind: e0?.kind ?? 'event' as EventItem['kind'],
    type: a0?.type ?? 'trek' as ActivityType, difficulty: a0?.difficulty ?? 'Moderate' as Activity['difficulty'],
    days: a0?.days ?? 1, slots: a0?.slots ?? 10, photos: e0?.photos ?? a0?.photos ?? [] as string[],
  });
  const keepHour = (orig: number | undefined, fallback: number) => fromDateInput(f.date, orig ? new Date(orig).getHours() : fallback);
  return (
    <>
      {!editing && (
        <div className="seg wide">
          <button type="button" className={mode === 'event' ? 'on' : ''} onClick={() => setMode('event')}>Local event / festival</button>
          <button type="button" className={mode === 'activity' ? 'on' : ''} onClick={() => setMode('activity')}>Guided activity</button>
        </div>
      )}
      <Form cta={editing ? 'Save changes' : mode === 'event' ? 'Publish event' : 'Publish activity'} onSubmit={() => {
        if (mode === 'event') {
          const data = { title: f.title.trim(), kind: f.kind, village: f.village, date: keepHour(e0?.date, 11), description: f.description, price: f.price, capacity: f.capacity || undefined, photos: f.photos };
          if (e0) {
            if (data.capacity && data.capacity < e0.attendees.length) return toast(`${e0.attendees.length} people have already signed up`);
            updateEvent(e0.id, data);
          } else addEvent({ ...data, scene: f.kind === 'adventure' ? 'trek' : 'festival' });
        } else {
          const data = { title: f.title.trim(), type: f.type, location: (a0 ? f.location.trim() : '') || f.village, difficulty: f.difficulty, days: f.days, price: f.price, nextDate: keepHour(a0?.nextDate, 7), slots: f.slots, description: f.description, scene: SCENE_FOR[f.type], photos: f.photos };
          if (a0) {
            if (f.slots < a0.booked) return toast(`${a0.booked} slots are already booked`);
            updateActivity(a0.id, data);
          } else addActivity({ ...data, guideId: myGuides[0]?.id });
        }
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
        {mode === 'activity' && a0
          ? <label>Route / location<input value={f.location} onChange={e => setF({ ...f, location: e.target.value })} required /></label>
          : <VillageSelect value={f.village} onChange={v => setF({ ...f, village: v })} />}
        <div className="form-grid two">
          <label>Date<input type="date" value={f.date} min={editing ? undefined : toDateInput(Date.now())} onChange={e => setF({ ...f, date: e.target.value })} /></label>
          <label>Price (₹, 0 = free)<input type="number" min={0} value={f.price} onChange={e => setF({ ...f, price: +e.target.value })} /></label>
        </div>
        {mode === 'event' ? (
          <label>Capacity<input type="number" min={0} value={f.capacity} onChange={e => setF({ ...f, capacity: +e.target.value })} /></label>
        ) : (
          <div className="form-grid two">
            <label>Days<input type="number" min={1} value={f.days} onChange={e => setF({ ...f, days: +e.target.value })} /></label>
            <label>Slots<input type="number" min={a0?.booked || 1} value={f.slots} onChange={e => setF({ ...f, slots: +e.target.value })} /></label>
          </div>
        )}
        {editing && (existingEvent ? existingEvent.attendees.length > 0 : (existingActivity?.booked ?? 0) > 0) && (
          <small className="muted">Travellers who already signed up will see the new title and date in their history.</small>
        )}
        <label>Description<textarea rows={3} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></label>
        <PhotoPicker value={f.photos} onChange={photos => setF({ ...f, photos })} />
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
            <li key={o.id} className={'order' + (o.upi && o.status !== 'cancelled' && o.payment?.status !== 'paid' ? ' with-upi' : '')}>
              <div className="grow">
                <small className="order-kind">{o.type} · {fmtDate(o.serviceDate)}</small>
                <strong>{o.title}</strong>
                <small>{o.detail}</small>
                <small>By {buyer?.name} · {buyer?.phone}</small>
              </div>
              <div className="order-side">
                <b>{inr(o.amount)}</b>
                <span className={'pill s-' + o.status}>{o.status}</span>
                <PayBadge o={o} />
                {o.status === 'placed' && !(o.upi && !o.payment) && <button className="btn small primary" onClick={() => { setOrderStatus(o.id, 'confirmed'); toast('Confirmed'); }}>Confirm</button>}
                {o.status === 'confirmed' && <button className="btn small ghost" onClick={() => { setOrderStatus(o.id, 'completed'); toast('Marked complete'); }}>Complete</button>}
                {buyer && <Link className="link-btn" to={'/inbox/' + buyer.id}>Message</Link>}
              </div>
              <SellerUpi o={o} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
