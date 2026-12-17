// Client presentation only. The server and database remain authoritative.
export function manualOrderAvailability({ enabled, identityOnly, profileVisible, plan }) {
  if (enabled !== true || identityOnly !== false || profileVisible !== true) return 'unavailable';
  if (plan === 'free') return 'available';
  if (['basic', 'pro', 'business', 'enterprise'].includes(plan)) return 'active';
  return 'unavailable';
}
