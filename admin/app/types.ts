export interface AdminMember {
  userId: string;
  userName: string;
  twitch: string | null;
  online: boolean;
  joinedAt?: number | null;
}

export interface LivePresence {
  live: boolean;
  hasHost: boolean;
  expiresAt: number | null;
  onlineCount: number;
  members: AdminMember[];
}

export interface AdminRoom {
  id: string;
  code: string;
  hostId: string;
  twitchRequired: boolean;
  persistent: boolean;
  closed: boolean;
  createdAt: number;
  endedAt: number | null;
  endReason: string | null;
  // Durable activity rollup on the room row; null = unknown (older rooms).
  playerInputs: number | null;
  firstActivityAt: number | null;
  lastActivityAt: number | null;
  peakOnline: number | null;
  live: boolean;
  hasHost: boolean;
  expiresAt: number | null;
  memberCount: number;
  onlineCount: number;
  // Listing only: player→host frames (log or rollup, whichever is higher).
  playerMessages?: number;
  members?: AdminMember[];
}

export interface RoomsResponse {
  rooms: AdminRoom[];
  next?: { before: number; beforeId: string } | null;
  error?: string;
}

export interface RoomResponse {
  room?: AdminRoom;
  error?: string;
}

// Oversized payloads arrive as a `{ truncated, bytes, preview }` marker instead
// of the raw value.
export interface AdminMessage {
  seq: number;
  direction: "member_to_host" | "host_to_member";
  type: "msg" | "change" | "state.member";
  from: string | null;
  to: string | null;
  fromName?: string | null;
  toName?: string | null;
  event: string | null;
  payload: unknown;
  timestamp: number;
}

export interface MessagesResponse {
  messages: AdminMessage[];
  // The last seq scanned (live tail) or the highest seq in D1 (history page).
  cursor: number;
  source: "live" | "history";
  hasMore?: boolean;
  error?: string;
}

export interface PlayerActivity {
  userId: string;
  msgs: number;
  changes: number;
  screens: number;
  firstActiveAt: number | null;
  lastActiveAt: number | null;
}

export interface RoomSummary {
  totals: {
    frames: number;
    playerMessages: number;
    playerChanges: number;
    screens: number;
    firstAt: number | null;
    lastAt: number | null;
  };
  players: PlayerActivity[];
  events: { event: string; type: string; count: number }[];
  chart: { start: number; size: number; fromPlayers: number[]; fromHost: number[] } | null;
  error?: string;
}

export type RangeKey = "24h" | "7d" | "30d" | "90d" | "365d" | "all";
export type Granularity = "hour" | "day" | "week";

export interface StatsResponse {
  window: {
    range: RangeKey;
    granularity: Granularity;
    size: number;
    offset: number;
    start: number;
    end: number;
  };
  now: number;
  messagesSince: number;
  totals: {
    roomsCreated: number;
    roomsWithPlayers: number;
    roomsMultiplayer: number;
    roomsWithPlayerActivity: number;
    roomsActivityUnknown: number;
    playerJoins: number;
    uniquePlayers: number;
    playerMessages: number;
    roomInputs: number;
    medianPlayersPerActiveRoom: number | null;
    medianActivitySpanMs: number | null;
    medianPeakOnline: number | null;
    openRooms: number;
  };
  buckets: number[];
  series: {
    roomsEmpty: number[];
    roomsSolo: number[];
    roomsMulti: number[];
    activeRooms: number[];
    playerJoins: number[];
    uniquePlayers: number[];
    playerMessages: number[];
  };
  playersPerRoom: { label: string; rooms: number }[];
  endReasons: { reason: string; rooms: number }[];
  topRooms: {
    id: string;
    code: string;
    createdAt: number;
    endedAt: number | null;
    players: number;
    playerMessages: number;
    activitySpanMs: number | null;
    peakOnline: number | null;
  }[];
  error?: string;
}

// GET /api/metrics — Analytics Engine usage counters (server/utils/metrics.ts).
export interface MetricsResponse {
  available: boolean;
  reason?: string;
  window?: { size: number; offset: number; start: number; end: number };
  buckets?: number[];
  series?: {
    roomsCreated: number[];
    roomsCreatedTwitch: number[];
    playersJoined: number[];
    playersJoinedTwitch: number[];
    playerInputs: number[];
  };
  totals?: {
    roomsCreated: number;
    playersJoined: number;
    playerInputs: number;
    roomsEnded: number;
  };
}
