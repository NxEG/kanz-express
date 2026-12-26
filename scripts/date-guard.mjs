// Guard: nothing the site publishes may carry a date in the future.
// A test run that leaves a future date in the data (lastmod, priceOverrideAt, verifiedAt, addedAt)
// would otherwise be published and read as fact. Clamp to the build day and warn loudly.
export function clampFutureDates(obj, day, warnings = [], path = '') {
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => clampFutureDates(v, day, warnings, `${path}[${i}]`));
    return warnings;
  }
  if (!obj || typeof obj !== 'object') return warnings;
  for (const [k, v] of Object.entries(obj)) {
    const here = path ? `${path}.${k}` : k;
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) {
      const d = v.slice(0, 10);
      if (d > day) {
        obj[k] = day + v.slice(10);
        warnings.push(`${here}: ${v} -> ${obj[k]}`);
      }
    } else if (v && typeof v === 'object') {
      clampFutureDates(v, day, warnings, here);
    }
  }
  return warnings;
}
