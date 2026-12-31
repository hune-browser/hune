// SPDX-License-Identifier: MPL-2.0

/** A CSS time ("250ms", "0.25s") in milliseconds; 0 when it is not one. */
export function cssMs(token: string): number {
  const m = token.trim().match(/^([\d.]+)(ms|s)$/);
  if (!m) return 0;
  return Number(m[1]) * (m[2] === "s" ? 1000 : 1);
}

/**
 * Whether a click on an icons-only tab's close chip is still too early: the
 * pointer entered the chip less than `guardMs` ago, so the click was aimed at
 * the tab and selects it instead of closing it (#138). A chip the pointer
 * never entered (keyboard, script) is not guarded.
 */
export function closeClickTooEarly(
  enteredAt: number | undefined,
  now: number,
  guardMs: number,
): boolean {
  return enteredAt !== undefined && now - enteredAt < guardMs;
}
