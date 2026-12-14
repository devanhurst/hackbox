import { flushPromises, mount } from "@vue/test-utils";
import { createSSRApp, defineComponent, h, isReactive, reactive, shallowRef } from "vue";
import { renderToString } from "vue/server-renderer";
import { beforeEach, describe, expect, it } from "vitest";
import { createRoom, type Room } from "@hackbox/host";
import { FakeRelay } from "@hackbox/host/testing";
import {
  provideRoom,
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

async function settle() {
  await relay.flush();
  await flushPromises();
}

const Roster = defineComponent({
  setup() {
    const status = useStatus();
    const players = usePlayers();
    return () => {
      const names = [...players.value.values()].filter((p) => p.online).map((p) => p.name);
      return h("p", { "data-testid": "roster" }, `${status.value}: ${names.join(",")}`);
    };
  },
});

const Lobby = defineComponent({
  setup() {
    const { room, pending } = useCreateRoom({ ...relay.options(), lingerMs: 10 });
    provideRoom(room);
    return () =>
      h("div", [h("p", pending.value ? "creating" : `code ${room.value?.code}`), h(Roster)]);
  },
});

describe("useCreateRoom", () => {
  it("creates the room on mount and tracks the roster", async () => {
    const wrapper = mount(Lobby);
    await settle();
    expect(wrapper.text()).toContain("code ABCD");
    expect(wrapper.find("[data-testid=roster]").text()).toBe("live:");

    const ada = relay.join("ABCD", { name: "Ada" });
    await settle();
    expect(wrapper.find("[data-testid=roster]").text()).toBe("live: ADA");

    ada.disconnect();
    await settle();
    expect(wrapper.find("[data-testid=roster]").text()).toBe("live:");
    wrapper.unmount();
  });

  it("reuses one room across remounts and disconnects after unmount", async () => {
    const first = mount(Lobby);
    await settle();
    first.unmount();
    const second = mount(Lobby);
    await settle();
    await new Promise((r) => setTimeout(r, 30));
    expect(relay.roomsCreated).toBe(1);
    expect(relay.hostConnections("ABCD")).toBe(1);

    second.unmount();
    await new Promise((r) => setTimeout(r, 30));
    expect(relay.hostConnections("ABCD")).toBe(0);
  });

  it("server-renders an idle room without touching the network", async () => {
    const html = await renderToString(createSSRApp(Lobby));
    expect(html).toContain("creating");
    expect(html).toContain("idle:");
    expect(relay.roomsCreated).toBe(0);
  });
});

describe("composables with an explicit room", () => {
  it("rooms stay unproxied inside reactive state", async () => {
    const room: Room = await createRoom({ ...relay.options() });
    const state = reactive({ room });
    expect(isReactive(state.room)).toBe(false);
    expect(state.room).toBe(room);
    room.dispose();
  });

  it("follow a ref as it switches rooms", async () => {
    const a: Room = await createRoom({ ...relay.options() });
    const b: Room = await createRoom({ ...relay.options() });
    await relay.flush();
    relay.join("ABCD", { name: "Ada" });
    relay.join("EFGH", { name: "Grace" });
    await settle();

    const current = shallowRef<Room | null>(null);
    const joined: string[] = [];
    const wrapper = mount(
      defineComponent({
        setup() {
          const players = usePlayers(current);
          useHackboxEvent("join", (p) => joined.push(p.name), current);
          return () => h("p", [...players.value.values()].map((p) => p.name).join(","));
        },
      }),
    );
    expect(wrapper.text()).toBe("");

    current.value = a;
    await settle();
    expect(wrapper.text()).toBe("ADA");

    current.value = b;
    await settle();
    expect(wrapper.text()).toBe("GRACE");

    relay.join("ABCD", { name: "Linus" });
    relay.join("EFGH", { name: "Hedy" });
    await settle();
    expect(joined).toEqual(["HEDY"]);

    wrapper.unmount();
    a.dispose();
    b.dispose();
  });
});
