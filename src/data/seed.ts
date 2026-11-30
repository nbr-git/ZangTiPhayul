import type { DB, User, Taxi, Order } from './types';
import { DEMO_HASHES } from './demoHashes';

const DAY = 86400000;
function at(days: number, hour = 9): number {
  const d = new Date();
  d.setHours(hour, 0, 0, 0);
  return d.getTime() + days * DAY;
}

const u = (id: string, username: string, role: User['role'], name: string, extra: Partial<User> = {}): User => ({
  id, username, passwordHash: DEMO_HASHES[id] ?? '', role, name,
  email: `${username.toLowerCase()}@zangti.in`, phone: '+91 94180 ' + String(10000 + Math.abs(hash(id)) % 89999),
  friends: [], createdAt: at(-120), ...extra,
});

function hash(s: string) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return h; }

export function buildSeed(): DB {
  const users: User[] = [
    u('admin', 'Admin', 'admin', 'ZangTi Admin', { email: 'admin@zangti.in', village: 'Reckong Peo' }),
    u('b-negi', 'negi_homestays', 'business', 'Negi Family Homestays', { village: 'Kalpa', bio: 'Three generations hosting in apple country.' }),
    u('b-baspa', 'baspa_cottages', 'business', 'Baspa River Cottages', { village: 'Sangla' }),
    u('b-nako', 'nako_mudhouse', 'business', 'Nako Lake Mud House', { village: 'Nako' }),
    u('b-tashi', 'tashi_taxi', 'business', 'Tashi Negi', { village: 'Reckong Peo', bio: 'Bolero on the Peo–Chitkul run since 2009.' }),
    u('b-sonam', 'sonam_rides', 'business', 'Sonam Bodh', { village: 'Pooh' }),
    u('b-jagdish', 'jagdish_cabs', 'business', 'Jagdish Negi', { village: 'Sangla' }),
    u('b-rinchen', 'rinchen_innova', 'business', 'Rinchen Dorje', { village: 'Kalpa' }),
    u('b-vikram', 'vikram_tempo', 'business', 'Vikram Thakur', { village: 'Tapri' }),
    u('b-dorje', 'dorje_treks', 'business', 'Dorje Treks & Climbs', { village: 'Sangla', bio: 'IMF-certified guides. Kinner Kailash parikrama specialists.' }),
    u('b-lobzang', 'lobzang_guide', 'business', 'Lobzang Thinley', { village: 'Nako' }),
    u('b-looms', 'kinnauri_looms', 'business', 'Kinnauri Looms Collective', { village: 'Kalpa', bio: 'Handwoven shawls & thepang caps by 40 women weavers.' }),
    u('b-orchard', 'ribba_orchards', 'business', 'Ribba Orchards & Dry Fruit', { village: 'Ribba' }),
    u('u-ankita', 'ankita', 'user', 'Ankita Sharma', { village: 'Delhi', bio: 'Chasing snow lines.' }),
    u('u-rohan', 'rohan', 'user', 'Rohan Mehta', { village: 'Chandigarh' }),
    u('u-pema', 'pema', 'user', 'Pema Dolma', { village: 'Reckong Peo' }),
    u('u-meera', 'meera', 'user', 'Meera Iyer', { village: 'Bengaluru' }),
  ];
  const friend = (a: string, b: string) => {
    users.find(x => x.id === a)!.friends.push(b);
    users.find(x => x.id === b)!.friends.push(a);
  };
  friend('u-ankita', 'u-rohan'); friend('u-ankita', 'u-pema'); friend('u-rohan', 'u-meera'); friend('u-pema', 'u-meera');

  const taxis: Taxi[] = [
    { id: 't1', ownerId: 'b-tashi', driverName: 'Tashi Negi', vehicle: 'Mahindra Bolero', plate: 'HP-25-A-4411', seats: 7, perKm: 22, phone: '+91 94180 41122', village: 'Reckong Peo', available: true, languages: ['Hindi', 'Kinnauri', 'English'], rating: 4.8 },
    { id: 't2', ownerId: 'b-sonam', driverName: 'Sonam Bodh', vehicle: 'Mahindra Scorpio', plate: 'HP-25-B-0907', seats: 6, perKm: 24, phone: '+91 98160 22981', village: 'Pooh', available: true, languages: ['Hindi', 'Bhoti'], rating: 4.6 },
    { id: 't3', ownerId: 'b-jagdish', driverName: 'Jagdish Negi', vehicle: 'Toyota Innova', plate: 'HP-25-C-1212', seats: 7, perKm: 26, phone: '+91 94590 77123', village: 'Sangla', available: true, languages: ['Hindi', 'Kinnauri'], rating: 4.9 },
    { id: 't4', ownerId: 'b-rinchen', driverName: 'Rinchen Dorje', vehicle: 'Toyota Innova Crysta', plate: 'HP-25-A-8080', seats: 6, perKm: 28, phone: '+91 70180 33410', village: 'Kalpa', available: false, languages: ['Hindi', 'English'], rating: 4.7 },
    { id: 't5', ownerId: 'b-vikram', driverName: 'Vikram Thakur', vehicle: 'Force Tempo Traveller', plate: 'HP-06-D-5521', seats: 12, perKm: 32, phone: '+91 98050 11876', village: 'Tapri', available: true, languages: ['Hindi', 'Pahari'], rating: 4.5 },
  ];

  const orders: Order[] = [
    { id: 'o1', userId: 'u-ankita', type: 'stay', refId: 's1', sellerId: 'b-negi', title: 'Apple Orchard Homestay', detail: 'Kinner Kailash View room · 2 nights', serviceDate: at(-40, 14), endDate: at(-38, 11), qty: 2, amount: 5000, status: 'completed', priority: 'normal', at: at(-55) },
    { id: 'o2', userId: 'u-ankita', type: 'activity', refId: 'a2', sellerId: 'b-dorje', title: 'Sangla Kanda Meadow Hike', detail: '2 people', serviceDate: at(-39), qty: 2, amount: 3000, status: 'completed', priority: 'normal', at: at(-50) },
    { id: 'o3', userId: 'u-ankita', type: 'stay', refId: 's3', sellerId: 'b-baspa', title: 'Baspa River Cottages', detail: 'Riverside Cottage · 3 nights', serviceDate: at(12, 14), endDate: at(15, 11), qty: 3, amount: 10500, status: 'confirmed', priority: 'normal', at: at(-3) },
    { id: 'o4', userId: 'u-rohan', type: 'goods', refId: 'g1', sellerId: 'b-looms', title: 'Kinnauri Shawl — Saffron Border', detail: '1 × shawl, ship to Chandigarh', serviceDate: at(4), qty: 1, amount: 6800, status: 'placed', priority: 'high', at: at(-1) },
    { id: 'o5', userId: 'u-meera', type: 'activity', refId: 'a1', sellerId: 'b-dorje', title: 'Kinner Kailash Parikrama', detail: '1 person', serviceDate: at(20), qty: 1, amount: 18500, status: 'placed', priority: 'normal', at: at(-2) },
    { id: 'o6', userId: 'u-pema', type: 'goods', refId: 'g4', sellerId: 'b-orchard', title: 'Chilgoza Pine Nuts (500 g)', detail: '2 packs', serviceDate: at(3), qty: 2, amount: 2400, status: 'placed', priority: 'urgent', at: at(0, 8) },
    { id: 'o7', userId: 'u-rohan', type: 'taxi', refId: 't3', sellerId: 'b-jagdish', title: 'Taxi · Karcham → Chitkul', detail: 'Jagdish Negi · Innova', serviceDate: at(-10), qty: 1, amount: 2900, status: 'completed', priority: 'low', at: at(-12) },
  ];

  const db: DB = {
    version: 3,
    users,
    places: [
      { id: 'p1', name: 'Kinner Kailash', kind: 'peak', altitude: 6050, scene: 'peak', blurb: 'Sacred to Shiva; its 79-ft Shivling rock pinnacle changes colour through the day. Seen best from Kalpa at dawn.' },
      { id: 'p2', name: 'Jorkanden', kind: 'peak', altitude: 6473, scene: 'peak', blurb: 'Highest summit of the Kinner Kailash range, towering over Kalpa and Reckong Peo.' },
      { id: 'p3', name: 'Reo Purgyil', kind: 'peak', altitude: 6816, scene: 'peak', blurb: 'Highest mountain in Himachal Pradesh, rising above Nako on the Tibet border.' },
      { id: 'p4', name: 'Raldang', kind: 'peak', altitude: 5499, scene: 'peak', blurb: 'The pyramid you see from every Kalpa rooftop at sunrise.' },
      { id: 'p5', name: 'Chitkul', kind: 'village', altitude: 3450, scene: 'village', blurb: 'Slate-roofed wooden houses, Mathi Devi temple and the Baspa running ice-blue.' },
      { id: 'p6', name: 'Kalpa', kind: 'village', altitude: 2960, scene: 'orchard', blurb: 'Apple orchards and chilgoza pines facing the Kinner Kailash massif.' },
      { id: 'p7', name: 'Kamru Fort & Kamakhya Devi', kind: 'temple', altitude: 2900, scene: 'temple', blurb: 'Five-storey tower fort of the Bushahr kings above Sangla; the goddess sits on the top floor under a slate roof.' },
      { id: 'p13', name: 'Mathi Devi Temple, Chitkul', kind: 'temple', altitude: 3450, scene: 'temple', blurb: 'The valley goddess\'s wooden temple, about 500 years old, with a carved deodar facade and a stone-slab roof.' },
      { id: 'p14', name: 'Chandika Devi Temple, Kothi', kind: 'temple', altitude: 2700, scene: 'temple', blurb: 'Tiered timber temple below Kinner Kailash with gilded deity, kath-kuni walls and a flagged courtyard.' },
      { id: 'p15', name: 'Narayan-Nagini Temple, Kalpa', kind: 'temple', altitude: 2960, scene: 'temple', blurb: 'Slate-roofed temple in old Kalpa with carved balconies facing the Kinner Kailash range.' },
      { id: 'p16', name: 'Badri Narayan Temple, Batseri', kind: 'temple', altitude: 2770, scene: 'temple', blurb: 'Rebuilt in deodar after a fire; dense carved panels around a quiet courtyard.' },
      { id: 'p17', name: 'Sapni Fort Temple', kind: 'temple', altitude: 2400, scene: 'temple', blurb: 'A seven-storey timber-and-stone tower, among the tallest traditional towers in Kinnaur.' },
      { id: 'p8', name: 'Nako Lake', kind: 'lake', altitude: 3662, scene: 'lake', blurb: 'Willow-ringed lake that freezes solid by January. Ice skating and winter walks.' },
      { id: 'p9', name: 'Rakchham Falls', kind: 'waterfall', altitude: 3100, scene: 'waterfall', blurb: 'Snowmelt cascades tumbling into the Baspa between granite boulders.' },
      { id: 'p10', name: 'Nako Waterfall', kind: 'waterfall', altitude: 3700, scene: 'waterfall', blurb: 'A short walk from the lake past the Lotsawa Lhakhang monastery.' },
      { id: 'p11', name: 'Charang La', kind: 'pass', altitude: 5266, scene: 'trek', blurb: 'High crossing on the Kinner Kailash parikrama between Lalanti and Chitkul.' },
      { id: 'p12', name: 'Lamkhaga Pass', kind: 'pass', altitude: 5282, scene: 'trek', blurb: 'Remote glacier pass linking Harsil in Garhwal with Chitkul.' },
    ],
    stays: [
      { id: 's1', ownerId: 'b-negi', name: 'Apple Orchard Homestay', type: 'homestay', village: 'Kalpa', pricePerNight: 2500, scene: 'orchard', rating: 4.8, phone: '+91 94180 55201', amenities: ['Kinner Kailash view', 'Home-cooked siddu', 'Hot water', 'Bonfire'], description: 'A deodar-and-stone family house in the orchards. Wake up to Jorkanden glowing pink, eat breakfast with the family.', rooms: [
        { id: 'r1', name: 'Kinner Kailash View', occupied: true, guest: 'Walk-in' }, { id: 'r2', name: 'Orchard Room', occupied: false }, { id: 'r3', name: 'Attic Loft', occupied: false } ] },
      { id: 's2', ownerId: 'b-negi', name: 'Last Village Homestay', type: 'homestay', village: 'Chitkul', pricePerNight: 2200, scene: 'village', rating: 4.7, phone: '+91 94180 55202', amenities: ['Baspa riverside', 'Rajmah-chawal', 'Wood stove'], description: 'Traditional Kinnauri kath-kuni house, ten minutes from the ITBP checkpost at the end of the road.', rooms: [
        { id: 'r1', name: 'Wooden Room', occupied: false }, { id: 'r2', name: 'Stove Room', occupied: true, guest: 'Ankita S.' } ] },
      { id: 's3', ownerId: 'b-baspa', name: 'Baspa River Cottages', type: 'hotel', village: 'Sangla', pricePerNight: 3500, scene: 'river', rating: 4.6, phone: '+91 94590 81234', amenities: ['River-facing', 'Restaurant', 'Parking', 'Wi-Fi'], description: 'Pine-wood cottages on the Baspa bank below Kamru fort. Trek pick-ups arranged.', rooms: [
        { id: 'r1', name: 'Riverside Cottage 1', occupied: true, guest: 'Online' }, { id: 'r2', name: 'Riverside Cottage 2', occupied: false }, { id: 'r3', name: 'Deodar Suite', occupied: false }, { id: 'r4', name: 'Family Cottage', occupied: true, guest: 'Online' } ] },
      { id: 's4', ownerId: 'b-nako', name: 'Nako Lake Mud House', type: 'homestay', village: 'Nako', pricePerNight: 1800, scene: 'lake', rating: 4.9, phone: '+91 98160 44119', amenities: ['Lake view', 'Butter tea', 'Rooftop stargazing'], description: 'Sun-baked mud-brick house beside the sacred lake, warm even in winter. Reo Purgyil from the roof.', rooms: [
        { id: 'r1', name: 'Lake Room', occupied: false }, { id: 'r2', name: 'Courtyard Room', occupied: false } ] },
      { id: 's5', ownerId: 'b-baspa', name: 'Rakchham Pine Camp', type: 'hotel', village: 'Rakchham', pricePerNight: 2800, scene: 'stay', rating: 4.4, phone: '+91 94590 81235', amenities: ['Swiss tents', 'Bouldering', 'Meals included'], description: 'Insulated tents in a pine meadow, walking distance to Rakchham falls.', rooms: [
        { id: 'r1', name: 'Tent A', occupied: false }, { id: 'r2', name: 'Tent B', occupied: false }, { id: 'r3', name: 'Tent C', occupied: true, guest: 'Walk-in' } ] },
    ],
    taxis,
    rides: [
      { id: 'rd1', hostId: 'b-tashi', taxiId: 't1', from: 'Reckong Peo', to: 'Chitkul', date: at(2, 7), seatsTotal: 6, riders: ['u-rohan'], pricePerSeat: 650, note: 'Morning run, stops at Sangla & Rakchham.' },
      { id: 'rd2', hostId: 'b-sonam', taxiId: 't2', from: 'Pooh', to: 'Nako', date: at(3, 9), seatsTotal: 5, riders: [], pricePerSeat: 400, note: 'Via Khab confluence.' },
      { id: 'rd3', hostId: 'u-pema', from: 'Kalpa', to: 'Tapri', date: at(1, 15), seatsTotal: 3, riders: ['u-meera'], pricePerSeat: 300, note: 'Own car, splitting fuel.' },
    ],
    guides: [
      { id: 'gd1', ownerId: 'b-dorje', name: 'Dorje Negi', village: 'Sangla', specialties: ['Kinner Kailash parikrama', 'High passes', 'Rock climbing'], languages: ['Hindi', 'English', 'Kinnauri'], years: 14, perDay: 3000, phone: '+91 94180 66001', bio: 'Grew up herding above Rakchham. 40+ parikramas, IMF basic & advanced.' },
      { id: 'gd2', ownerId: 'b-lobzang', name: 'Lobzang Thinley', village: 'Nako', specialties: ['Ice climbing', 'Reo Purgyil base', 'Winter wildlife'], languages: ['Hindi', 'Bhoti', 'English'], years: 9, perDay: 3500, phone: '+91 98160 66002', bio: 'Leads frozen-waterfall climbs and snow leopard walks in upper Kinnaur.' },
    ],
    activities: [
      { id: 'a1', ownerId: 'b-dorje', guideId: 'gd1', title: 'Kinner Kailash Parikrama', type: 'trek', location: 'Thangi → Charang La → Chitkul', difficulty: 'Hard', days: 7, maxAlt: 5266, price: 18500, nextDate: at(20), slots: 10, booked: 6, scene: 'trek', description: 'The circuit around the sacred massif via Lalanti and Charang La. Porters, tents and meals included.' },
      { id: 'a2', ownerId: 'b-dorje', guideId: 'gd1', title: 'Sangla Kanda Meadow Hike', type: 'trek', location: 'Sangla', difficulty: 'Easy', days: 1, maxAlt: 3500, price: 1500, nextDate: at(5), slots: 12, booked: 4, scene: 'peak', description: 'Half-day climb through deodar to the Sangla Kanda meadows and lake, views over the Baspa.' },
      { id: 'a3', ownerId: 'b-dorje', guideId: 'gd1', title: 'Rakchham Bouldering Day', type: 'climb', location: 'Rakchham', difficulty: 'Moderate', days: 1, price: 2200, nextDate: at(8), slots: 8, booked: 2, scene: 'climb', description: 'Granite boulders on the Baspa floodplain. Crash pads, shoes and coaching provided.' },
      { id: 'a4', ownerId: 'b-lobzang', guideId: 'gd2', title: 'Frozen Waterfall Ice Climb', type: 'climb', location: 'Nako', difficulty: 'Expert', days: 2, maxAlt: 3900, price: 9500, nextDate: at(35), slots: 6, booked: 1, scene: 'waterfall', description: 'January–February ice on the falls above Nako. Prior crampon experience required.' },
      { id: 'a5', ownerId: 'b-lobzang', guideId: 'gd2', title: 'Snow Leopard Winter Walk', type: 'snow', location: 'Nako → Hangrang valley', difficulty: 'Moderate', days: 3, price: 12000, nextDate: at(16), slots: 8, booked: 3, scene: 'lake', description: 'Spotting scopes, blue sheep and ibex on the slopes below Reo Purgyil.' },
      { id: 'a6', ownerId: 'b-dorje', title: 'Sutlej Valley Cycle Descent', type: 'cycling', location: 'Kalpa → Karcham', difficulty: 'Moderate', days: 1, price: 2800, nextDate: at(9), slots: 10, booked: 5, scene: 'river', description: 'Downhill on switchbacks from Kalpa past Roghi to the Karcham confluence. Bikes & support jeep.' },
    ],
    events: [
      { id: 'e1', ownerId: 'b-negi', title: 'Bonfire & Kinnauri Nati Night', kind: 'event', village: 'Kalpa', date: at(6, 19), price: 0, capacity: 60, attendees: ['u-ankita', 'u-pema'], scene: 'festival', description: 'Folk dance around the fire in thepang caps, with apple cider and local musicians.' },
      { id: 'e2', ownerId: 'b-nako', title: 'Nako Lake Ice Skating Opening', kind: 'adventure', village: 'Nako', date: at(28, 11), price: 300, capacity: 40, attendees: ['u-rohan'], scene: 'lake', description: 'The lake freezes; skates on hire, butter tea stalls on the shore.' },
      { id: 'e3', ownerId: 'b-negi', title: 'Saazo — Kinnauri New Year', kind: 'festival', village: 'Reckong Peo', date: at(45, 10), price: 0, attendees: ['u-pema'], scene: 'festival', description: 'Deities are carried out of temples, homes are cleaned and special pollas are cooked in Magh.' },
      { id: 'e4', ownerId: 'b-nako', title: 'Losar in Upper Kinnaur', kind: 'festival', village: 'Nako', date: at(75, 10), price: 0, attendees: [], scene: 'festival', description: 'Tibetan new year: masked dances at the gompa, prayer flags renewed across the village.' },
      { id: 'e5', ownerId: 'b-dorje', title: 'Chitkul Snow Trail Run (10 km)', kind: 'adventure', village: 'Chitkul', date: at(14, 8), price: 800, capacity: 80, attendees: ['u-meera'], scene: 'trek', description: 'Out-and-back run toward Nagasti on packed snow. Hot soup at the finish.' },
      { id: 'e6', ownerId: 'b-looms', title: 'Weavers Open Day', kind: 'event', village: 'Kalpa', date: at(10, 11), price: 0, attendees: [], scene: 'goods', description: 'See pit looms in action and learn the meaning of each Kinnauri shawl motif.' },
    ],
    goods: [
      { id: 'g1', ownerId: 'b-looms', name: 'Kinnauri Shawl — Saffron Border', category: 'Clothing', price: 6800, stock: 6, pattern: 0, scene: 'goods', description: 'Handloom pashmina-blend with the classic eight-petal geometric border.' },
      { id: 'g2', ownerId: 'b-looms', name: 'Thepang Cap (green velvet)', category: 'Clothing', price: 950, stock: 25, pattern: 1, scene: 'goods', description: 'The iconic Kinnauri topi with a green velvet band. Grey wool body.' },
      { id: 'g3', ownerId: 'b-looms', name: 'Dohru Woollen Wrap', category: 'Clothing', price: 4200, stock: 4, pattern: 2, scene: 'goods', description: 'Traditional women\'s wrap in deep maroon with woven border.' },
      { id: 'g4', ownerId: 'b-orchard', name: 'Chilgoza Pine Nuts (500 g)', category: 'Food', price: 1200, stock: 40, pattern: 3, scene: 'orchard', description: 'Hand-cracked from Kinnaur\'s neoza pine forests. This season\'s harvest.' },
      { id: 'g5', ownerId: 'b-orchard', name: 'Sun-dried Apricots (1 kg)', category: 'Food', price: 650, stock: 30, pattern: 4, scene: 'orchard', description: 'Moorang & Ribba apricots, sun-dried on rooftops.' },
      { id: 'g6', ownerId: 'b-orchard', name: 'Kinnauri Apple Box (10 kg)', category: 'Food', price: 1500, stock: 15, pattern: 5, scene: 'orchard', description: 'Late-season Royal Delicious from Kalpa orchards.' },
      { id: 'g7', ownerId: 'b-looms', name: 'Woollen Socks, Kinnauri knit', category: 'Clothing', price: 450, stock: 50, pattern: 6, scene: 'goods', description: 'Thick hand-knit socks in geometric bands.' },
      { id: 'g8', ownerId: 'b-looms', name: 'Silver Chandrahaar Pendant', category: 'Jewellery', price: 3200, stock: 3, pattern: 7, scene: 'goods', description: 'Hand-hammered silver in the traditional Kinnauri style.' },
    ],
    posts: [
      { id: 'po1', authorId: 'b-looms', kind: 'ad', title: 'Winter Shawl Sale — 15% off', text: 'Every shawl woven this autumn in Kalpa. Free shipping across India till Losar.', cta: 'Shop goods', scene: 'goods', village: 'Kalpa', likes: ['u-ankita', 'u-meera'], comments: [{ id: 'c1', userId: 'u-meera', text: 'The saffron one is stunning!', at: at(-1, 12) }], at: at(-1, 10) },
      { id: 'po2', authorId: 'u-ankita', kind: 'post', text: 'Sunrise on Kinner Kailash from the orchard homestay. The Shivling turned gold for exactly four minutes.', scene: 'peak', village: 'Kalpa', likes: ['u-rohan', 'u-pema', 'b-negi'], comments: [{ id: 'c2', userId: 'u-rohan', text: 'Adding Kalpa to the list', at: at(-2, 9) }], at: at(-2, 7) },
      { id: 'po3', authorId: 'b-dorje', kind: 'ad', title: 'Parikrama batch — 4 seats left', text: 'Kinner Kailash circuit via Charang La. Fit trekkers only, acclimatisation day in Thangi.', cta: 'See adventures', scene: 'trek', village: 'Sangla', likes: ['u-meera'], comments: [], at: at(-1, 15) },
      { id: 'po4', authorId: 'u-rohan', kind: 'post', text: 'Chitkul at -6°C. Rajmah-chawal by a wood stove has never tasted better. Road clear till Rakchham.', scene: 'village', village: 'Chitkul', likes: ['u-ankita'], comments: [{ id: 'c3', userId: 'b-jagdish', text: 'Snow chains needed after Rakchham this week.', at: at(-3, 18) }], at: at(-3, 16) },
      { id: 'po5', authorId: 'b-nako', kind: 'ad', title: 'Lake is freezing!', text: 'Book the Lake Room for the skating opening weekend. Butter tea on the house.', cta: 'Book stays', scene: 'lake', village: 'Nako', likes: [], comments: [], at: at(-4, 11) },
      { id: 'po6', authorId: 'u-pema', kind: 'post', text: 'Rakchham falls still running under the ice shelf. Go before it freezes over completely.', scene: 'waterfall', village: 'Rakchham', likes: ['u-meera', 'u-ankita'], comments: [], at: at(-5, 13) },
    ],
    orders,
    messages: [
      { id: 'm1', fromId: 'u-rohan', toId: 'u-ankita', kind: 'text', text: 'Are you going to the Nati night in Kalpa?', at: at(-1, 20), read: false },
      { id: 'm2', fromId: 'u-pema', toId: 'u-ankita', kind: 'share', text: 'Look at this!', attachment: { type: 'event', id: 'e3', title: 'Saazo — Kinnauri New Year' }, at: at(-2, 18) },
      { id: 'm3', fromId: 'u-rohan', toId: 'b-tashi', kind: 'text', text: 'Hi Tashi ji, is the Chitkul run on for Wednesday?', at: at(-1, 9) },
      { id: 'm4', fromId: 'b-tashi', toId: 'u-rohan', kind: 'text', text: 'Yes, 7 am from Peo bus stand. Carry warm clothes.', at: at(-1, 10) },
    ],
  };
  for (const e of db.events) for (const userId of e.attendees) {
    db.orders.push({ id: `o-${e.id}-${userId}`, userId, type: 'event', refId: e.id, sellerId: e.ownerId, title: e.title, detail: `${e.village} · ${e.kind}`, serviceDate: e.date, qty: 1, amount: e.price, status: 'placed', priority: 'normal', at: at(-3) });
  }
  return db;
}
