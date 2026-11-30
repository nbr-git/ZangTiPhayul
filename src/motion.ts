// Pointer-driven motion: tilting category tiles, press ripples and a small prayer-flag burst for successful bookings.
// Everything checks prefers-reduced-motion at the moment it runs, so switching the OS setting takes effect at once.

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
export const reducedMotion = () => reduce.matches;
/** Phone widths get feedback motion only (like, radio, press-in); tilt, ripples and bursts are desktop-only. */
const phone = window.matchMedia('(max-width: 1023px)');

const TILT = '.cat-card, .cat-wide, .cat-pill, .tilt';
const RIPPLE = '.btn, .cat-card, .cat-wide, .cat-pill, .radio-play, .radio-next, .post-actions button, .tilt';
const FLAG_COLOURS = ['#2f5fa8', '#f4efe3', '#b3261e', '#2f7d4a', '#e0b13a'];

let tilted: HTMLElement | null = null;
let pending: PointerEvent | null = null, frame = 0;
function untilt() {
  pending = null;
  if (!tilted) return;
  tilted.style.removeProperty('--rx'); tilted.style.removeProperty('--ry'); tilted.style.removeProperty('--gx'); tilted.style.removeProperty('--gy');
  tilted.classList.remove('tilting');
  tilted = null;
}

function applyTilt() {
  frame = 0;
  const e = pending; pending = null;
  if (!e) return;
  const el = (e.target as Element).closest<HTMLElement>(TILT);
  if (el !== tilted) untilt();
  if (!el) return;
  const r = el.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
  const max = el.classList.contains('cat-pill') ? 10 : 6;
  el.style.setProperty('--rx', (-y * max).toFixed(2) + 'deg');
  el.style.setProperty('--ry', (x * max).toFixed(2) + 'deg');
  el.style.setProperty('--gx', ((x + 0.5) * 100).toFixed(1) + '%');
  el.style.setProperty('--gy', ((y + 0.5) * 100).toFixed(1) + '%');
  el.classList.add('tilting');
  tilted = el;
}
// Pointer moves can fire several times per frame; measure and write styles at most once per frame.
document.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || reducedMotion() || phone.matches) return untilt();
  pending = e;
  if (!frame) frame = requestAnimationFrame(applyTilt);
}, { passive: true });
document.addEventListener('pointerleave', untilt);

document.addEventListener('pointerdown', e => {
  if (reducedMotion() || phone.matches || e.button > 0) return;
  const el = (e.target as Element).closest<HTMLElement>(RIPPLE);
  if (!el || (el as HTMLButtonElement).disabled) return;
  const r = el.getBoundingClientRect();
  const size = Math.max(r.width, r.height) * 1.6;
  const dot = document.createElement('span');
  dot.className = 'ripple';
  dot.setAttribute('aria-hidden', 'true');
  dot.style.cssText = `width:${size}px;height:${size}px;left:${e.clientX - r.left - size / 2}px;top:${e.clientY - r.top - size / 2}px`;
  if (getComputedStyle(el).position === 'static') el.classList.add('ripple-host');
  el.appendChild(dot);
  dot.addEventListener('animationend', () => dot.remove());
  setTimeout(() => dot.remove(), 600);
}, { passive: true });

/** A short burst of prayer-flag confetti from an element (or the screen centre). Purely decorative; it never blocks taps. */
export function celebrate(from?: Element | null) {
  if (reducedMotion() || phone.matches) return;
  const r = from?.getBoundingClientRect();
  const cx = r ? r.left + r.width / 2 : innerWidth / 2, cy = r ? r.top + r.height / 3 : innerHeight / 2;
  const layer = document.createElement('div');
  layer.className = 'burst';
  layer.setAttribute('aria-hidden', 'true');
  layer.dataset.testid = 'burst';
  for (let i = 0; i < 18; i++) {
    const f = document.createElement('i');
    const a = (Math.PI * 2 * i) / 18 + Math.random() * 0.3, d = 70 + Math.random() * 70;
    f.style.cssText = `left:${cx}px;top:${cy}px;background:${FLAG_COLOURS[i % 5]};--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 40}px;--rot:${Math.random() * 540 - 270}deg;animation-delay:${Math.random() * 40}ms`;
    layer.appendChild(f);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 800);
}

/**
 * Restart a one-shot feedback animation (like, radio controls). Uses a data attribute rather than a class
 * because React rewrites className when the button's state flips in the same click.
 */
export function pulse(el: Element | null | undefined) {
  if (!el || reducedMotion()) return;
  el.removeAttribute('data-pulse');
  void (el as HTMLElement).offsetWidth;
  el.setAttribute('data-pulse', '');
  setTimeout(() => el.removeAttribute('data-pulse'), 500);
}
