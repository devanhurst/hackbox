// Room codes are drawn from consonants only, and never Y (see generateRoomCode),
// so a fragment holding a vowel or a Y can never match a generated code.
export const BLOCKED_FRAGMENTS = [
  "BTCH",
  "CCK",
  "CHNK",
  "CLT",
  "CNT",
  "DCK",
  "FCK",
  "FGGT",
  "FGT",
  "HTLR",
  "JZZ",
  "KKK",
  "NGG",
  "NGR",
  "PNS",
  "PRN",
  "PSS",
  "RPST",
  "RTRD",
  "SHT",
  "SLT",
  "SPC",
  "SPZ",
  "TRD",
  "TRNN",
  "TTS",
  "TWT",
  "WHR",
  "WTBK",
];

export function isBlockedRoomCode(code: string): boolean {
  const upper = code.toUpperCase();
  return BLOCKED_FRAGMENTS.some((fragment) => upper.includes(fragment));
}
