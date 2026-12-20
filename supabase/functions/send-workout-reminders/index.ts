import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const TEST_TTL_MS = 15_000;
const CRON_TTL_MS = 120_000;
const recentDispatchKeys = new Map<string, number>();

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7
};

interface PushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  device_id?: string | null;
  user_agent?: string | null;
  updated_at?: string | null;
}

interface WorkoutReminderRow {
  user_id: string;
  enabled: boolean;
  days_of_week: number[] | null;
  reminder_time: string;
  timezone: string;
  message: string | null;
  last_sent_date: string | null;
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i += 1) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

function checkAndMarkTtl(key: string, ttlMs: number): boolean {
  const now = Date.now();
  for (const [k, expiresAt] of recentDispatchKeys.entries()) {
    if (expiresAt <= now) recentDispatchKeys.delete(k);
  }
  const existing = recentDispatchKeys.get(key);
  if (existing && existing > now) {
    return false;
  }
  recentDispatchKeys.set(key, now + ttlMs);
  return true;
}

function parseMinutes(hhmm: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function getLocalClock(timezone: string) {
  let tz = String(timezone || 'UTC').trim() || 'UTC';
  let dtf: Intl.DateTimeFormat;
  try {
    dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      hourCycle: 'h23'
    });
  } catch {
    tz = 'UTC';
    dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      hourCycle: 'h23'
    });
  }

  const parts = dtf.formatToParts(new Date());
  const byType: Record<string, string> = {};
  for (const p of parts) {
    byType[p.type] = p.value;
  }

  const year = byType.year;
  const month = byType.month;
  const day = byType.day;
  const hour = Number(byType.hour === '24' ? '0' : byType.hour || '0');
  const minute = Number(byType.minute || '0');
  const isoWeekday = WEEKDAY_MAP[byType.weekday] || 1;

  return {
    timezone: tz,
    localDate: `${year}-${month}-${day}`,
    isoWeekday,
    minutes: hour * 60 + minute
  };
}

function dedupeSubscriptions(rows: PushSubscriptionRow[]): PushSubscriptionRow[] {
  const sorted = [...rows].sort((a, b) => {
    const ta = a.updated_at ? Date.parse(a.updated_at) : 0;
    const tb = b.updated_at ? Date.parse(b.updated_at) : 0;
    return tb - ta;
  });

  const seenDeviceKeys = new Set<string>();
  const seenEndpoints = new Set<string>();
  const result: PushSubscriptionRow[] = [];

  for (const sub of sorted) {
    if (!sub.endpoint || !sub.p256dh || !sub.auth) continue;
    if (seenEndpoints.has(sub.endpoint)) continue;

    const deviceTag = (sub.device_id || '').trim() || (sub.user_agent || '').trim().slice(0, 120) || sub.endpoint;
    const userDeviceKey = `${sub.user_id}::${deviceTag}`;
    if (seenDeviceKeys.has(userDeviceKey)) continue;

    seenEndpoints.add(sub.endpoint);
    seenDeviceKeys.add(userDeviceKey);
    result.push(sub);
  }

  return result;
}

async function dispatchToSubscriptions(
  adminClient: ReturnType<typeof createClient>,
  subs: PushSubscriptionRow[],
  payload: Record<string, unknown>
) {
  let sent = 0;
  let failed = 0;
  const expiredIds: string[] = [];
  const body = JSON.stringify(payload);

  await Promise.all(
    subs.map(async sub => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth }
          },
          body,
          { TTL: 3600 }
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode = Number((err as { statusCode?: number })?.statusCode || 0);
        if (statusCode === 404 || statusCode === 410) {
          expiredIds.push(sub.id);
        } else {
          failed += 1;
        }
      }
    })
  );

  let cleaned = 0;
  if (expiredIds.length > 0) {
    const { data: deletedRows } = await adminClient
      .from('push_subscriptions')
      .delete()
      .in('id', expiredIds)
      .select('id');
    cleaned = deletedRows?.length || 0;
  }

  return { sent, failed, cleaned };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY') || '';
  const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY') || '';
  const vapidSubject = Deno.env.get('VAPID_SUBJECT') || 'mailto:support@fitlog.app';
  const cronSecret = Deno.env.get('CRON_SECRET') || '';

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse({ error: 'Supabase environment variables are not configured' }, 500);
  }
  if (!vapidPublicKey || !vapidPrivateKey) {
    return jsonResponse({ error: 'VAPID keys are not configured' }, 500);
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  let reqBody: Record<string, unknown> = {};
  try {
    const text = await req.text();
    if (text.trim()) reqBody = JSON.parse(text);
  } catch {
    reqBody = {};
  }

  // Mode 1: Authenticated user test notification
  if (reqBody?.action === 'test') {
    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return jsonResponse({ error: 'Missing Authorization header' }, 401);
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const { data: userRes, error: authErr } = await userClient.auth.getUser();
    const caller = userRes?.user;
    if (authErr || !caller?.id) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    const { data: profileRow, error: profileErr } = await adminClient
      .from('profiles')
      .select('id, role')
      .eq('id', caller.id)
      .maybeSingle();

    if (profileErr || !profileRow?.id) {
      return jsonResponse({ error: 'Profile not found' }, 403);
    }

    if (!checkAndMarkTtl(`test:${caller.id}`, TEST_TTL_MS)) {
      return jsonResponse({ error: 'Подождите немного перед повторным тестом' }, 429);
    }

    const [{ data: rawSubs, error: subsErr }, { data: reminderRow }] = await Promise.all([
      adminClient
        .from('push_subscriptions')
        .select('id, user_id, endpoint, p256dh, auth, device_id, user_agent, updated_at')
        .eq('user_id', caller.id)
        .order('updated_at', { ascending: false }),
      adminClient
        .from('workout_reminders')
        .select('message')
        .eq('user_id', caller.id)
        .maybeSingle()
    ]);

    if (subsErr) {
      return jsonResponse({ error: subsErr.message }, 500);
    }

    const subs = dedupeSubscriptions((rawSubs || []) as PushSubscriptionRow[]);
    if (subs.length === 0) {
      return jsonResponse({ ok: true, sent: 0, failed: 0, cleaned: 0 });
    }

    const customBody = String(reminderRow?.message || '').trim() || 'Напоминания о тренировках работают отлично!';
    const result = await dispatchToSubscriptions(adminClient, subs, {
      title: 'FitLog · Проверка',
      body: customBody,
      tag: 'fitlog-test-reminder',
      page: 'workouts',
      url: './index.html?page=workouts'
    });

    return jsonResponse({ ok: true, ...result });
  }

  // Mode 2: Scheduled Cron batch dispatch
  const headerSecret = req.headers.get('x-cron-secret') || '';
  const authHeader = req.headers.get('Authorization') || '';
  const bearerSecret = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!cronSecret || (!timingSafeEqualStr(headerSecret, cronSecret) && !timingSafeEqualStr(bearerSecret, cronSecret))) {
    return jsonResponse({ error: 'Forbidden' }, 403);
  }

  const { data: reminders, error: remErr } = await adminClient
    .from('workout_reminders')
    .select('user_id, enabled, days_of_week, reminder_time, timezone, message, last_sent_date')
    .eq('enabled', true);

  if (remErr) {
    return jsonResponse({ error: remErr.message }, 500);
  }

  const eligible: Array<{ row: WorkoutReminderRow; localDate: string }> = [];

  for (const row of (reminders || []) as WorkoutReminderRow[]) {
    const targetMin = parseMinutes(row.reminder_time);
    if (targetMin === null) continue;

    const clock = getLocalClock(row.timezone);
    const days = Array.isArray(row.days_of_week) ? row.days_of_week.map(Number) : [];
    if (!days.includes(clock.isoWeekday)) continue;
    if (row.last_sent_date === clock.localDate) continue;

    if (clock.minutes < targetMin || clock.minutes >= targetMin + 15) continue;

    const ttlKey = `${row.user_id}:${clock.localDate}:${row.reminder_time}`;
    if (!checkAndMarkTtl(ttlKey, CRON_TTL_MS)) continue;

    eligible.push({ row, localDate: clock.localDate });
  }

  if (eligible.length === 0) {
    return jsonResponse({ ok: true, matched: 0, sent: 0, failed: 0, cleaned: 0 });
  }

  const userIds = Array.from(new Set(eligible.map(item => item.row.user_id)));
  const { data: allRawSubs, error: allSubsErr } = await adminClient
    .from('push_subscriptions')
    .select('id, user_id, endpoint, p256dh, auth, device_id, user_agent, updated_at')
    .in('user_id', userIds)
    .order('updated_at', { ascending: false });

  if (allSubsErr) {
    return jsonResponse({ error: allSubsErr.message }, 500);
  }

  const subsByUser = new Map<string, PushSubscriptionRow[]>();
  for (const sub of dedupeSubscriptions((allRawSubs || []) as PushSubscriptionRow[])) {
    const arr = subsByUser.get(sub.user_id) || [];
    arr.push(sub);
    subsByUser.set(sub.user_id, arr);
  }

  let totalSent = 0;
  let totalFailed = 0;
  let totalCleaned = 0;

  for (const { row, localDate } of eligible) {
    const userSubs = subsByUser.get(row.user_id) || [];
    if (userSubs.length === 0) continue;

    const msg = String(row.message || '').trim() || 'Время тренировки! Открой FitLog и отметь подходы.';
    const res = await dispatchToSubscriptions(adminClient, userSubs, {
      title: 'FitLog · Время тренировки',
      body: msg,
      tag: `fitlog-reminder-${localDate}`,
      page: 'workouts',
      url: './index.html?page=workouts'
    });

    totalSent += res.sent;
    totalFailed += res.failed;
    totalCleaned += res.cleaned;

    if (res.sent > 0) {
      await adminClient
        .from('workout_reminders')
        .update({ last_sent_date: localDate, updated_at: new Date().toISOString() })
        .eq('user_id', row.user_id)
        .select('user_id');
    }
  }

  return jsonResponse({
    ok: true,
    matched: eligible.length,
    sent: totalSent,
    failed: totalFailed,
    cleaned: totalCleaned
  });
});
