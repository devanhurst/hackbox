import { errorFromRelay, type HackboxError } from "./errors.js";
import type { ConnectionStatus, WebSocketConstructor, WebSocketLike } from "./types.js";

// The relay's transport rules (docs/content/3.advanced/4.errors-and-lifecycle.md):
// - every frame is a JSON `{ type, payload }` envelope;
// - send a bare `ping` every ~25s, the relay answers `pong` at the edge;
// - a close code >= 4000 is terminal (preceded by an `error` frame): never reconnect;
// - anything below 4000 is transient: reconnect with a short backoff.
// Kept dependency-free so the SDK runs anywhere with a WebSocket.

const OPEN = 1;
const FATAL_CLOSE = 4000;
const KEEPALIVE_PING = "ping";
const KEEPALIVE_PONG = "pong";
const MAX_QUEUED_FRAMES = 500;

export interface TransportOptions {
  url: string;
  WebSocket?: WebSocketConstructor;
  pingIntervalMs?: number;
  minReconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  connectTimeoutMs?: number;
}

export interface TransportHandlers {
  onFrame(type: string, payload: unknown): void;
  onStatus(status: ConnectionStatus): void;
  onFatal(error: HackboxError): void;
}

export class Transport {
  private ws: WebSocketLike | null = null;
  private attempt = 0;
  private stopped = true;
  private queue: string[] = [];
  private lastErrorMessage: string | null = null;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private connectTimer: ReturnType<typeof setTimeout> | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly options: TransportOptions,
    private readonly handlers: TransportHandlers,
  ) {}

  /** Start connecting. A no-op while already open or connecting. */
  open(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.attempt = 0;
    this.connect();
  }

  /** Close on purpose. `open()` can start it again. */
  close(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.clearTimers();
    this.drop(1000, "closed by host");
    this.handlers.onStatus("closed");
  }

  /** Send an envelope, queueing it while the socket is (re)connecting. */
  send(type: string, payload?: unknown): void {
    const frame = JSON.stringify(payload === undefined ? { type } : { type, payload });
    if (this.ws?.readyState === OPEN) {
      this.ws.send(frame);
      return;
    }
    this.queue.push(frame);
    if (this.queue.length > MAX_QUEUED_FRAMES) this.queue.shift();
  }

  private connect(): void {
    this.handlers.onStatus(this.attempt === 0 ? "connecting" : "reconnecting");

    const WS =
      this.options.WebSocket ?? (globalThis as { WebSocket?: WebSocketConstructor }).WebSocket;
    if (!WS) {
      throw new Error(
        "[hackbox] No WebSocket implementation found. Pass `WebSocket` (e.g. from the `ws` package).",
      );
    }

    let ws: WebSocketLike;
    try {
      ws = new WS(this.options.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    this.lastErrorMessage = null;

    this.connectTimer = setTimeout(() => {
      if (this.ws !== ws || ws.readyState === OPEN) return;
      this.drop(1000, "connect timeout");
      this.scheduleReconnect();
    }, this.options.connectTimeoutMs ?? 4000);

    ws.onopen = () => {
      if (this.ws !== ws) return;
      clearTimeout(this.connectTimer);
      this.attempt = 0;
      this.handlers.onStatus("live");
      const queued = this.queue;
      this.queue = [];
      for (const frame of queued) ws.send(frame);
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        if (ws.readyState === OPEN) ws.send(KEEPALIVE_PING);
      }, this.options.pingIntervalMs ?? 25_000);
    };

    ws.onmessage = (event) => {
      if (this.ws !== ws || typeof event.data !== "string" || event.data === KEEPALIVE_PONG) return;
      let frame: { type?: unknown; payload?: unknown };
      try {
        frame = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!frame || typeof frame.type !== "string") return;
      if (frame.type === "error") {
        const message = (frame.payload as { message?: unknown } | undefined)?.message;
        if (typeof message === "string") this.lastErrorMessage = message;
      }
      this.handlers.onFrame(frame.type, frame.payload);
    };

    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.clearTimers();
      if (event.code >= FATAL_CLOSE) {
        this.stopped = true;
        this.queue = [];
        // Set the error first so a status listener that sees "ended" can read it.
        this.handlers.onFatal(errorFromRelay(this.lastErrorMessage ?? event.reason, event.code));
        this.handlers.onStatus("ended");
        return;
      }
      if (!this.stopped) this.scheduleReconnect();
    };

    // A close event always follows an error; reconnecting is handled there.
    ws.onerror = () => {};
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    this.handlers.onStatus("reconnecting");
    const min = this.options.minReconnectDelayMs ?? 250;
    const max = this.options.maxReconnectDelayMs ?? 1000;
    const delay = Math.min(max, min * 2 ** this.attempt);
    this.attempt++;
    this.reconnectTimer = setTimeout(() => {
      if (!this.stopped) this.connect();
    }, delay);
  }

  /** Detach and close the current socket without firing our handlers. */
  private drop(code: number, reason: string): void {
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
    try {
      ws.close(code, reason);
    } catch {
      // Closing a socket that never opened can throw in some implementations.
    }
  }

  private clearTimers(): void {
    clearInterval(this.pingTimer);
    clearTimeout(this.connectTimer);
    clearTimeout(this.reconnectTimer);
  }
}
