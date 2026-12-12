import type { Component, Style } from "./types.js";

// Typed builders for the player components documented in
// docs/content/2.components/. Each returns a plain `{ type, props }` object, so
// the output is ordinary JSON: safe to put in framework state, log, or send.

export interface TextProps {
  /** Markdown and inline HTML are rendered. */
  text: string;
  style?: Style;
}

export interface ChoiceOption {
  label: string;
  value: string;
  keys?: string[];
  style?: Style;
}

export interface ButtonProps extends ChoiceOption {
  /** The event name your host receives in the `msg`. */
  event: string;
  /** Stay enabled for repeated presses. Default `false`. */
  persistent?: boolean;
}

export interface BuzzerProps {
  /** Default `"BUZZ"`. */
  label?: string;
  /** Default `"buzz"`. */
  event?: string;
  style?: Style;
}

export interface TextInputProps {
  event: string;
  type?: "text" | "number";
  min?: number;
  max?: number;
  step?: number;
  /** Clear after each submit so the player can send several values. */
  persistent?: boolean;
  style?: Style;
}

export interface LayoutStyle extends Style {
  grid?: boolean | string;
  gridColumns?: number;
  gridRowHeight?: string;
  gridGap?: string;
}

export interface ChoicesProps {
  event: string;
  choices: ChoiceOption[];
  /** Select several, then submit. The value becomes an array. */
  multiSelect?: boolean;
  submit?: { label?: string; style?: Style };
  style?: LayoutStyle;
}

export interface SortProps {
  event: string;
  choices: Omit<ChoiceOption, "keys">[];
  submit?: { label?: string; style?: Style };
  style?: LayoutStyle;
}

export interface RangeProps {
  event: string;
  min?: number;
  max?: number;
  step?: number;
  style?: Style;
}

export const Text = (props: TextProps): Component<TextProps> => ({ type: "Text", props });
export const Button = (props: ButtonProps): Component<ButtonProps> => ({ type: "Button", props });
export const Buzzer = (props: BuzzerProps = {}): Component<BuzzerProps> => ({
  type: "Buzzer",
  props,
});
export const TextInput = (props: TextInputProps): Component<TextInputProps> => ({
  type: "TextInput",
  props,
});
export const Choices = (props: ChoicesProps): Component<ChoicesProps> => ({
  type: "Choices",
  props,
});
export const Sort = (props: SortProps): Component<SortProps> => ({ type: "Sort", props });
export const Range = (props: RangeProps): Component<RangeProps> => ({ type: "Range", props });

/**
 * Use a preset by name. Its props are merged over the preset's own
 * (`{ ...preset.props, ...props }`) by the player client.
 */
export const preset = (name: string, props: Record<string, unknown> = {}): Component => ({
  type: name,
  props,
});

/**
 * The value each component sends back. Range sends its number as a string;
 * `ms` (reaction time) is on the message, not the value.
 */
export interface ComponentValues {
  Button: string;
  Buzzer: null;
  TextInput: string;
  Choices: string | string[];
  Sort: string[];
  Range: string;
}
