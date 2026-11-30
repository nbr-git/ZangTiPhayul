import { VILLAGES } from './geo';

// Share of a passing western disturbance's moisture that reaches each valley.
// The Baspa valley catches the most; upper Kinnaur sits in the Himalayan rain shadow.
const WETNESS: Record<string, number> = {
  Chitkul: 1.0, Rakchham: 1.0, Batseri: 0.95, Kamru: 0.95, Sangla: 0.92,
  Kalpa: 0.85, Roghi: 0.85, Kothi: 0.8, 'Reckong Peo': 0.75, Sapni: 0.8,
  Karcham: 0.7, Tapri: 0.65, Ribba: 0.6, Moorang: 0.5, Pooh: 0.45, Khab: 0.4, Nako: 0.5,
};

const DAY = 86400000;

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

export interface DayForecast { date: number; snowCm: number; chance: number; min: number; max: number; sky: 'snow' | 'flurries' | 'cloudy' | 'clear' }
export interface VillageForecast {
  village: string;
  altitude: number;
  days: DayForecast[];
  totalCm: number;
  peakChance: number;
  outlook: string;
  road: string;
}

function seasonFactor(d: Date) {
  return [1, 0.95, 0.7, 0.35, 0.1, 0, 0, 0, 0.05, 0.2, 0.55, 0.85][d.getMonth()];
}

function stormStrength(dayIndex: number) {
  // Disturbances pass every few days; strength varies per system.
  const phase = (dayIndex % 5 + 5) % 5;
  const base = [0.15, 0.9, 1, 0.45, 0.05][phase];
  return base * (0.6 + hash('storm' + Math.floor(dayIndex / 5)) * 0.8);
}

export function forecastFor(village: string, now = Date.now()): VillageForecast {
  const v = VILLAGES[village];
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const altFactor = Math.max(0, (v.alt - 1700) / 1900);
  const wet = WETNESS[village] ?? 0.7;
  const days: DayForecast[] = [];
  for (let i = 0; i < 7; i++) {
    const date = start.getTime() + i * DAY;
    const idx = Math.floor(date / DAY);
    const s = stormStrength(idx) * seasonFactor(new Date(date));
    const jitter = 0.92 + hash(village + idx) * 0.16;
    const snowCm = Math.round(Math.max(0, s * altFactor * wet * 15 * jitter - 1) * 10) / 10;
    const chance = Math.min(97, Math.round(s * (0.45 + altFactor * 0.55) * 100 * jitter));
    const max = Math.round(16 - v.alt / 330 - s * 5 - (1 - seasonFactor(new Date(date))) * -12);
    const min = Math.round(max - 9 - altFactor * 3);
    const sky = snowCm >= 4 ? 'snow' : snowCm > 0 ? 'flurries' : chance > 35 ? 'cloudy' : 'clear';
    days.push({ date, snowCm, chance, min, max, sky });
  }
  return summarize(village, days);
}

export type ForecastSource = 'open-meteo' | 'model';

/** Totals, outlook and road advice for seven days of snow, from either the live forecast or the model. */
export function summarize(village: string, days: DayForecast[]): VillageForecast {
  const v = VILLAGES[village];
  const totalCm = Math.round(days.reduce((a, d) => a + d.snowCm, 0) * 10) / 10;
  const peakChance = Math.max(...days.map(d => d.chance));
  const best = days.reduce((a, d) => (d.snowCm > a.snowCm ? d : a), days[0]);
  const dayName = (t: number) => new Date(t).toLocaleDateString('en-IN', { weekday: 'long' });
  const outlook =
    totalCm >= 25 ? `Heavy snow expected, heaviest on ${dayName(best.date)}. Expect a deep white blanket and possible road closures.` :
    totalCm >= 10 ? `Good snowfall likely, peaking ${dayName(best.date)}. Fresh powder on rooftops and orchards.` :
    totalCm >= 3 ? `Light to moderate snow around ${dayName(best.date)}, melting on sunny slopes by afternoon.` :
    totalCm > 0 ? 'A dusting is possible on high ground; mostly cold and clear.' :
    peakChance > 30 ? 'Cloudy spells but little or no snow at village level.' : 'Dry, crisp and sunny. Snow only on the peaks above.';
  const road =
    totalCm >= 25 ? 'Road likely to close for a day or two after the heaviest snow; carry chains and buffer days.' :
    totalCm >= 10 ? 'Snow chains advised; drive before noon when roads are still frozen firm.' :
    'Roads expected open; black ice possible early morning.';
  return { village, altitude: v.alt, days, totalCm, peakChance, outlook, road };
}

export const rankForecasts = (list: VillageForecast[]) =>
  [...list].sort((a, b) => b.totalCm - a.totalCm || b.peakChance - a.peakChance || b.altitude - a.altitude);

/** Open-Meteo daily fields to our day shape (snowfall_sum is already in cm). */
export function daysFromOpenMeteo(daily: { time: string[]; snowfall_sum: (number | null)[]; precipitation_probability_max: (number | null)[]; temperature_2m_min: (number | null)[]; temperature_2m_max: (number | null)[]; weather_code: (number | null)[] }): DayForecast[] {
  return daily.time.slice(0, 7).map((t, i) => {
    const snowCm = Math.round((daily.snowfall_sum[i] ?? 0) * 10) / 10;
    const chance = Math.round(daily.precipitation_probability_max[i] ?? 0);
    const code = daily.weather_code[i] ?? 0;
    const sky: DayForecast['sky'] = snowCm >= 4 || [73, 75, 86].includes(code) ? 'snow' : snowCm > 0 || [71, 77, 85].includes(code) ? 'flurries' : code >= 2 ? 'cloudy' : 'clear';
    const [y, m, d] = t.split('-').map(Number);
    return { date: new Date(y, m - 1, d).getTime(), snowCm, chance, min: Math.round(daily.temperature_2m_min[i] ?? 0), max: Math.round(daily.temperature_2m_max[i] ?? 0), sky };
  });
}

export function rankedForecasts(now = Date.now()): VillageForecast[] {
  return rankForecasts(Object.keys(VILLAGES).map(v => forecastFor(v, now)));
}

export interface GuideItem { name: string; expect: string }
export interface SnowGuide {
  village: string;
  tagline: string;
  expect: string;
  thingsToDo: GuideItem[];
  viewpoints: GuideItem[];
  activities: GuideItem[];
  cafes: GuideItem[];
  events: GuideItem[];
  itinerary: { day: string; plan: string[] }[];
}

export const SNOW_GUIDES: Record<string, SnowGuide> = {
  Chitkul: {
    village: 'Chitkul',
    tagline: 'The last village on the old Hindustan–Tibet road, buried in white.',
    expect: 'Knee-deep snow between the slate-roofed houses, the Baspa running dark between frozen banks, and temperatures well below zero after sunset. Most guesthouses stay open with wood stoves; power and mobile signal can drop for hours.',
    thingsToDo: [
      { name: 'Walk to the Mathi Devi temple', expect: 'A 10-minute crunch through the village to the carved wooden temple; locals sweep the courtyard each morning.' },
      { name: 'Riverside walk on the Baspa', expect: 'Flat trail along ice-fringed water and boulders capped with snow. Easy, but wear grippy boots.' },
      { name: 'Old wooden houses & granaries', expect: 'Kath-kuni architecture under thick snow, with firewood stacked to the eaves.' },
    ],
    viewpoints: [
      { name: 'ITBP checkpost road toward Nagasti', expect: 'The furthest civilians can go. Expect a white valley closing in with peaks on three sides.' },
      { name: 'Village top above the temple', expect: 'Look down over snow-buried rooftops and smoke curling from chimneys at dusk.' },
    ],
    activities: [
      { name: 'Snowshoe walk toward Nagasti', expect: 'Two to three hours out-and-back with a local guide. Gaiters provided by most homestays.' },
      { name: 'Chitkul Snow Trail Run', expect: 'If you are here on race day, 10 km on packed snow with hot soup at the finish.' },
    ],
    cafes: [
      { name: "Hindustan ka Aakhri Dhaba", expect: 'The famous "last dhaba of India": rajmah-chawal, Maggi and sweet chai by the signboard.' },
      { name: 'Baspa Bank Café', expect: 'Wood-stove room with apple pie and thukpa; closes early when snow is heavy.' },
    ],
    events: [
      { name: 'Winter bonfire nights', expect: 'Homestays light fires most evenings; Kinnauri nati songs if the village is in the mood.' },
    ],
    itinerary: [
      { day: 'Day 1', plan: ['Reach from Sangla by noon (chains on after Rakchham)', 'Check in, warm up with butter tea', 'Sunset walk to Mathi Devi temple', 'Dinner by the stove'] },
      { day: 'Day 2', plan: ['Sunrise from the village top', 'Snowshoe toward the ITBP post and Nagasti', 'Lunch at Hindustan ka Aakhri Dhaba', 'Riverside walk on the Baspa'] },
      { day: 'Day 3', plan: ['Slow breakfast, photograph the snowed-in granaries', 'Drive down to Rakchham or Sangla before afternoon refreeze'] },
    ],
  },
  Rakchham: {
    village: 'Rakchham',
    tagline: 'Boulder meadows and pine forest under fresh powder.',
    expect: 'Wide white meadows framed by pine, the Baspa half-frozen beside the road, and quieter stays than Chitkul. Expect sub-zero nights and bright, glaring mornings.',
    thingsToDo: [
      { name: 'Rakchham Falls', expect: 'Snowmelt cascades partly frozen into ice curtains; the path is short but icy.' },
      { name: 'Meadow walk', expect: 'Flat snowfields behind the village, ideal for photographs and snow angels.' },
    ],
    viewpoints: [
      { name: 'Baspa bridge', expect: 'Turquoise water threading between snow-capped granite boulders.' },
      { name: 'Pine ridge above the camp', expect: 'Short climb to a view down the valley toward Sangla.' },
    ],
    activities: [
      { name: 'Rakchham Bouldering Day', expect: 'On dry days after a snowfall the boulders clear first. Pads and coaching provided.' },
      { name: 'Snow camping', expect: 'Insulated tents at the pine camp with meals included.' },
    ],
    cafes: [
      { name: 'Pine Camp Kitchen', expect: 'Hot siddu with ghee, thukpa and endless chai for camp guests and walk-ins.' },
      { name: 'Roadside chai stall at the bridge', expect: 'Quick stop for chai and pakoras when the sun is out.' },
    ],
    events: [{ name: 'Starry winter nights', expect: 'Clear nights after a storm bring a sky full of stars; camps organise bonfires.' }],
    itinerary: [
      { day: 'Day 1', plan: ['Arrive from Sangla, check into the pine camp', 'Walk to Rakchham Falls', 'Bonfire and stargazing'] },
      { day: 'Day 2', plan: ['Meadow walk at sunrise', 'Bouldering session if rocks are dry', 'Day trip to Chitkul and back'] },
    ],
  },
  Batseri: {
    village: 'Batseri',
    tagline: 'Carved deodar temples in a hush of snow.',
    expect: 'A small, quiet village of apple orchards and carved wood across the Baspa from Sangla. Snow lies longer here on north-facing slopes; very few tourists in winter.',
    thingsToDo: [
      { name: 'Badri Narayan temple', expect: 'Intricate deodar carvings dusted with snow; remove shoes and expect freezing floors.' },
      { name: 'Orchard lanes', expect: 'Bare apple trees in rows of white, with villagers clearing paths at dawn.' },
    ],
    viewpoints: [{ name: 'Batseri ridge', expect: 'View across to Kamru fort and Sangla under snow.' }],
    activities: [{ name: 'Village heritage walk', expect: 'One-hour walk with a local through old houses and granaries.' }],
    cafes: [{ name: 'Home kitchens', expect: 'No cafés as such; homestays serve meals and chai on request.' }],
    events: [{ name: 'Temple rituals on full moon', expect: 'Small gatherings with drums; visitors welcome to watch respectfully.' }],
    itinerary: [
      { day: 'Day 1', plan: ['Cross from Sangla in the morning', 'Badri Narayan temple and orchard lanes', 'Return to Sangla for the night'] },
    ],
  },
  Kamru: {
    village: 'Kamru',
    tagline: 'A five-storey tower fort above Sangla, wrapped in snow.',
    expect: 'Steep lanes up to the Kamru fort, which turns into a fairy-tale tower in snow. Expect slippery stone steps and dramatic views of the Baspa valley.',
    thingsToDo: [
      { name: 'Kamru fort and Kamakhya Devi temple', expect: 'Wear the cap provided at the gate; the wooden balconies are spectacular after fresh snow.' },
      { name: 'Walk the old village', expect: 'Narrow paths between stone houses, firewood stacked high for winter.' },
    ],
    viewpoints: [
      { name: 'Fort courtyard', expect: 'The full sweep of the Baspa valley toward the Kinner Kailash range.' },
      { name: 'Badrinath temple lawn', expect: 'Looking back at the fort tower framed by snowy deodars.' },
    ],
    activities: [{ name: 'Sangla Kanda Meadow Hike', expect: 'Combine with a snowy hike to the Sangla Kanda meadows if the trail is open.' }],
    cafes: [{ name: 'Fort-gate chai stall', expect: 'Small stall for chai and biscuits; often shut in heavy snow.' }],
    events: [{ name: 'Fort festivals', expect: 'The deity is occasionally carried out in winter processions; ask locally.' }],
    itinerary: [
      { day: 'Day 1', plan: ['Morning climb from Sangla (20 min)', 'Fort and temple visit', 'Lunch back in Sangla', 'Sunset at the Badrinath temple lawn'] },
    ],
  },
  Sangla: {
    village: 'Sangla',
    tagline: 'Base camp of the Baspa valley, cosy in snow.',
    expect: 'The busiest Baspa village, with the most stays and food options. Snow settles on the orchards and river cottages; the town stays reachable most days.',
    thingsToDo: [
      { name: 'Baspa riverside', expect: 'Cottages and trout ponds edged with ice; good for slow walks.' },
      { name: 'Day trips', expect: 'Kamru, Batseri, Rakchham and Chitkul are all within an hour in good conditions.' },
    ],
    viewpoints: [{ name: 'Sangla Kanda', expect: 'Meadows above town with the whole valley white below.' }],
    activities: [
      { name: 'Sangla Kanda Meadow Hike', expect: 'Half-day climb through snowy deodar forest.' },
      { name: 'Kinner Kailash Parikrama briefing', expect: 'Off-season, guides here plan spring circuits; good time to book.' },
    ],
    cafes: [
      { name: 'Baspa River Cottages restaurant', expect: 'Warm dining room, trout and Kinnauri rajmah.' },
      { name: 'Market momo shops', expect: 'Steaming plates of momos and thukpa near the bus stand.' },
    ],
    events: [{ name: 'Winter village fairs', expect: 'Occasional fairs with folk dances; check local notices.' }],
    itinerary: [
      { day: 'Day 1', plan: ['Arrive via Karcham', 'Riverside walk', 'Momos in the market'] },
      { day: 'Day 2', plan: ['Kamru fort in the morning', 'Batseri temple after lunch'] },
    ],
  },
  Roghi: {
    village: 'Roghi',
    tagline: 'Cliff-edge hamlet above the Sutlej gorge.',
    expect: 'A dramatic drive past the Roghi cliffs, with snow on the apple terraces and Kinner Kailash straight ahead. The road can be icy; walk the last stretch if unsure.',
    thingsToDo: [
      { name: 'Walk from Kalpa to Roghi', expect: 'Three kilometres along the cliff road with sheer drops and big views.' },
      { name: 'Village lanes', expect: 'Quiet houses with stone roofs and frozen water channels.' },
    ],
    viewpoints: [{ name: 'Roghi cliffs', expect: 'Hold the railing: a near-vertical drop to the Sutlej far below.' }],
    activities: [{ name: 'Sutlej Valley Cycle Descent', expect: 'Runs on dry days only; downhill from Kalpa past Roghi.' }],
    cafes: [{ name: 'Kalpa cafés', expect: 'Roghi has no cafés; eat in Kalpa before or after.' }],
    events: [{ name: 'Shared with Kalpa', expect: 'Join Kalpa\'s winter bonfires and nati evenings.' }],
    itinerary: [{ day: 'Half day', plan: ['Sunrise in Kalpa', 'Walk the cliff road to Roghi', 'Back to Kalpa for lunch'] }],
  },
  Kalpa: {
    village: 'Kalpa',
    tagline: 'Apple orchards facing the Kinner Kailash range.',
    expect: 'Snow on the orchards and rooftops, with the Kinner Kailash and Jorkanden massif glowing pink at sunrise. The road from Reckong Peo is steep; expect morning ice.',
    thingsToDo: [
      { name: 'Sunrise on Kinner Kailash', expect: 'Watch the Shivling pinnacle turn gold. Be on a rooftop by 6:45 am in winter.' },
      { name: 'Narayan-Nagini temple', expect: 'Pagoda-style temple in the old village, quiet in snow.' },
      { name: 'Orchard walks', expect: 'Bare apple trees in the snow; chilgoza pines along the path.' },
    ],
    viewpoints: [
      { name: 'Suicide Point (Roghi road)', expect: 'Cliffside railing with the Sutlej gorge below.' },
      { name: 'Homestay rooftops', expect: 'Most stays face the range directly; best from 6:30 to 8 am.' },
    ],
    activities: [
      { name: 'Sutlej Valley Cycle Descent', expect: 'Downhill switchbacks to Karcham when roads are dry.' },
      { name: 'Weavers Open Day', expect: 'Watch Kinnauri shawls being woven on pit looms.' },
    ],
    cafes: [
      { name: 'Kinner Kailash Café', expect: 'Big windows facing the peaks, apple cider and pancakes.' },
      { name: 'Apple Orchard Homestay kitchen', expect: 'Home-cooked siddu and rajmah for guests and walk-ins with notice.' },
    ],
    events: [{ name: 'Bonfire & Kinnauri Nati evenings', expect: 'Folk dance around the fire in thepang caps; apple cider flows.' }],
    itinerary: [
      { day: 'Day 1', plan: ['Arrive from Reckong Peo', 'Narayan-Nagini temple', 'Bonfire evening'] },
      { day: 'Day 2', plan: ['Sunrise on Kinner Kailash', 'Walk to Roghi and the cliffs', 'Café afternoon facing the range'] },
    ],
  },
  Nako: {
    village: 'Nako',
    tagline: 'A frozen sacred lake below Reo Purgyil.',
    expect: 'Upper Kinnaur is drier, so snow is lighter but it sticks. Expect a frozen lake, mud-brick houses and severe cold: below −15 °C at night in January.',
    thingsToDo: [
      { name: 'Nako Lake', expect: 'Frozen solid in deep winter; locals skate and play on the ice.' },
      { name: 'Nako gompa', expect: 'Eleventh-century Lotsawa Lhakhang murals; carry a torch.' },
    ],
    viewpoints: [{ name: 'Reo Purgyil from the village top', expect: 'Himachal\'s highest peak glowing at sunset.' }],
    activities: [
      { name: 'Frozen Waterfall Ice Climb', expect: 'January and February only, with experienced guides.' },
      { name: 'Snow Leopard Winter Walk', expect: 'Spotting scopes for blue sheep, ibex and, with luck, the leopard.' },
    ],
    cafes: [
      { name: 'Lake View Café', expect: 'Butter tea and thukpa beside the lake.' },
      { name: "Tashi's Momo Kitchen", expect: 'Yak-cheese momos in a smoky, warm room.' },
    ],
    events: [
      { name: 'Ice skating opening', expect: 'The lake officially opens for skating; skates on hire.' },
      { name: 'Losar', expect: 'Tibetan new year with masked dances at the gompa.' },
    ],
    itinerary: [
      { day: 'Day 1', plan: ['Arrive via Khab confluence', 'Lake walk at sunset', 'Momos at Tashi\'s'] },
      { day: 'Day 2', plan: ['Gompa in the morning', 'Waterfall walk', 'Skating if the ice is open'] },
    ],
  },
  Pooh: {
    village: 'Pooh',
    tagline: 'Where green Kinnaur turns to cold desert.',
    expect: 'A dry, wind-scoured landscape where light snow dusts apricot orchards and bare cliffs. Very cold, very clear skies.',
    thingsToDo: [
      { name: 'Old Pooh village', expect: 'Monasteries and apricot terraces above the highway.' },
      { name: 'Khab confluence', expect: 'Where the Spiti meets the Sutlej, ice along both rivers.' },
    ],
    viewpoints: [{ name: 'Khab bridge', expect: 'Dramatic gorge with two rivers meeting below.' }],
    activities: [{ name: 'Winter wildlife drives', expect: 'Ibex and blue sheep on the slopes toward Nako.' }],
    cafes: [{ name: 'Highway dhabas', expect: 'Simple dal-chawal and chai for travellers heading to Nako.' }],
    events: [{ name: 'Losar season', expect: 'Monastery rituals in February.' }],
    itinerary: [{ day: 'Day 1', plan: ['Drive from Reckong Peo', 'Old Pooh walk', 'Continue to Nako via Khab'] }],
  },
};
