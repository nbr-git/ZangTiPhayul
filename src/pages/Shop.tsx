import { useState } from 'react';
import { celebrate } from '../motion';
import { Cover, Gallery } from '../components/Photo';
import { startCheckout } from './Pay';
import { Link, useNavigate } from 'react-router-dom';
import { useDB, useSession } from '../data/store';
import { orderGoods } from '../data/actions';
import type { Attachment, Good } from '../data/types';
import { ShareSheet, useGuard } from '../components/social';
import { Empty, Icon, Sheet, inr, toast } from '../components/ui';
import { useHashScroll } from './Adventures';

const CATS = ['All', 'Clothing', 'Food', 'Craft', 'Jewellery'] as const;

export default function Shop() {
  const db = useDB();
  const { me } = useSession();
  const guard = useGuard();
  const [cat, setCat] = useState<(typeof CATS)[number]>('All');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [checkout, setCheckout] = useState(false);
  const [view, setView] = useState<Good | null>(null);
  const [share, setShare] = useState<Attachment | null>(null);
  const [address, setAddress] = useState('');
  const [payNow, setPayNow] = useState(true);
  const nav = useNavigate();
  useHashScroll();
  const goods = db.goods.filter(g => !g.takenDown && (cat === 'All' || g.category === cat));
  const items = Object.entries(cart).filter(([, q]) => q > 0).map(([id, qty]) => ({ g: db.goods.find(x => x.id === id)!, qty })).filter(x => x.g);
  const total = items.reduce((s, x) => s + x.qty * x.g.price, 0);
  const count = items.reduce((s, x) => s + x.qty, 0);
  const add = (g: Good) => guard(() => {
    if ((cart[g.id] ?? 0) >= g.stock) return toast('No more in stock');
    setCart(c => ({ ...c, [g.id]: (c[g.id] ?? 0) + 1 })); toast(`Added ${g.name}`);
  });

  return (
    <div className="page">
      <div className="shop-head">
        <h1 className="page-title">Kinnauri goods</h1>
        <p className="muted">Handwoven, hand-cracked, sun-dried. Sold by makers.</p>
      </div>
      <div className="shawl-border" aria-hidden="true" />
      <div className="chips">{CATS.map(c => <button key={c} className={'chip' + (cat === c ? ' on' : '')} onClick={() => setCat(c)}>{c}</button>)}</div>
      {goods.length === 0 && <Empty icon="bag" title="Nothing here yet" />}
      <div className="goods-grid">
        {goods.map(g => (
          <article key={g.id} id={g.id} className="good">
            <button className="good-art" onClick={() => setView(g)} aria-label={'View ' + g.name}><Cover item={g} /></button>
            <div className="good-body">
              <strong>{g.name}</strong>
              <small>{db.users.find(u => u.id === g.ownerId)?.name}</small>
              <div className="row-between">
                <b>{inr(g.price)}</b>
                <button className="add-btn" disabled={g.stock === 0} onClick={() => add(g)} aria-label={'Add ' + g.name}><Icon name="plus" size={20} /></button>
              </div>
              {g.stock <= 5 && <small className={g.stock ? 'low' : 'low out'}>{g.stock ? `Only ${g.stock} left` : 'Sold out'}</small>}
            </div>
          </article>
        ))}
      </div>

      {count > 0 && (
        <button className="cart-bar" onClick={() => setCheckout(true)}>
          <Icon name="bag" /><span>{count} item{count > 1 ? 's' : ''}</span><b>{inr(total)}</b><span>Checkout →</span>
        </button>
      )}

      <Sheet open={!!view} onClose={() => setView(null)} title={view?.name}>
        {view && <>
          <div className="sheet-art"><Cover item={view} /></div>
          <Gallery photos={view.photos} title={view.name} />
          <p>{view.description}</p>
          <p className="muted small">{view.category} · {view.stock} in stock</p>
          <div className="row">
            <button className="btn ghost" onClick={() => setShare({ type: 'good', id: view.id, title: view.name })}><Icon name="share" /> Share</button>
            <button className="btn primary grow" disabled={!view.stock} onClick={() => { add(view); setView(null); }}>Add · {inr(view.price)}</button>
          </div>
        </>}
      </Sheet>

      <Sheet open={checkout} onClose={() => setCheckout(false)} title="Your order">
        <ul className="cart-list">
          {items.map(({ g, qty }) => (
            <li key={g.id}>
              <span className="grow">{g.name}<small>{inr(g.price)} each</small></span>
              <div className="stepper">
                <button onClick={() => setCart(c => ({ ...c, [g.id]: qty - 1 }))} aria-label="Less">−</button>
                <span>{qty}</span>
                <button onClick={() => setCart(c => ({ ...c, [g.id]: Math.min(g.stock, qty + 1) }))} aria-label="More">+</button>
              </div>
            </li>
          ))}
        </ul>
        <label className="block-label">Deliver to<textarea rows={2} value={address} onChange={e => setAddress(e.target.value)} placeholder="Address, or leave blank to pick up in Kalpa" /></label>
        <fieldset className="pay-choice">
          <legend>Payment</legend>
          <label><input type="radio" name="pay" checked={payNow} onChange={() => setPayNow(true)} /> Pay now by card <small>(test payment)</small></label>
          <label><input type="radio" name="pay" checked={!payNow} onChange={() => setPayNow(false)} /> Cash / UPI on delivery</label>
        </fieldset>
        <p className="fare">Total <b>{inr(total)}</b></p>
        <button className="btn primary block" disabled={!me || items.length === 0} onClick={async () => {
          const placed = orderGoods(items.map(x => ({ id: x.g.id, qty: x.qty })), address.trim());
          setCart({}); setCheckout(false); celebrate(); toast(`${placed.length} order${placed.length > 1 ? 's' : ''} placed`);
          if (payNow && placed.length) { const e = await startCheckout(placed.map(o => o.id), nav); if (e) toast(e); }
        }}>{payNow ? `Place order & pay ${inr(total)}` : 'Place order'}</button>
        <Link to="/history" className="btn ghost block" onClick={() => setCheckout(false)}>My orders</Link>
      </Sheet>
      <ShareSheet item={share} open={!!share} onClose={() => setShare(null)} />
    </div>
  );
}
