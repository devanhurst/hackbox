import { act, cleanup, render, screen } from "@testing-library/react";
import { createElement as h, StrictMode, useState } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRoom, type Player, type Room } from "@hackbox/host";
import { FakeRelay } from "@hackbox/host/testing";
import {
  HackboxProvider,
  useCreateRoom,
  useHackboxEvent,
  usePlayers,
  useStatus,
} from "../src/index.js";

let relay: FakeRelay;

beforeEach(() => {
  relay = new FakeRelay({ codes: ["ABCD", "EFGH"] });
  delete (globalThis as Record<symbol, unknown>)[Symbol.for("hackbox.sdk.rooms")];
});
afterEach(async () => {
  cleanup();
  await relay.flush();
});

async function settle() {
  await act(async () => {
    await relay.flush();
  });
}

function Lobby() {
  const { room, pending } = useCreateRoom({ ...relay.options(), lingerMs: 10 });
  return h(
    HackboxProvider,
    { room },
    pending ? h("p", null, "creating") : h("p", null, `code ${room?.code}`),
    h(Roster),
  );
}

function Roster() {
  const status = useStatus();
  const players = usePlayers();
  const names = [...players.values()].filter((p) => p.online).map((p) => p.name);
  return h("p", { "data-testid": "roster" }, `${status}: ${names.join(",")}`);
}

describe("useCreateRoom", () => {
  it("creates one room and one socket under StrictMode", async () => {
    render(h(StrictMode, null, h(Lobby)));
    await settle();
    await act(() => new Promise((r) => setTimeout(r, 30)));
    await settle();

    expect(screen.getByText("code ABCD")).toBeTruthy();
    expect(relay.roomsCreated).toBe(1);
    expect(relay.socketsOpened).toBe(1);
    expect(relay.hostConnections("ABCD")).toBe(1);
    expect(screen.getByTestId("roster").textContent).toBe("live: ");
  });

  it("re-renders as players join and leave", async () => {
    render(h(Lobby));
    await settle();

    const ada = relay.join("ABCD", { name: "Ada" });
    await settle();
    expect(screen.getByTestId("roster").textContent).toBe("live: ADA");

    ada.disconnect();
    await settle();
    expect(screen.getByTestId("roster").textContent).toBe("live: ");
  });

  it("disconnects after unmounting", async () => {
    const { unmount } = render(h(Lobby));
    await settle();
    unmount();
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(relay.hostConnections("ABCD")).toBe(0);
  });

  it("server-renders an idle room without touching the network", () => {
    const html = renderToString(h(Lobby));
    expect(html).toContain("creating");
    expect(html).toContain("idle: ");
    expect(relay.roomsCreated).toBe(0);
  });

  it("reports creation failures", async () => {
    function Broken() {
      const { error } = useCreateRoom({ ...relay.options(), hostId: "" });
      return h("p", null, error ? "failed" : "ok");
    }
    render(h(Broken));
    await settle();
    expect(screen.getByText("failed")).toBeTruthy();
  });
});

describe("useHackboxEvent", () => {
  it("uses the latest handler without resubscribing", async () => {
    const room: Room = await createRoom({ ...relay.options() });
    await relay.flush();
    const joined: string[] = [];

    function Watcher() {
      const [prefix, setPrefix] = useState("a");
      useHackboxEvent("join", (p: Player) => joined.push(`${prefix}:${p.name}`), room);
      return h("button", { onClick: () => setPrefix("b") }, "switch");
    }

    render(h(Watcher));
    relay.join("ABCD", { name: "Ada" });
    await settle();
    act(() => screen.getByText("switch").click());
    relay.join("ABCD", { name: "Grace" });
    await settle();

    expect(joined).toEqual(["a:ADA", "b:GRACE"]);
    room.dispose();
  });
});
