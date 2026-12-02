// Idempotent GET requests only; never retry payments or writes.
export async function fetchLookup(url, options = {}, fetcher = fetch, wait = abortableWait) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetcher(url, options);
    if (response.status !== 429 || attempt >= 2) return response;
    const raw = response.headers.get('Retry-After');
    const delay = raw === null ? 1000 * (attempt + 1) :
      /^\d+$/.test(raw.trim()) ? Number(raw) * 1000 : Date.parse(raw) - Date.now();
    if (!Number.isFinite(delay) || delay > 5000) return response;
    await response.body?.cancel();
    await wait(Math.max(1000, delay), options.signal);
  }
}
function abortableWait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(); }, ms);
    signal?.addEventListener('abort', abort, { once: true });
  });
}
