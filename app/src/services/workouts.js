import { DEFAULT_PROGRAM, supabase, withTimeout } from '../lib/supabase';

const seedInFlight = new Map();

function normalizeExercisesList(list = []) {
  return [...list]
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map(ex => ({
      ...ex,
      sets_data: Array.isArray(ex.sets_data) ? ex.sets_data : []
    }));
}

export async function seedDefaultProgram(userId) {
  if (!userId) return [];
  if (seedInFlight.has(userId)) {
    return seedInFlight.get(userId);
  }

  const run = (async () => {
    const createdDayIds = [];
    const seededDays = [];
    try {
      for (let i = 0; i < DEFAULT_PROGRAM.length; i++) {
        const tpl = DEFAULT_PROGRAM[i];
        const { data: dayRow, error: dErr } = await withTimeout(
          supabase
            .from('workout_days')
            .insert({
              user_id: userId,
              title: tpl.title,
              focus: tpl.focus,
              sort_order: i
            })
            .select('*')
            .single()
        );
        if (dErr) throw dErr;
        createdDayIds.push(dayRow.id);

        const exPayload = tpl.exercises.map((ex, idx) => ({
          user_id: userId,
          day_id: dayRow.id,
          name: ex.name,
          muscle_group: ex.muscle_group,
          target_sets: ex.target_sets,
          target_reps: ex.target_reps,
          rest_sec: ex.rest_sec,
          sort_order: idx,
          sets_data: ex.sets_data.map(st => ({ ...st }))
        }));

        const { data: exRows, error: eErr } = await withTimeout(
          supabase.from('exercises').insert(exPayload).select('*')
        );
        if (eErr) throw eErr;

        seededDays.push({
          ...dayRow,
          exercises: normalizeExercisesList(exRows || [])
        });
      }
      return seededDays;
    } catch (err) {
      if (createdDayIds.length) {
        try {
          await supabase
            .from('workout_days')
            .delete()
            .in('id', createdDayIds)
            .eq('user_id', userId)
            .select('id');
        } catch (e) {}
      }
      throw err;
    } finally {
      seedInFlight.delete(userId);
    }
  })();

  seedInFlight.set(userId, run);
  return run;
}

export async function fetchWorkouts(userId) {
  if (!userId) return [];
  const [dRes, eRes] = await withTimeout(
    Promise.all([
      supabase
        .from('workout_days')
        .select('*')
        .eq('user_id', userId)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase
        .from('exercises')
        .select('*')
        .eq('user_id', userId)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true })
    ])
  );

  if (dRes.error) throw dRes.error;
  if (eRes.error) throw eRes.error;

  const dayRows = Array.isArray(dRes.data) ? dRes.data : [];
  if (dayRows.length === 0) {
    return seedDefaultProgram(userId);
  }

  const exRows = Array.isArray(eRes.data) ? eRes.data : [];
  return dayRows.map(d => ({
    ...d,
    exercises: normalizeExercisesList(exRows.filter(ex => ex.day_id === d.id))
  }));
}

export async function createWorkoutDay(userId, { title, focus = '', sort_order = 0 }) {
  const { data, error } = await withTimeout(
    supabase
      .from('workout_days')
      .insert({
        user_id: userId,
        title: String(title || '').trim(),
        focus: String(focus || '').trim(),
        sort_order
      })
      .select('*')
      .single()
  );
  if (error) throw error;
  return { ...data, exercises: [] };
}

export async function updateWorkoutDay(userId, dayId, patch) {
  const { data, error } = await withTimeout(
    supabase
      .from('workout_days')
      .update(patch)
      .eq('id', dayId)
      .eq('user_id', userId)
      .select('id')
  );
  if (error) throw error;
  if (!Array.isArray(data) || !data.length) {
    throw new Error('Не удалось обновить день тренировки');
  }
  return data[0];
}

export async function deleteWorkoutDay(userId, dayId) {
  const { data, error } = await withTimeout(
    supabase
      .from('workout_days')
      .delete()
      .eq('id', dayId)
      .eq('user_id', userId)
      .select('id')
  );
  if (error) throw error;
  if (!Array.isArray(data) || !data.length) {
    throw new Error('Не удалось удалить день тренировки');
  }
  return data[0];
}

export async function createExercise(userId, payload) {
  const { data, error } = await withTimeout(
    supabase
      .from('exercises')
      .insert({
        user_id: userId,
        ...payload
      })
      .select('*')
      .single()
  );
  if (error) throw error;
  return {
    ...data,
    sets_data: Array.isArray(data.sets_data) ? data.sets_data : []
  };
}

export async function updateExercise(userId, exId, patch) {
  const { data, error } = await withTimeout(
    supabase
      .from('exercises')
      .update(patch)
      .eq('id', exId)
      .eq('user_id', userId)
      .select('id')
  );
  if (error) throw error;
  if (!Array.isArray(data) || !data.length) {
    throw new Error('Не удалось сохранить упражнение');
  }
  return data[0];
}

export async function deleteExercise(userId, exId) {
  const { data, error } = await withTimeout(
    supabase
      .from('exercises')
      .delete()
      .eq('id', exId)
      .eq('user_id', userId)
      .select('id')
  );
  if (error) throw error;
  if (!Array.isArray(data) || !data.length) {
    throw new Error('Не удалось удалить упражнение');
  }
  return data[0];
}

export async function reorderExercises(userId, exercises = []) {
  const results = await withTimeout(
    Promise.all(
      exercises.map((ex, idx) =>
        supabase
          .from('exercises')
          .update({ sort_order: idx })
          .eq('id', ex.id)
          .eq('user_id', userId)
          .select('id')
      )
    )
  );
  for (const res of results) {
    if (res.error) throw res.error;
    if (!Array.isArray(res.data) || !res.data.length) {
      throw new Error('Не удалось обновить порядок упражнений');
    }
  }
}

export async function resetExercisesDone(userId, exercises = []) {
  if (!exercises.length) return;
  const results = await withTimeout(
    Promise.all(
      exercises.map(ex => {
        const nextSets = (ex.sets_data || []).map(st => ({ ...st, done: false }));
        return supabase
          .from('exercises')
          .update({ sets_data: nextSets })
          .eq('id', ex.id)
          .eq('user_id', userId)
          .select('id');
      })
    )
  );
  for (const res of results) {
    if (res.error) throw res.error;
    if (!Array.isArray(res.data) || !res.data.length) {
      throw new Error('Не удалось сбросить отметки подходов');
    }
  }
}

// Безопасная замена программы: сначала вставляем новые записи, затем удаляем старые ID (с откатом при сбое)
export async function replaceProgramWithDefault(userId, oldDayIds = []) {
  const createdDayIds = [];
  const nextDays = [];

  try {
    for (let i = 0; i < DEFAULT_PROGRAM.length; i++) {
      const tpl = DEFAULT_PROGRAM[i];
      const { data: dayRow, error: dErr } = await withTimeout(
        supabase
          .from('workout_days')
          .insert({
            user_id: userId,
            title: tpl.title,
            focus: tpl.focus,
            sort_order: i
          })
          .select('*')
          .single()
      );
      if (dErr) throw dErr;
      createdDayIds.push(dayRow.id);

      const exPayload = tpl.exercises.map((ex, idx) => ({
        user_id: userId,
        day_id: dayRow.id,
        name: ex.name,
        muscle_group: ex.muscle_group,
        target_sets: ex.target_sets,
        target_reps: ex.target_reps,
        rest_sec: ex.rest_sec,
        sort_order: idx,
        sets_data: ex.sets_data.map(st => ({ ...st }))
      }));

      const { data: exRows, error: eErr } = await withTimeout(
        supabase.from('exercises').insert(exPayload).select('*')
      );
      if (eErr) throw eErr;

      nextDays.push({
        ...dayRow,
        exercises: normalizeExercisesList(exRows || [])
      });
    }

    const cleanOldIds = oldDayIds.filter(Boolean);
    if (cleanOldIds.length) {
      const { data: delData, error: delErr } = await withTimeout(
        supabase
          .from('workout_days')
          .delete()
          .in('id', cleanOldIds)
          .eq('user_id', userId)
          .select('id')
      );
      if (delErr) throw delErr;
      if (!Array.isArray(delData) || delData.length === 0) {
        throw new Error('Не удалось удалить прежние дни программы');
      }
    }

    return nextDays;
  } catch (err) {
    if (createdDayIds.length) {
      try {
        await supabase
          .from('workout_days')
          .delete()
          .in('id', createdDayIds)
          .eq('user_id', userId)
          .select('id');
      } catch (e) {}
    }
    throw err;
  }
}
