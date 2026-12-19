let swRegistrationPromise = null;

export async function ensureServiceWorker() {
  if (!('serviceWorker' in navigator)) return null;
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .catch(() => null);
  }
  return swRegistrationPromise;
}

export function subscribeSwNavigate(callback) {
  if (!('serviceWorker' in navigator) || typeof callback !== 'function') {
    return () => {};
  }
  const onMessage = event => {
    const data = event?.data;
    if (data && data.type === 'FITLOG_NAVIGATE') {
      callback(data);
    }
  };
  navigator.serviceWorker.addEventListener('message', onMessage);
  return () => navigator.serviceWorker.removeEventListener('message', onMessage);
}
