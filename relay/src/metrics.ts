// Long-term usage counters, kept apart from the 30-day D1 history in Workers
// Analytics Engine (the METRICS binding; Cloudflare keeps the data for three
// months). Each call writes one data point, and the admin overview sums them
// per day.
//
// What goes in a data point must not identify anyone: no room code, room or
// user id, display name, Twitch data or IP. Only the event name, a few coarse
// dimensions and numbers. The client's Terms (section 5) promise exactly that.
//
// Every data point has the same layout, so queries can rely on it:
//   index1  = event
//   blob1   = event
//   blob2   = dimension (see each event below; "" when none)
//   double1 = count (how many things this point stands for, usually 1)
//   double2 = a measure, where the event has one (see below; else 0)
//
// Analytics Engine samples heavy traffic, so totals are
// SUM(_sample_interval * double1), never COUNT().

export type MetricEvent =
  // A room was created. blob2: "twitch" when the room requires Twitch login.
  | "room_created"
  // A player joined a room for the first time (reconnects don't count).
  // blob2: "twitch" when they signed in with Twitch.
  | "player_joined"
  // Players sent inputs (msg / change frames); double1 is how many, counted
  // per message-log flush rather than per frame.
  | "player_inputs"
  // A room ended. blob2: the end reason (expired, ...). double2: the most
  // players it had online at once.
  | "room_ended";

export interface Metric {
  event: MetricEvent;
  dimension?: string;
  count?: number;
  measure?: number;
}

// Best-effort, like the D1 writes: a missing binding (tests, Previews, which
// leave it out so they don't count toward production) or a failed write never
// affects the room. writeDataPoint doesn't block or throw on the network.
export function recordMetric(dataset: AnalyticsEngineDataset | undefined, m: Metric): void {
  if (!dataset) return;
  try {
    dataset.writeDataPoint({
      indexes: [m.event],
      blobs: [m.event, m.dimension ?? ""],
      doubles: [m.count ?? 1, m.measure ?? 0],
    });
  } catch (e) {
    console.error(`[relay] metric ${m.event} failed`, e);
  }
}
