import { getTodayLocalDate, supabase, withTimeout } from '../lib/supabase';
import { isIosDevice, isStandalonePwa } from './analytics';
import { ensureServiceWorker } from './sw';

export const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || '';

export const WEEKDAYS = [
  { id: 1, short: 'Пн', full: 'Понедельник' },
  { id: 2, short: 'Вт', full: 'Вторник' },
  { id: 3, short: 'Ср', full: 'Среда' },
  { id: 4, short: 'Чт', full: 'Четверг' },
  { id: 5, short: 'Пт', full: 'Пятница' },
  { id: 6, short: 'Сб', full: 'Суббота' },
  { id: 7, short: 'Вс', full: 'Воскресенье' }
];

const DEFAULT_REMINDER_MESSAGE = 'Время тренировки! Открой FitLog и отметь подходы.';

export function detectTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch (e) {
    return 'UTC';
  }
}

export const DEFAULT_REMINDER = {
  enabled: false,
  days_of_week: [1, 3, 5],
  reminder_time: '19:00',
  timezone: 'UTC',
  message: DEFAULT_REMINDER_MESSAGE
};

const DEVICE_ID_KEY = 'fitlog_device_id_v1';

export function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch (e) {
    return 'web-browser';
  }
}

function getReminderCacheKey(userId) {
  return `fitlog_reminder_v1_${userId}`;
}

function getFiredCachePrefix(userId) {
  return `fitlog_reminder_fired_${userId}_`;
}

function readLocalReminder(userId) {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(getReminderCacheKey(userId));
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function writeLocalReminder(userId, reminder) {
  if (!userId || !reminder) return;
  try {
    localStorage.setItem(getReminderCacheKey(userId), JSON.stringify(reminder));
  } catch (e) {}
}

export function clearReminderLocalCache(userId) {
  if (!userId) return;
  try {
    localStorage.removeItem(getReminderCacheKey(userId));
    const prefix = getFiredCachePrefix(userId);
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        toRemove.push(key);
      }
    }
    toRemove.forEach(k => localStorage.removeItem(k));
  } catch (e) {}
}

function normalizeDays(days) {
  const arr = Array.isArray(days) ? days : [];
  const valid = Array.from(
    new Set(arr.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 7))
  ).sort((a, b) => a - b);
  return valid;
}

function normalizeTime(value) {
  const s = String(value || '').trim();
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(s) ? s : '19:00';
}

export function normalizeReminder(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const days = normalizeDays(src.days_of_week);
  return {
    enabled: Boolean(src.enabled),
    days_of_week: days.length ? days : [...DEFAULT_REMINDER.days_of_week],
    reminder_time: normalizeTime(src.reminder_time),
    timezone: String(src.timezone || detectTimezone() || 'UTC').trim() || 'UTC',
    message: String(src.message || '').trim() || DEFAULT_REMINDER_MESSAGE
  };
}

export function getNotificationCapabilities() {
  const hasNotification = typeof window !== 'undefined' && 'Notification' in window;
  const hasSw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
  const hasPushManager = typeof window !== 'undefined' && 'PushManager' in window;
  const permission = hasNotification ? Notification.permission : 'unsupported';
  const iosNeedsHomeScreen = isIosDevice() && !isStandalonePwa();

  return {
    supported: hasNotification,
    pushSupported: hasNotification && hasSw && hasPushManager,
    vapidConfigured: Boolean(VAPID_PUBLIC_KEY),
    permission,
    iosNeedsHomeScreen
  };
}

export function formatReminderSummary(reminder) {
  if (!reminder || !reminder.enabled) return 'Выключены';
  const days = normalizeDays(reminder.days_of_week);
  const time = normalizeTime(reminder.reminder_time);
  if (!days.length) return `В ${time}`;
  if (days.length === 7) return `Каждый день · ${time}`;
  const labels = days
    .map(id => WEEKDAYS.find(w => w.id === id)?.short)
    .filter(Boolean)
    .join(', ');
  return `${labels} · ${time}`;
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buffer) {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function getActivePushSubscription() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return null;
  }
  try {
    const reg = (await ensureServiceWorker()) || (await navigator.serviceWorker.ready);
    if (!reg?.pushManager) return null;
    return await reg.pushManager.getSubscription();
  } catch (e) {
    return null;
  }
}

export async function fetchWorkoutReminder(userId) {
  if (!userId) return normalizeReminder({ ...DEFAULT_REMINDER, timezone: detectTimezone() });
  const localFallback = readLocalReminder(userId);
  try {
    const { data, error } = await withTimeout(
      supabase.from('workout_reminders').select('*').eq('user_id', userId).maybeSingle()
    );
    if (!error && data) {
      const normalized = normalizeReminder(data);
      writeLocalReminder(userId, normalized);
      return normalized;
    }
  } catch (e) {}

  if (localFallback) {
    return normalizeReminder(localFallback);
  }
  return normalizeReminder({ ...DEFAULT_REMINDER, timezone: detectTimezone() });
}

export async function saveWorkoutReminder(userId, reminder) {
  if (!userId) throw new Error('Необходимо войти в аккаунт');
  const days = normalizeDays(reminder?.days_of_week);
  if (reminder?.enabled && days.length === 0) {
    throw new Error('Выберите хотя бы один день недели');
  }

  const normalized = normalizeReminder({
    ...reminder,
    days_of_week: days.length ? days : DEFAULT_REMINDER.days_of_week,
    timezone: reminder?.timezone || detectTimezone()
  });

  const payload = {
    user_id: userId,
    enabled: normalized.enabled,
    days_of_week: normalized.days_of_week,
    reminder_time: normalized.reminder_time,
    timezone: normalized.timezone,
    message: normalized.message,
    updated_at: new Date().toISOString()
  };

  const { data, error } = await withTimeout(
    supabase
      .from('workout_reminders')
      .upsert(payload, { onConflict: 'user_id' })
      .select('user_id')
      .single()
  );

  if (error) throw error;
  if (!data?.user_id) {
    throw new Error('Не удалось сохранить настройки напоминаний');
  }

  writeLocalReminder(userId, normalized);
  return normalized;
}

export async function subscribePush(userId) {
  if (!userId) return { ok: false, reason: 'unauthenticated' };
  const caps = getNotificationCapabilities();
  if (!caps.supported) {
    return { ok: false, reason: 'unsupported' };
  }

  let perm = Notification.permission;
  if (perm === 'default') {
    perm = await Notification.requestPermission();
  }
  if (perm !== 'granted') {
    return { ok: false, reason: 'denied' };
  }

  if (!caps.pushSupported || !caps.vapidConfigured) {
    return { ok: true, mode: 'local' };
  }

  try {
    const reg = (await ensureServiceWorker()) || (await navigator.serviceWorker.ready);
    if (!reg?.pushManager) {
      return { ok: true, mode: 'local' };
    }

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
      });
    }

    const subJson = sub.toJSON ? sub.toJSON() : {};
    const p256dh = subJson.keys?.p256dh || arrayBufferToBase64Url(sub.getKey?.('p256dh'));
    const auth = subJson.keys?.auth || arrayBufferToBase64Url(sub.getKey?.('auth'));

    if (!sub.endpoint || !p256dh || !auth) {
      return { ok: true, mode: 'local' };
    }

    const { data, error } = await withTimeout(
      supabase
        .from('push_subscriptions')
        .upsert(
          {
            user_id: userId,
            endpoint: sub.endpoint,
            p256dh,
            auth,
            device_id: getDeviceId(),
            user_agent: (navigator.userAgent || '').slice(0, 240),
            updated_at: new Date().toISOString()
          },
          { onConflict: 'endpoint' }
        )
        .select('id')
        .single()
    );

    if (error || !data?.id) {
      return { ok: true, mode: 'local', warning: error?.message || 'Push DB sync failed' };
    }

    return { ok: true, mode: 'push' };
  } catch (e) {
    return { ok: true, mode: 'local', warning: e?.message };
  }
}

export async function unsubscribePush(userId) {
  try {
    const sub = await getActivePushSubscription();
    if (!sub?.endpoint) return true;
    const endpoint = sub.endpoint;
    await sub.unsubscribe().catch(() => {});
    if (userId) {
      await withTimeout(
        supabase
          .from('push_subscriptions')
          .delete()
          .eq('user_id', userId)
          .eq('endpoint', endpoint)
          .select('id')
      );
    }
    return true;
  } catch (e) {
    return false;
  }
}

async function showBrowserNotification(title, body, tag = 'fitlog-workout-reminder') {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    throw new Error('Браузер не поддерживает уведомления');
  }
  if (Notification.permission !== 'granted') {
    throw new Error('Разрешение на уведомления не выдано');
  }

  const options = {
    body: body || DEFAULT_REMINDER_MESSAGE,
    icon: './icon.png',
    badge: './icon.png',
    tag,
    renotify: true,
    data: { page: 'workouts', url: './index.html?page=workouts' }
  };

  if ('serviceWorker' in navigator) {
    const reg = await Promise.race([
      ensureServiceWorker().then(r => r || navigator.serviceWorker.ready),
      new Promise(resolve => setTimeout(() => resolve(null), 1500))
    ]).catch(() => null);
    if (reg?.showNotification) {
      await reg.showNotification(title, options);
      return true;
    }
  }

  // Fallback for desktop browsers if SW is not active yet
  const notif = new Notification(title, options);
  notif.onclick = () => {
    try {
      window.focus();
    } catch (e) {}
    notif.close();
  };
  return true;
}

export async function sendTestNotification(userId, reminder) {
  const caps = getNotificationCapabilities();
  if (!caps.supported) {
    throw new Error(
      caps.iosNeedsHomeScreen
        ? 'На iPhone сначала добавь FitLog на экран «Домой» через Safari'
        : 'Уведомления не поддерживаются в этом браузере'
    );
  }

  let perm = Notification.permission;
  if (perm === 'default') {
    perm = await Notification.requestPermission();
  }
  if (perm !== 'granted') {
    throw new Error('Разрешите уведомления в настройках браузера');
  }

  const customMsg = String(reminder?.message || '').trim() || DEFAULT_REMINDER_MESSAGE;
  const activeSub = await getActivePushSubscription();

  if (userId && activeSub && caps.vapidConfigured) {
    try {
      const { data, error } = await withTimeout(
        supabase.functions.invoke('send-workout-reminders', {
          body: { action: 'test' }
        })
      );
      const status = error?.context?.status;
      if (status === 429) {
        throw new Error('Подождите 15 секунд перед повторной проверкой');
      }
      if (!error && data?.ok && Number(data?.sent) > 0) {
        return { ok: true, mode: 'push' };
      }
    } catch (err) {
      if (String(err?.message || '').includes('15 секунд')) throw err;
    }
  }

  await showBrowserNotification('FitLog · Проверка', customMsg, 'fitlog-test-reminder');
  return { ok: true, mode: 'local' };
}

export async function checkAndFireLocalReminder(userId, reminder) {
  if (!userId || !reminder?.enabled) return false;
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const now = new Date();
  const jsDay = now.getDay();
  const isoWeekday = jsDay === 0 ? 7 : jsDay;
  const days = normalizeDays(reminder.days_of_week);
  if (!days.includes(isoWeekday)) return false;

  const [hh, mm] = normalizeTime(reminder.reminder_time).split(':').map(Number);
  const targetMinutes = hh * 60 + mm;
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  if (currentMinutes < targetMinutes || currentMinutes >= targetMinutes + 15) {
    return false;
  }

  const today = getTodayLocalDate();
  const firedKey = `${getFiredCachePrefix(userId)}${today}`;
  try {
    if (localStorage.getItem(firedKey) === '1') return false;
  } catch (e) {}

  try {
    await showBrowserNotification(
      'FitLog · Время тренировки',
      String(reminder.message || '').trim() || DEFAULT_REMINDER_MESSAGE,
      `fitlog-reminder-${today}`
    );
    try {
      localStorage.setItem(firedKey, '1');
    } catch (e) {}
    return true;
  } catch (e) {
    return false;
  }
}
