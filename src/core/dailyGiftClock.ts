// The response Date is independent of the device's wall clock. Keep elapsed time
// with a monotonic clock so editing the device date cannot move a sampled UTC day.
let sample: {utc:number; tick:number}|undefined;
let request: Promise<void>|undefined;
let attemptedAt = -Infinity;

export function dailyGiftNow() {
  return sample ? sample.utc + (performance.now() - sample.tick) : Date.now();
}

export const dailyGiftClockSource = () => sample ? 'HTTP Date' : 'device';
export const dailyGiftClockPending = () => !sample && !!request;

export function syncDailyGiftClock() {
  if (request) return request;
  if (performance.now() - attemptedAt < 5_000) return Promise.resolve();
  attemptedAt = performance.now();

  // Send no launch parameters, credentials or save data to the origin.
  const url = new URL('./index.html', document.baseURI);
  if (url.origin !== location.origin) return Promise.resolve();
  url.searchParams.set('gift-clock', Date.now().toString(36)+'-'+Math.random().toString(36).slice(2));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3_000);

  request = fetch(url, {method:'HEAD', redirect:'error', cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', signal:controller.signal})
    .then(response => {
      const tick = performance.now();
      const utc = Date.parse(response.headers.get('Date') ?? '');
      // Refuse stale CDN samples and slow responses near the rollover.
      if (response.ok && Number.isFinite(utc) && Number(response.headers.get('Age') ?? 0) === 0
          && tick - attemptedAt <= 3_000) sample = {utc,tick};
    })
    .catch(() => { /* Keep the last good sample, or the offline device fallback. */ })
    .finally(() => {clearTimeout(timeout);request=undefined});
  return request;
}
