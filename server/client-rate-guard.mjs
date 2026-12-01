export function createClientRateGuard({ now = Date.now, limit = 30, windowMs = 10000, maxClients = 4096 } = {}) {
  const clients = new Map();
  return function allow(identity) {
    if (typeof identity !== 'string' || !identity || identity.length > 128) return false;
    const time = now();
    for (const [key, entry] of clients) {
      if (time >= entry.until) clients.delete(key);
    }
    let entry = clients.get(identity);
    if (!entry) {
      if (clients.size >= maxClients) return false;
      entry = { count: 0, until: time + windowMs };
      clients.set(identity, entry);
    }
    if (entry.count >= limit) return false;
    entry.count++;
    return true;
  };
}
