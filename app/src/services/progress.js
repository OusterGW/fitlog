import { getTodayLocalDate, supabase, withTimeout } from '../lib/supabase';

export async function fetchProgressLogs(userId) {
  if (!userId) return { logs: [], totalCount: 0 };
  const [listRes, countRes] = await withTimeout(
    Promise.all([
      supabase
        .from('progress_logs')
        .select('*')
        .eq('user_id', userId)
        .order('log_date', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase
        .from('progress_logs')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
    ])
  );

  if (listRes.error) throw listRes.error;
  const logs = Array.isArray(listRes.data) ? listRes.data : [];
  const totalCount =
    !countRes.error && typeof countRes.count === 'number' ? countRes.count : logs.length;

  return { logs, totalCount };
}

export async function createProgressLog(userId, payload) {
  const { data, error } = await withTimeout(
    supabase
      .from('progress_logs')
      .insert({
        user_id: userId,
        ...payload
      })
      .select('*')
      .single()
  );
  if (error) throw error;
  return data;
}

export async function updateProgressLog(userId, logId, patch) {
  const { data, error } = await withTimeout(
    supabase
      .from('progress_logs')
      .update(patch)
      .eq('id', logId)
      .eq('user_id', userId)
      .select('*')
  );
  if (error) throw error;
  if (!Array.isArray(data) || !data.length) {
    throw new Error('Не удалось обновить замер');
  }
  return data[0];
}

export async function deleteProgressLog(userId, logId) {
  const { data, error } = await withTimeout(
    supabase
      .from('progress_logs')
      .delete()
      .eq('id', logId)
      .eq('user_id', userId)
      .select('id')
  );
  if (error) throw error;
  if (!Array.isArray(data) || !data.length) {
    throw new Error('Не удалось удалить замер');
  }
  return data[0];
}

export async function syncWorkoutActivityLog(userId, existingLogs = [], stats) {
  if (!userId || !stats) return null;
  const today = getTodayLocalDate();
  const existing = existingLogs.find(l => l.log_date === today);
  const autoNote = `Авто: ${stats.doneSets} подх. · ${stats.volumeKg} кг`;

  if (existing) {
    const nextPullups = Math.max(existing.pullups_max || 0, stats.maxPullups || 0) || null;
    const nextNote = !existing.note || existing.note.startsWith('Авто:') ? autoNote : existing.note;
    const { data, error } = await withTimeout(
      supabase
        .from('progress_logs')
        .update({
          completed_sets: stats.doneSets,
          volume_kg: stats.volumeKg,
          pullups_max: nextPullups,
          note: nextNote
        })
        .eq('id', existing.id)
        .eq('user_id', userId)
        .select('*')
    );
    if (error) throw error;
    if (!Array.isArray(data) || !data.length) {
      throw new Error('Нет прав на обновление прогресса');
    }
    return { mode: 'update', row: data[0] };
  }

  const { data, error } = await withTimeout(
    supabase
      .from('progress_logs')
      .insert({
        user_id: userId,
        log_date: today,
        completed_sets: stats.doneSets,
        volume_kg: stats.volumeKg,
        pullups_max: stats.maxPullups || null,
        note: autoNote
      })
      .select('*')
      .single()
  );
  if (error) throw error;
  return { mode: 'insert', row: data };
}
