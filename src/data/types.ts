export type Role = 'admin' | 'business' | 'user';
export type View = Role;

export type Scene =
  | 'peak' | 'village' | 'waterfall' | 'trek' | 'climb' | 'festival'
  | 'goods' | 'taxi' | 'stay' | 'lake' | 'orchard' | 'river' | 'temple';

export interface User {
  id: string;
  username: string;
  /** PBKDF2 hash from data/password.ts; the raw password is never stored. */
  passwordHash: string;
  role: Role;
  name: string;
  email: string;
  phone: string;
  avatar?: string;
  village?: string;
  bio?: string;
  friends: string[];
  createdAt: number;
}

export interface Comment { id: string; userId: string; text: string; at: number }

export interface Post {
  id: string;
  authorId: string;
  kind: 'post' | 'ad';
  title?: string;
  text: string;
  scene: Scene;
  image?: string;
  village?: string;
  cta?: string;
  likes: string[];
  comments: Comment[];
  at: number;
  takenDown?: boolean;
}

export interface Room { id: string; name: string; occupied: boolean; guest?: string }

export interface Stay {
  id: string;
  ownerId: string;
  name: string;
  type: 'hotel' | 'homestay';
  village: string;
  pricePerNight: number;
  rooms: Room[];
  amenities: string[];
  description: string;
  scene: Scene;
  rating: number;
  phone: string;
  takenDown?: boolean;
  /** Uploaded photo URLs (first is the cover); generated art is shown when empty. */
  photos?: string[];
}

export interface Taxi {
  id: string;
  ownerId: string;
  driverName: string;
  vehicle: string;
  plate: string;
  seats: number;
  perKm: number;
  phone: string;
  village: string;
  available: boolean;
  languages: string[];
  rating: number;
  takenDown?: boolean;
  /** Uploaded photo URLs (first is the cover); generated art is shown when empty. */
  photos?: string[];
}

export interface Ride {
  id: string;
  hostId: string;
  taxiId?: string;
  from: string;
  to: string;
  date: number;
  seatsTotal: number;
  riders: string[];
  pricePerSeat: number;
  note?: string;
}

export interface Guide {
  id: string;
  ownerId: string;
  name: string;
  village: string;
  specialties: string[];
  languages: string[];
  years: number;
  perDay: number;
  phone: string;
  bio: string;
  takenDown?: boolean;
  /** Uploaded photo URLs (first is the cover); generated art is shown when empty. */
  photos?: string[];
}

export type ActivityType = 'trek' | 'climb' | 'rafting' | 'cycling' | 'camping' | 'snow' | 'culture';

export interface Activity {
  id: string;
  ownerId: string;
  guideId?: string;
  title: string;
  type: ActivityType;
  location: string;
  difficulty: 'Easy' | 'Moderate' | 'Hard' | 'Expert';
  days: number;
  maxAlt?: number;
  price: number;
  nextDate: number;
  slots: number;
  booked: number;
  description: string;
  scene: Scene;
  takenDown?: boolean;
  /** Uploaded photo URLs (first is the cover); generated art is shown when empty. */
  photos?: string[];
}

export interface EventItem {
  id: string;
  ownerId: string;
  title: string;
  kind: 'festival' | 'event' | 'adventure';
  village: string;
  date: number;
  description: string;
  scene: Scene;
  attendees: string[];
  capacity?: number;
  price: number;
  takenDown?: boolean;
  /** Uploaded photo URLs (first is the cover); generated art is shown when empty. */
  photos?: string[];
}

export interface Good {
  id: string;
  ownerId: string;
  name: string;
  category: 'Clothing' | 'Food' | 'Craft' | 'Jewellery';
  price: number;
  stock: number;
  description: string;
  scene: Scene;
  pattern: number;
  takenDown?: boolean;
  /** Uploaded photo URLs (first is the cover); generated art is shown when empty. */
  photos?: string[];
}

export type OrderType = 'stay' | 'activity' | 'goods' | 'ride' | 'taxi' | 'event';
export type Priority = 'low' | 'normal' | 'high' | 'urgent';

export interface Order {
  id: string;
  userId: string;
  type: OrderType;
  refId: string;
  sellerId: string;
  title: string;
  detail: string;
  serviceDate: number;
  endDate?: number;
  qty: number;
  amount: number;
  status: 'placed' | 'confirmed' | 'completed' | 'cancelled';
  priority: Priority;
  at: number;
  /** Set only by the server after a successful checkout, or when the business approves a UPI transfer. */
  payment?: { status: 'paid'; id: string; provider: 'test' | 'stripe' | 'upi'; last4?: string; ref?: string; at: number };
  /** Direct UPI payment to the business. Set only by the server through the /api/orders/:id/upi/* steps. */
  upi?: UpiRequest;
}

/**
 * requested: the buyer asked to pay; the business must send its UPI QR.
 * qr: the QR is uploaded and visible to the buyer.
 * transferred: the buyer says the money was sent; the business approves (order paid + confirmed) or reports it not received (back to qr).
 */
export interface UpiRequest {
  stage: 'requested' | 'qr' | 'transferred';
  requestedAt: number;
  qr?: string;
  upiId?: string;
  qrAt?: number;
  utr?: string;
  transferredAt?: number;
  note?: string;
}

export interface Attachment { type: 'post' | 'event' | 'stay' | 'activity' | 'good'; id: string; title: string }

export interface Message {
  id: string;
  fromId: string;
  toId: string;
  text: string;
  kind: 'text' | 'call' | 'share';
  attachment?: Attachment;
  at: number;
  read?: boolean;
}

export interface Place {
  id: string;
  name: string;
  kind: 'peak' | 'village' | 'waterfall' | 'lake' | 'pass' | 'temple';
  altitude: number;
  blurb: string;
  scene: Scene;
  /** Uploaded photo URLs (first is the cover); generated art is shown when empty. */
  photos?: string[];
}

export interface DB {
  version: number;
  users: User[];
  posts: Post[];
  stays: Stay[];
  taxis: Taxi[];
  rides: Ride[];
  guides: Guide[];
  activities: Activity[];
  events: EventItem[];
  goods: Good[];
  orders: Order[];
  messages: Message[];
  places: Place[];
}

export interface Session { userId: string; view: View }
