import type { Align, Component, MemberState, Player, Theme } from "./types.js";

/**
 * What a host describes for one player's screen. `room.show()` turns it into a
 * complete member state by filling in the room's defaults, so a screen can
 * never accidentally wipe the theme or presets (every `member.update` is a full
 * replacement on the relay).
 */
export interface Screen {
  /** Header bar text. Falls back to the room default, then the player's name. */
  header?: string;
  components?: Component[];
  align?: Align;
  /** Merged over the room's default theme, section by section. */
  theme?: Theme;
  /** Merged over the room's default presets, by name. */
  presets?: Record<string, Component>;
}

/** Room-wide defaults applied to every screen the room shows. */
export interface ScreenDefaults {
  header?: string | ((player: Player) => string);
  align?: Align;
  theme?: Theme;
  presets?: Record<string, Component>;
}

/** Build the complete member state one player should see. */
export function composeScreen(
  defaults: ScreenDefaults,
  screen: Screen,
  player: Player,
): MemberState {
  const defaultHeader =
    typeof defaults.header === "function" ? defaults.header(player) : defaults.header;

  const state: MemberState = {
    theme: {
      header: { ...defaults.theme?.header, ...screen.theme?.header },
      main: { ...defaults.theme?.main, ...screen.theme?.main },
    },
    ui: {
      header: { text: screen.header ?? defaultHeader ?? player.name },
      main: {
        align: screen.align ?? defaults.align ?? "start",
        components: screen.components ?? [],
      },
    },
  };

  const presets = { ...defaults.presets, ...screen.presets };
  if (Object.keys(presets).length > 0) state.presets = presets;

  return state;
}
