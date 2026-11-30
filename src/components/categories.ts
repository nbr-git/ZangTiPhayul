import type { Scene } from '../data/types';

export const CATEGORIES: { key: string; title: string; blurb: string; to: string; scene: Scene; icon: string; tone: string }[] = [
  { key: 'stays', title: 'Hotels & Homestays', blurb: 'Orchard homes, river cottages, mud houses', to: '/stays', scene: 'stay', icon: 'bed', tone: 'tone-apple' },
  { key: 'taxi', title: 'Taxis & Ride Share', blurb: 'Drivers nearby, shared seats up the valley', to: '/taxi', scene: 'taxi', icon: 'car', tone: 'tone-saffron' },
  { key: 'adventures', title: 'Adventures & Guides', blurb: 'Treks, climbs, ice, passes', to: '/adventures', scene: 'climb', icon: 'mountain', tone: 'tone-glacier' },
  { key: 'events', title: 'Events & Festivals', blurb: 'Saazo, Losar, Nati nights', to: '/events', scene: 'festival', icon: 'calendar', tone: 'tone-dusk' },
  { key: 'shop', title: 'Kinnauri Goods', blurb: 'Shawls, thepang caps, chilgoza', to: '/shop', scene: 'goods', icon: 'bag', tone: 'tone-thepang' },
];
