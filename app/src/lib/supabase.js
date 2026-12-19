import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://dxxrjisscjoaugsnglkr.supabase.co';
export const SUPABASE_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_bqOb_9qGEMV3i0uScrIJ5w_ACYS7NLq';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true
  }
});

export const APP_VERSION = '2.0.0';
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export const MUSCLE_GROUPS = [
  'Спина',
  'Грудь',
  'Плечи',
  'Ноги',
  'Бицепс',
  'Трицепс',
  'Пресс',
  'Выносливость'
];

export const AVATAR_COLORS = [
  '#007aff',
  '#5856d6',
  '#af52de',
  '#ff2d55',
  '#ff3b30',
  '#ff9500',
  '#30b0c7',
  '#34c759'
];

export const DEFAULT_PROGRAM = [
  {
    title: 'Пн',
    focus: 'Спина и бицепс',
    exercises: [
      {
        name: 'Подтягивания широким хватом',
        muscle_group: 'Спина',
        target_sets: 4,
        target_reps: '6-10',
        rest_sec: 120,
        sets_data: [
          { weight: 0, reps: 8, done: false },
          { weight: 0, reps: 8, done: false },
          { weight: 0, reps: 7, done: false },
          { weight: 0, reps: 7, done: false }
        ]
      },
      {
        name: 'Тяга гантели одной рукой в наклоне',
        muscle_group: 'Спина',
        target_sets: 4,
        target_reps: '10-12',
        rest_sec: 90,
        sets_data: [
          { weight: 10, reps: 12, done: false },
          { weight: 10, reps: 12, done: false },
          { weight: 10, reps: 10, done: false },
          { weight: 10, reps: 10, done: false }
        ]
      },
      {
        name: 'Подтягивания обратным хватом',
        muscle_group: 'Спина',
        target_sets: 3,
        target_reps: '6-8',
        rest_sec: 90,
        sets_data: [
          { weight: 0, reps: 8, done: false },
          { weight: 0, reps: 7, done: false },
          { weight: 0, reps: 6, done: false }
        ]
      },
      {
        name: 'Подъёмы гантелей «молот»',
        muscle_group: 'Бицепс',
        target_sets: 3,
        target_reps: '10-12',
        rest_sec: 60,
        sets_data: [
          { weight: 8, reps: 12, done: false },
          { weight: 8, reps: 12, done: false },
          { weight: 8, reps: 10, done: false }
        ]
      }
    ]
  },
  {
    title: 'Вт',
    focus: 'Грудь и плечи',
    exercises: [
      {
        name: 'Отжимания с рюкзаком',
        muscle_group: 'Грудь',
        target_sets: 4,
        target_reps: '10-15',
        rest_sec: 90,
        sets_data: [
          { weight: 6, reps: 15, done: false },
          { weight: 6, reps: 14, done: false },
          { weight: 6, reps: 12, done: false },
          { weight: 6, reps: 12, done: false }
        ]
      },
      {
        name: 'Жим гантелей стоя',
        muscle_group: 'Плечи',
        target_sets: 4,
        target_reps: '8-12',
        rest_sec: 90,
        sets_data: [
          { weight: 8, reps: 10, done: false },
          { weight: 8, reps: 10, done: false },
          { weight: 8, reps: 9, done: false },
          { weight: 8, reps: 9, done: false }
        ]
      },
      {
        name: 'Махи гантелями в стороны',
        muscle_group: 'Плечи',
        target_sets: 4,
        target_reps: '12-16',
        rest_sec: 60,
        sets_data: [
          { weight: 5, reps: 15, done: false },
          { weight: 5, reps: 15, done: false },
          { weight: 5, reps: 14, done: false },
          { weight: 5, reps: 14, done: false }
        ]
      }
    ]
  },
  {
    title: 'Чт',
    focus: 'Ноги и пресс',
    exercises: [
      {
        name: 'Болгарские сплит-приседания',
        muscle_group: 'Ноги',
        target_sets: 4,
        target_reps: '10-12',
        rest_sec: 90,
        sets_data: [
          { weight: 8, reps: 12, done: false },
          { weight: 8, reps: 12, done: false },
          { weight: 8, reps: 10, done: false },
          { weight: 8, reps: 10, done: false }
        ]
      },
      {
        name: 'Румынская тяга с гантелями',
        muscle_group: 'Ноги',
        target_sets: 3,
        target_reps: '10-12',
        rest_sec: 90,
        sets_data: [
          { weight: 10, reps: 12, done: false },
          { weight: 10, reps: 12, done: false },
          { weight: 10, reps: 12, done: false }
        ]
      },
      {
        name: 'Подъёмы ног в висе на турнике',
        muscle_group: 'Пресс',
        target_sets: 3,
        target_reps: '10-15',
        rest_sec: 60,
        sets_data: [
          { weight: 0, reps: 12, done: false },
          { weight: 0, reps: 12, done: false },
          { weight: 0, reps: 10, done: false }
        ]
      },
      {
        name: 'Русские скручивания с гантелью',
        muscle_group: 'Пресс',
        target_sets: 3,
        target_reps: '16-20',
        rest_sec: 60,
        sets_data: [
          { weight: 5, reps: 20, done: false },
          { weight: 5, reps: 18, done: false },
          { weight: 5, reps: 16, done: false }
        ]
      }
    ]
  },
  {
    title: 'Пт',
    focus: 'Выносливость и кор',
    exercises: [
      {
        name: 'Круговой комплекс (турник + пол)',
        muscle_group: 'Выносливость',
        target_sets: 4,
        target_reps: '1 круг',
        rest_sec: 90,
        sets_data: [
          { weight: 0, reps: 1, done: false },
          { weight: 0, reps: 1, done: false },
          { weight: 0, reps: 1, done: false },
          { weight: 0, reps: 1, done: false }
        ]
      },
      {
        name: 'Планка на предплечьях (сек)',
        muscle_group: 'Пресс',
        target_sets: 3,
        target_reps: '45-60',
        rest_sec: 45,
        sets_data: [
          { weight: 0, reps: 50, done: false },
          { weight: 0, reps: 50, done: false },
          { weight: 0, reps: 45, done: false }
        ]
      }
    ]
  },
  {
    title: 'Сб',
    focus: 'Спина (объём)',
    exercises: [
      {
        name: 'Подтягивания классическим хватом',
        muscle_group: 'Спина',
        target_sets: 3,
        target_reps: '7-10',
        rest_sec: 90,
        sets_data: [
          { weight: 0, reps: 9, done: false },
          { weight: 0, reps: 8, done: false },
          { weight: 0, reps: 8, done: false }
        ]
      },
      {
        name: 'Тяга двух гантелей в наклоне',
        muscle_group: 'Спина',
        target_sets: 3,
        target_reps: '12-15',
        rest_sec: 90,
        sets_data: [
          { weight: 10, reps: 15, done: false },
          { weight: 10, reps: 14, done: false },
          { weight: 10, reps: 12, done: false }
        ]
      },
      {
        name: 'Отжимания с паузой 1 сек',
        muscle_group: 'Грудь',
        target_sets: 3,
        target_reps: '12-15',
        rest_sec: 75,
        sets_data: [
          { weight: 0, reps: 15, done: false },
          { weight: 0, reps: 14, done: false },
          { weight: 0, reps: 12, done: false }
        ]
      }
    ]
  }
];

export function isSafeHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

export function safeFullName(profile) {
  const full = String(profile?.full_name || '').trim();
  if (full) return full;
  const disp = String(profile?.display_name || '').trim();
  if (disp) return disp;
  const email = String(profile?.email || '').trim();
  if (email) return email.split('@')[0];
  return 'Атлет';
}

const AVATAR_COLOR_STORAGE_KEY = 'fitlog_avatar_colors_v1';

export function getLocalAvatarColor(userId) {
  if (!userId) return '';
  try {
    const map = JSON.parse(localStorage.getItem(AVATAR_COLOR_STORAGE_KEY) || '{}');
    const val = map?.[userId];
    return typeof val === 'string' && /^#[0-9a-f]{3,8}$/i.test(val) ? val : '';
  } catch (e) {
    return '';
  }
}

export function saveLocalAvatarColor(userId, color) {
  if (!userId || !color) return;
  try {
    const map = JSON.parse(localStorage.getItem(AVATAR_COLOR_STORAGE_KEY) || '{}');
    map[userId] = color;
    localStorage.setItem(AVATAR_COLOR_STORAGE_KEY, JSON.stringify(map));
  } catch (e) {}
}

export function pickAvatarColor(userId, explicitColor) {
  if (explicitColor && /^#[0-9a-f]{3,8}$/i.test(explicitColor)) return explicitColor;
  const localColor = getLocalAvatarColor(userId);
  if (localColor) return localColor;
  const str = String(userId || 'fitlog');
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function getTodayLocalDate() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getDayCompletion(day) {
  let total = 0;
  let done = 0;
  let volumeKg = 0;
  for (const ex of day?.exercises || []) {
    for (const st of ex?.sets_data || []) {
      total += 1;
      if (st?.done) {
        done += 1;
        const w = parseFloat(st.weight) || 0;
        const r = parseInt(st.reps, 10) || 0;
        volumeKg += w * r;
      }
    }
  }
  return {
    total,
    done,
    pct: total ? Math.round((done / total) * 100) : 0,
    volumeKg: Math.round(volumeKg * 10) / 10
  };
}

export function computeWorkoutStats(days = []) {
  let backSets = 0;
  let doneSets = 0;
  let totalSets = 0;
  let volumeKg = 0;
  let maxPullups = 0;

  for (const d of days || []) {
    for (const ex of d?.exercises || []) {
      const sets = Array.isArray(ex?.sets_data) ? ex.sets_data : [];
      if (ex?.muscle_group === 'Спина') backSets += sets.length;
      const isPullup = String(ex?.name || '').toLowerCase().includes('подтягиван');
      for (const st of sets) {
        totalSets += 1;
        if (st?.done) {
          doneSets += 1;
          const w = parseFloat(st.weight) || 0;
          const r = parseInt(st.reps, 10) || 0;
          volumeKg += w * r;
          if (isPullup && r > maxPullups) maxPullups = r;
        }
      }
    }
  }

  return {
    backSets,
    doneSets,
    totalSets,
    volumeKg: Math.round(volumeKg * 10) / 10,
    maxPullups
  };
}

export function translateAuthError(message = '') {
  const raw = String(message || '').trim();
  const m = raw.toLowerCase();
  if (!m) return 'Произошла ошибка. Попробуйте ещё раз';
  if (m.includes('auth_timeout') || m.includes('timeout')) {
    return 'Сервер не ответил вовремя. Проверьте интернет или VPN и попробуйте снова';
  }
  if (
    m.includes('failed to fetch') ||
    m.includes('networkerror') ||
    m.includes('load failed') ||
    m.includes('network request failed')
  ) {
    return 'Ошибка сети (нет ответа от сервера). Проверьте интернет или VPN и попробуйте снова';
  }
  const secMatch = raw.match(/after\s+(\d+)\s+seconds?/i);
  if (secMatch) {
    return `Подождите ${secMatch[1]} сек. перед повторной отправкой`;
  }
  if (m.includes('token has expired') || (m.includes('otp') && m.includes('invalid')) || m.includes('expired or is invalid')) {
    return 'Неверный или просроченный код подтверждения';
  }
  if (m.includes('rate limit') || m.includes('too many requests')) {
    return 'Слишком много попыток отправки писем. Подождите минуту и попробуйте снова';
  }
  if (m.includes('error sending confirmation email') || m.includes('smtp')) {
    return 'Не удалось отправить письмо подтверждения. Попробуйте нажать «Отправить код повторно» через минуту';
  }
  if (m.includes('invalid login credentials')) return 'Неверный email или пароль';
  if (m.includes('email not confirmed')) return 'Почта ещё не подтверждена — введите 8-значный код или откройте ссылку из письма';
  if (m.includes('user already registered')) return 'Аккаунт с этим email уже существует. Попробуйте войти';
  if (m.includes('at least 6 characters')) return 'Пароль должен содержать минимум 6 символов';
  if (m.includes('invalid email') || m.includes('unable to validate email')) return 'Введите корректный адрес электронной почты';
  return raw;
}

export function withTimeout(promise, ms = 45000) {
  let timerId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => reject(new Error('AUTH_TIMEOUT')), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId !== null) clearTimeout(timerId);
  });
}
