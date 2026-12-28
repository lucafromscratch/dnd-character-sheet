// @ts-check
// Counts on a sheet are whole numbers. Keep the requested bounds explicit
// so the import preview and the actual value saved use the same rounding.
/** @param {number} value */
export function whole(value, min = 0, max = Number.MAX_SAFE_INTEGER) {
  return Math.min(max, Math.max(min, Math.floor(value)))
}

/** @param {{ current: number, max: number } | null | undefined} hp */
export function hasLivingHitPoints(hp) {
  return !!hp && Number.isSafeInteger(hp.current) && hp.current > 0 &&
    Number.isSafeInteger(hp.max) && hp.current <= hp.max
}
