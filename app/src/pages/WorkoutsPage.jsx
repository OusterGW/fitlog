import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpFromLine,
  BicepsFlexed,
  Check,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  Flame,
  Footprints,
  HeartPulse,
  Minus,
  Mountain,
  Pencil,
  Plus,
  RotateCcw,
  Shield,
  Timer,
  Trash2,
  Zap
} from 'lucide-react';
import BottomSheet from '../components/BottomSheet';
import {
  MUSCLE_GROUPS,
  computeWorkoutStats,
  getDayCompletion
} from '../lib/supabase';
import {
  createExercise,
  createWorkoutDay,
  deleteExercise,
  deleteWorkoutDay,
  reorderExercises,
  resetExercisesDone,
  updateExercise,
  updateWorkoutDay
} from '../services/workouts';

function formatTimer(sec) {
  const safe = Math.max(0, Math.ceil(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getMuscleBadgeTone(group) {
  if (group === 'Спина' || group === 'Бицепс' || group === 'Трицепс') return 'blue';
  if (group === 'Грудь' || group === 'Плечи') return 'orange';
  if (group === 'Пресс' || group === 'Выносливость') return 'green';
  if (group === 'Ноги') return 'purple';
  return 'gray';
}

const MUSCLE_ICONS = {
  'Спина': ArrowUpFromLine,
  'Грудь': Shield,
  'Плечи': Mountain,
  'Ноги': Footprints,
  'Бицепс': BicepsFlexed,
  'Трицепс': Zap,
  'Пресс': Flame,
  'Выносливость': HeartPulse
};

function getMuscleIcon(group) {
  return MUSCLE_ICONS[group] || Dumbbell;
}

export default function WorkoutsPage({
  currentUser,
  days,
  workoutsLoaded,
  activeDayId,
  onSelectDay,
  onChangeDaysLocal,
  onSyncProgress,
  onReloadWorkouts,
  autoRestTimer = true,
  onShowToast
}) {
  const [editMode, setEditMode] = useState(false);
  const [slideDir, setSlideDir] = useState(0);
  const [animSeq, setAnimSeq] = useState(0);

  // Rest timer (wall-clock anchored for iOS background accuracy)
  const [timerLeft, setTimerLeft] = useState(0);
  const timerEndAtRef = useRef(0);
  const timerIntervalRef = useRef(null);

  // Exercise sheet state
  const [exSheetOpen, setExSheetOpen] = useState(false);
  const [editingEx, setEditingEx] = useState(null);
  const [exName, setExName] = useState('');
  const [exGroup, setExGroup] = useState('Спина');
  const [exSets, setExSets] = useState('3');
  const [exReps, setExReps] = useState('8-12');
  const [exRest, setExRest] = useState('90');
  const [savingEx, setSavingEx] = useState(false);
  const [deletingEx, setDeletingEx] = useState(false);

  // Day sheet state
  const [daySheetOpen, setDaySheetOpen] = useState(false);
  const [editingDay, setEditingDay] = useState(null);
  const [dayTitle, setDayTitle] = useState('');
  const [dayFocus, setDayFocus] = useState('');
  const [savingDay, setSavingDay] = useState(false);
  const [deletingDay, setDeletingDay] = useState(false);
  const [resettingDay, setResettingDay] = useState(false);

  // Debounced per-exercise set save timers & latest refs
  const saveTimersRef = useRef(new Map());
  const daysRef = useRef(days);
  daysRef.current = days;
  const reorderInFlightRef = useRef(false);

  const activeDayIdx = useMemo(() => {
    if (!days.length) return 0;
    const idx = days.findIndex(d => d.id === activeDayId);
    return idx >= 0 ? idx : 0;
  }, [days, activeDayId]);

  const activeDay = days[activeDayIdx] || null;
  const dayComp = useMemo(() => getDayCompletion(activeDay), [activeDay]);

  const clearRestTimer = useCallback(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    timerEndAtRef.current = 0;
    setTimerLeft(0);
  }, []);

  const startRestTimer = useCallback(
    seconds => {
      const sec = Math.max(5, Math.round(Number(seconds) || 90));
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      timerEndAtRef.current = Date.now() + sec * 1000;
      setTimerLeft(sec);
      timerIntervalRef.current = setInterval(() => {
        const remaining = Math.ceil((timerEndAtRef.current - Date.now()) / 1000);
        if (remaining <= 0) {
          clearInterval(timerIntervalRef.current);
          timerIntervalRef.current = null;
          timerEndAtRef.current = 0;
          setTimerLeft(0);
          onShowToast?.('Отдых завершён — следующий подход');
          return;
        }
        setTimerLeft(remaining);
      }, 250);
    },
    [onShowToast]
  );

  const extendRestTimer = useCallback(extraSec => {
    if (!timerEndAtRef.current) return;
    timerEndAtRef.current += extraSec * 1000;
    const remaining = Math.max(0, Math.ceil((timerEndAtRef.current - Date.now()) / 1000));
    setTimerLeft(remaining);
  }, []);

  useEffect(
    () => () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      for (const t of saveTimersRef.current.values()) clearTimeout(t);
      saveTimersRef.current.clear();
    },
    []
  );

  const handleSelectDay = day => {
    if (!day || day.id === activeDay?.id) return;
    const nextIdx = days.findIndex(d => d.id === day.id);
    setSlideDir(nextIdx >= activeDayIdx ? 1 : -1);
    setAnimSeq(s => s + 1);
    onSelectDay?.(day.id);
  };

  const persistExerciseSets = useCallback(
    async (exId, nextSets, prevDaysSnapshot, syncAutoProgress) => {
      if (!currentUser?.id) return;
      try {
        await updateExercise(currentUser.id, exId, { sets_data: nextSets });
        if (syncAutoProgress) {
          onSyncProgress?.(computeWorkoutStats(daysRef.current));
        }
      } catch (err) {
        onChangeDaysLocal?.(prevDaysSnapshot);
        onShowToast?.('Не удалось сохранить подход: ' + (err?.message || 'ошибка сети'));
      }
    },
    [currentUser?.id, onChangeDaysLocal, onShowToast, onSyncProgress]
  );

  const mutateExerciseSet = (ex, setIdx, updater, { immediate = false, syncAutoProgress = false } = {}) => {
    if (!activeDay) return;
    const prevDays = daysRef.current;
    const currentSets = Array.isArray(ex.sets_data) ? ex.sets_data : [];
    const target = currentSets[setIdx];
    if (!target) return;

    const updatedSet = updater(target);
    const nextSets = currentSets.map((s, idx) => (idx === setIdx ? updatedSet : s));

    const nextDays = prevDays.map(d =>
      d.id !== activeDay.id
        ? d
        : {
            ...d,
            exercises: d.exercises.map(item =>
              item.id === ex.id ? { ...item, sets_data: nextSets } : item
            )
          }
    );

    onChangeDaysLocal?.(nextDays);

    const pending = saveTimersRef.current.get(ex.id);
    if (pending) {
      clearTimeout(pending);
      saveTimersRef.current.delete(ex.id);
    }

    if (immediate) {
      persistExerciseSets(ex.id, nextSets, prevDays, syncAutoProgress);
    } else {
      const t = setTimeout(() => {
        saveTimersRef.current.delete(ex.id);
        persistExerciseSets(ex.id, nextSets, prevDays, syncAutoProgress);
      }, 450);
      saveTimersRef.current.set(ex.id, t);
    }
  };

  const handleStepValue = (ex, setIdx, field, delta) => {
    mutateExerciseSet(ex, setIdx, st => {
      const cur = parseFloat(st[field]) || 0;
      const next = Math.max(0, Math.round((cur + delta) * 10) / 10);
      return { ...st, [field]: next };
    });
  };

  const handleInputValue = (ex, setIdx, field, rawValue) => {
    const cleaned = rawValue === '' ? 0 : parseFloat(rawValue);
    const val = Number.isFinite(cleaned) && cleaned >= 0 ? Math.round(cleaned * 10) / 10 : 0;
    mutateExerciseSet(ex, setIdx, st => ({ ...st, [field]: val }));
  };

  const handleToggleSetDone = (ex, setIdx) => {
    const cur = ex.sets_data?.[setIdx];
    if (!cur) return;
    const nextDone = !cur.done;
    if (nextDone && autoRestTimer) {
      startRestTimer(ex.rest_sec || 90);
    }
    mutateExerciseSet(ex, setIdx, st => ({ ...st, done: nextDone }), {
      immediate: true,
      syncAutoProgress: true
    });
  };

  const handleMoveExercise = async (exId, dir) => {
    if (!activeDay || reorderInFlightRef.current || !currentUser?.id) return;
    const list = activeDay.exercises || [];
    const idx = list.findIndex(e => e.id === exId);
    const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= list.length) return;

    const prevDays = daysRef.current;
    const reordered = [...list];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, moved);
    const normalized = reordered.map((item, i) => ({ ...item, sort_order: i }));

    const nextDays = prevDays.map(d =>
      d.id === activeDay.id ? { ...d, exercises: normalized } : d
    );
    onChangeDaysLocal?.(nextDays);

    reorderInFlightRef.current = true;
    try {
      await reorderExercises(currentUser.id, normalized);
    } catch (err) {
      onChangeDaysLocal?.(prevDays);
      onShowToast?.('Ошибка сортировки: ' + (err?.message || 'попробуйте снова'));
    } finally {
      reorderInFlightRef.current = false;
    }
  };

  const handleResetActiveDayChecks = async () => {
    if (!activeDay || resettingDay || !currentUser?.id) return;
    const exList = activeDay.exercises || [];
    if (!exList.length) return;

    const prevDays = daysRef.current;
    const nextDays = prevDays.map(d =>
      d.id !== activeDay.id
        ? d
        : {
            ...d,
            exercises: d.exercises.map(ex => ({
              ...ex,
              sets_data: (ex.sets_data || []).map(st => ({ ...st, done: false }))
            }))
          }
    );
    onChangeDaysLocal?.(nextDays);
    setResettingDay(true);
    try {
      await resetExercisesDone(currentUser.id, exList);
      onShowToast?.('Отметки дня сброшены');
    } catch (err) {
      onChangeDaysLocal?.(prevDays);
      onShowToast?.('Ошибка сброса: ' + (err?.message || 'попробуйте снова'));
    } finally {
      setResettingDay(false);
    }
  };

  // Exercise Modal handlers
  const openAddExercise = () => {
    if (!activeDay) {
      openAddDay();
      return;
    }
    setEditingEx(null);
    setExName('');
    setExGroup('Спина');
    setExSets('3');
    setExReps('8-12');
    setExRest('90');
    setExSheetOpen(true);
  };

  const openEditExercise = ex => {
    setEditingEx(ex);
    setExName(ex.name || '');
    setExGroup(ex.muscle_group || 'Спина');
    setExSets(String(ex.target_sets || ex.sets_data?.length || 3));
    setExReps(ex.target_reps || '8-12');
    setExRest(String(ex.rest_sec || 90));
    setExSheetOpen(true);
  };

  const handleSaveExercise = async e => {
    e?.preventDefault?.();
    if (savingEx || !activeDay || !currentUser?.id) return;
    const cleanName = exName.trim();
    if (!cleanName) {
      onShowToast?.('Введите название упражнения');
      return;
    }

    const setsCount = Math.min(10, Math.max(1, parseInt(exSets, 10) || 3));
    const repsText = exReps.trim() || '8-12';
    const restSec = Math.min(300, Math.max(15, parseInt(exRest, 10) || 90));

    setSavingEx(true);
    try {
      if (editingEx) {
        const nextSets = (editingEx.sets_data || []).map(st => ({ ...st }));
        while (nextSets.length < setsCount) {
          const last = nextSets[nextSets.length - 1] || { weight: 0, reps: 10, done: false };
          nextSets.push({ weight: last.weight, reps: last.reps, done: false });
        }
        const trimmedSets = nextSets.slice(0, setsCount);
        const patch = {
          name: cleanName,
          muscle_group: exGroup,
          target_sets: setsCount,
          target_reps: repsText,
          rest_sec: restSec,
          sets_data: trimmedSets
        };
        await updateExercise(currentUser.id, editingEx.id, patch);

        const nextDays = daysRef.current.map(d =>
          d.id !== activeDay.id
            ? d
            : {
                ...d,
                exercises: d.exercises.map(item =>
                  item.id === editingEx.id ? { ...item, ...patch } : item
                )
              }
        );
        onChangeDaysLocal?.(nextDays);
        setExSheetOpen(false);
        onShowToast?.('Упражнение обновлено');
      } else {
        const initialSets = Array.from({ length: setsCount }, () => ({
          weight: 0,
          reps: 10,
          done: false
        }));
        const created = await createExercise(currentUser.id, {
          day_id: activeDay.id,
          name: cleanName,
          muscle_group: exGroup,
          target_sets: setsCount,
          target_reps: repsText,
          rest_sec: restSec,
          sort_order: activeDay.exercises?.length || 0,
          sets_data: initialSets
        });

        const nextDays = daysRef.current.map(d =>
          d.id === activeDay.id ? { ...d, exercises: [...(d.exercises || []), created] } : d
        );
        onChangeDaysLocal?.(nextDays);
        setExSheetOpen(false);
        onShowToast?.('Упражнение добавлено');
      }
    } catch (err) {
      onShowToast?.('Ошибка: ' + (err?.message || 'не удалось сохранить'));
    } finally {
      setSavingEx(false);
    }
  };

  const handleDeleteExercise = async () => {
    if (!editingEx || deletingEx || !activeDay || !currentUser?.id) return;
    setDeletingEx(true);
    try {
      await deleteExercise(currentUser.id, editingEx.id);
      const nextDays = daysRef.current.map(d =>
        d.id !== activeDay.id
          ? d
          : { ...d, exercises: d.exercises.filter(item => item.id !== editingEx.id) }
      );
      onChangeDaysLocal?.(nextDays);
      setExSheetOpen(false);
      onShowToast?.('Упражнение удалено');
    } catch (err) {
      onShowToast?.('Ошибка удаления: ' + (err?.message || 'попробуйте снова'));
    } finally {
      setDeletingEx(false);
    }
  };

  // Day Modal handlers
  const openAddDay = () => {
    setEditingDay(null);
    setDayTitle('');
    setDayFocus('');
    setDaySheetOpen(true);
  };

  const openEditDay = () => {
    if (!activeDay) return;
    setEditingDay(activeDay);
    setDayTitle(activeDay.title || '');
    setDayFocus(activeDay.focus || '');
    setDaySheetOpen(true);
  };

  const handleSaveDay = async e => {
    e?.preventDefault?.();
    if (savingDay || !currentUser?.id) return;
    const cleanTitle = dayTitle.trim();
    const cleanFocus = dayFocus.trim();
    if (!cleanTitle) {
      onShowToast?.('Укажите короткое название дня');
      return;
    }

    setSavingDay(true);
    try {
      if (editingDay) {
        await updateWorkoutDay(currentUser.id, editingDay.id, {
          title: cleanTitle,
          focus: cleanFocus
        });
        const nextDays = daysRef.current.map(d =>
          d.id === editingDay.id ? { ...d, title: cleanTitle, focus: cleanFocus } : d
        );
        onChangeDaysLocal?.(nextDays);
        setDaySheetOpen(false);
        onShowToast?.('День обновлён');
      } else {
        const created = await createWorkoutDay(currentUser.id, {
          title: cleanTitle,
          focus: cleanFocus,
          sort_order: daysRef.current.length
        });
        const nextDays = [...daysRef.current, created];
        onChangeDaysLocal?.(nextDays);
        onSelectDay?.(created.id);
        setDaySheetOpen(false);
        onShowToast?.('День добавлен');
      }
    } catch (err) {
      onShowToast?.('Ошибка: ' + (err?.message || 'не удалось сохранить день'));
    } finally {
      setSavingDay(false);
    }
  };

  const handleDeleteDay = async () => {
    const targetDay = editingDay || activeDay;
    if (!targetDay || deletingDay || !currentUser?.id) return;
    if (daysRef.current.length <= 1) {
      onShowToast?.('В программе должен остаться минимум один день');
      return;
    }
    setDeletingDay(true);
    try {
      await deleteWorkoutDay(currentUser.id, targetDay.id);
      const remaining = daysRef.current.filter(d => d.id !== targetDay.id);
      onChangeDaysLocal?.(remaining);
      onSelectDay?.(remaining[0]?.id || null);
      setDaySheetOpen(false);
      onShowToast?.('День удалён');
    } catch (err) {
      onShowToast?.('Ошибка удаления: ' + (err?.message || 'попробуйте снова'));
      await onReloadWorkouts?.();
    } finally {
      setDeletingDay(false);
    }
  };

  const eyebrowText = activeDay
    ? activeDay.focus || `День ${activeDayIdx + 1} из ${days.length}`
    : 'Программа тренировок';

  return (
    <div className="page-wrap">
      <div className="page-header">
        <div className="page-title-block">
          <div
            key={`${activeDay?.id || 'none'}_${animSeq}`}
            className="page-eyebrow page-eyebrow-anim"
            style={{ '--eyebrow-dir': slideDir || 1 }}
          >
            {eyebrowText}
          </div>
          <h1 className="page-title">Тренировки</h1>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className={`icon-pill-btn ${editMode ? 'active' : ''}`}
            onClick={() => setEditMode(v => !v)}
            aria-label={editMode ? 'Завершить редактирование' : 'Редактировать программу'}
          >
            <Pencil size={16} strokeWidth={2.1} />
          </button>
          <button
            type="button"
            className="icon-pill-btn active"
            onClick={openAddExercise}
            aria-label="Добавить упражнение"
          >
            <Plus size={18} strokeWidth={2.4} />
          </button>
        </div>
      </div>

      {/* Days Selector */}
      {days.length > 0 && days.length <= 6 && (
        <div className="days-bar" style={{ '--cols': days.length }}>
          <div className="days-bar-slider" style={{ '--idx': activeDayIdx }} />
          {days.map(d => (
            <button
              key={d.id}
              type="button"
              className={`days-bar-btn ${d.id === activeDay?.id ? 'active' : ''}`}
              onClick={() => handleSelectDay(d)}
            >
              {d.title}
            </button>
          ))}
        </div>
      )}

      {days.length > 6 && (
        <div className="days-scroll">
          {days.map(d => (
            <button
              key={d.id}
              type="button"
              className={`days-scroll-btn ${d.id === activeDay?.id ? 'active' : ''}`}
              onClick={() => handleSelectDay(d)}
            >
              {d.title}
            </button>
          ))}
        </div>
      )}

      {/* Smooth Accordion Edit Toolbar */}
      <div className={`expand-wrap has-mb ${editMode ? 'is-open' : ''}`}>
        <div className="expand-inner">
          <div className="edit-toolbar">
            <button type="button" className="btn sm accent-soft" onClick={openAddDay}>
              <Plus size={15} />
              <span>День</span>
            </button>
            {activeDay && (
              <>
                <button type="button" className="btn sm soft" onClick={openEditDay}>
                  <Pencil size={14} />
                  <span>Изменить день</span>
                </button>
                <button
                  type="button"
                  className="btn sm soft"
                  onClick={handleResetActiveDayChecks}
                  disabled={resettingDay || dayComp.done === 0}
                >
                  <RotateCcw size={14} />
                  <span>{resettingDay ? 'Сброс...' : 'Сбросить галочки'}</span>
                </button>
                {days.length > 1 && (
                  <button
                    type="button"
                    className="btn sm danger-soft"
                    onClick={openEditDay}
                  >
                    <Trash2 size={14} />
                    <span>Удалить день</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Content */}
      {!workoutsLoaded ? (
        <div className="cards-stack">
          <div className="skeleton-block" style={{ height: 74 }} />
          <div className="skeleton-block" style={{ height: 78 }} />
          <div className="skeleton-block" style={{ height: 220 }} />
          <div className="skeleton-block" style={{ height: 220 }} />
        </div>
      ) : (
        <div
          key={`day_${activeDay?.id || 'empty'}_${animSeq}`}
          className={`cards-stack ${slideDir > 0 ? 'day-slide-next' : slideDir < 0 ? 'day-slide-prev' : ''}`}
        >
          {/* Day Progress Summary */}
          {activeDay && (
            <div className="fit-card">
              <div className="summary-top">
                <div className="summary-title">{activeDay.focus || activeDay.title}</div>
                <div className="summary-meta">
                  {dayComp.volumeKg > 0 && <span className="badge blue">{dayComp.volumeKg} кг</span>}
                  <span>
                    {dayComp.done} / {dayComp.total}
                  </span>
                </div>
              </div>
              <div className="progress-track">
                <div
                  className={`progress-fill ${dayComp.total > 0 && dayComp.pct === 100 ? 'is-complete' : ''}`}
                  style={{ width: `${dayComp.pct}%` }}
                />
              </div>
            </div>
          )}

          {/* Rest Timer */}
          <div className="fit-card">
            <div className="timer-row">
              <div className="timer-left">
                <div className="timer-icon-box">
                  <Timer size={18} strokeWidth={2.1} />
                </div>
                <div>
                  <div className="timer-label">Таймер отдыха</div>
                  <div className="timer-readout">{formatTimer(timerLeft)}</div>
                </div>
              </div>
              <div className="timer-presets">
                <button type="button" className="timer-pill" onClick={() => startRestTimer(60)}>
                  60с
                </button>
                <button type="button" className="timer-pill" onClick={() => startRestTimer(90)}>
                  90с
                </button>
                <button type="button" className="timer-pill" onClick={() => startRestTimer(120)}>
                  2м
                </button>
                {timerLeft > 0 && (
                  <>
                    <button type="button" className="timer-pill accent" onClick={() => extendRestTimer(15)}>
                      +15с
                    </button>
                    <button type="button" className="timer-pill danger" onClick={clearRestTimer}>
                      Сброс
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Exercises */}
          {!activeDay || (activeDay.exercises || []).length === 0 ? (
            <div className="empty-state">
              <Dumbbell size={28} color="var(--muted)" style={{ marginBottom: 8 }} />
              <div style={{ fontWeight: 600, color: 'var(--text)', marginBottom: 4 }}>
                Упражнений пока нет
              </div>
              <div style={{ fontSize: 14, marginBottom: 14 }}>
                Добавьте первое упражнение в этот тренировочный день
              </div>
              <button type="button" className="btn sm" onClick={openAddExercise}>
                <Plus size={15} />
                <span>Добавить упражнение</span>
              </button>
            </div>
          ) : (
            activeDay.exercises.map((ex, exIdx) => {
              const sets = Array.isArray(ex.sets_data) ? ex.sets_data : [];
              const MuscleIcon = getMuscleIcon(ex.muscle_group);

              return (
                <article
                  key={ex.id}
                  className="fit-card is-entering"
                  style={{ '--enter-delay': `${Math.min(exIdx * 40, 200)}ms` }}
                >
                  <div className="exercise-head">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <h3 className="exercise-title">{ex.name}</h3>
                      <div className="exercise-meta">
                        <span className={`badge ${getMuscleBadgeTone(ex.muscle_group)}`}>
                          <MuscleIcon size={12} strokeWidth={2.2} aria-hidden="true" />
                          <span>{ex.muscle_group}</span>
                        </span>
                        <span>
                          {ex.target_sets} × {ex.target_reps}
                        </span>
                        <span>· отдых {ex.rest_sec || 90}с</span>
                      </div>
                    </div>
                    <div className="exercise-actions">
                      <div className={`inline-expand ${editMode && exIdx > 0 ? 'is-open' : ''}`}>
                        <button
                          type="button"
                          className="mini-circle-btn"
                          onClick={() => handleMoveExercise(ex.id, 'up')}
                          aria-label="Переместить вверх"
                        >
                          <ChevronUp size={16} />
                        </button>
                      </div>
                      <div
                        className={`inline-expand ${editMode && exIdx < activeDay.exercises.length - 1 ? 'is-open' : ''}`}
                      >
                        <button
                          type="button"
                          className="mini-circle-btn"
                          onClick={() => handleMoveExercise(ex.id, 'down')}
                          aria-label="Переместить вниз"
                        >
                          <ChevronDown size={16} />
                        </button>
                      </div>
                      <button
                        type="button"
                        className="mini-circle-btn"
                        onClick={() => openEditExercise(ex)}
                        aria-label="Редактировать упражнение"
                      >
                        <Pencil size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="set-grid-head">
                    <span>#</span>
                    <span>Вес, кг</span>
                    <span>Повторы</span>
                    <span>✓</span>
                  </div>

                  <div className="sets-list">
                    {sets.map((st, sIdx) => (
                      <div key={sIdx} className="set-row">
                        <span className="set-num">{sIdx + 1}</span>
                        <div className="stepper">
                          <button
                            type="button"
                            className="stepper-btn"
                            onClick={() => handleStepValue(ex, sIdx, 'weight', -0.5)}
                            aria-label="Уменьшить вес"
                          >
                            <Minus size={14} strokeWidth={2.3} />
                          </button>
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            inputMode="decimal"
                            className="stepper-input"
                            value={st?.weight ?? 0}
                            onChange={e => handleInputValue(ex, sIdx, 'weight', e.target.value)}
                            aria-label="Вес кг"
                          />
                          <button
                            type="button"
                            className="stepper-btn"
                            onClick={() => handleStepValue(ex, sIdx, 'weight', 0.5)}
                            aria-label="Увеличить вес"
                          >
                            <Plus size={14} strokeWidth={2.3} />
                          </button>
                        </div>
                        <div className="stepper">
                          <button
                            type="button"
                            className="stepper-btn"
                            onClick={() => handleStepValue(ex, sIdx, 'reps', -1)}
                            aria-label="Уменьшить повторения"
                          >
                            <Minus size={14} strokeWidth={2.3} />
                          </button>
                          <input
                            type="number"
                            step="1"
                            min="0"
                            inputMode="numeric"
                            className="stepper-input"
                            value={st?.reps ?? 10}
                            onChange={e => handleInputValue(ex, sIdx, 'reps', e.target.value)}
                            aria-label="Повторения"
                          />
                          <button
                            type="button"
                            className="stepper-btn"
                            onClick={() => handleStepValue(ex, sIdx, 'reps', 1)}
                            aria-label="Увеличить повторения"
                          >
                            <Plus size={14} strokeWidth={2.3} />
                          </button>
                        </div>
                        <button
                          type="button"
                          className={`set-check ${st?.done ? 'done' : ''}`}
                          onClick={() => handleToggleSetDone(ex, sIdx)}
                          aria-label={st?.done ? 'Снять отметку подхода' : 'Отметить подход выполненным'}
                        >
                          <Check size={16} strokeWidth={2.6} />
                        </button>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Exercise Add / Edit Sheet */}
      <BottomSheet
        open={exSheetOpen}
        onClose={() => setExSheetOpen(false)}
        title={editingEx ? 'Упражнение' : 'Новое упражнение'}
        rightExtra={
          <button
            type="button"
            className="sheet-save-btn"
            onClick={handleSaveExercise}
            disabled={savingEx || deletingEx}
          >
            {savingEx ? '...' : 'Сохранить'}
          </button>
        }
      >
        <form className="stack" onSubmit={handleSaveExercise}>
          <div className="field">
            <label>Название упражнения</label>
            <input
              className="input"
              type="text"
              placeholder="Подтягивания широким хватом"
              value={exName}
              onChange={e => setExName(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label>Группа мышц</label>
            <select
              className="select"
              value={exGroup}
              onChange={e => setExGroup(e.target.value)}
            >
              {MUSCLE_GROUPS.map(g => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div className="field-row">
            <div className="field">
              <label>Подходы</label>
              <input
                className="input"
                type="number"
                min="1"
                max="10"
                value={exSets}
                onChange={e => setExSets(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Повторы (цель)</label>
              <input
                className="input"
                type="text"
                placeholder="8-12"
                value={exReps}
                onChange={e => setExReps(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="field">
            <label>Отдых между подходами (сек)</label>
            <input
              className="input"
              type="number"
              min="15"
              max="300"
              step="15"
              value={exRest}
              onChange={e => setExRest(e.target.value)}
              required
            />
          </div>

          {editingEx && (
            <button
              type="button"
              className="btn danger-soft"
              style={{ marginTop: 4 }}
              onClick={handleDeleteExercise}
              disabled={deletingEx || savingEx}
            >
              <Trash2 size={16} />
              <span>{deletingEx ? 'Удаление...' : 'Удалить упражнение'}</span>
            </button>
          )}
        </form>
      </BottomSheet>

      {/* Day Add / Edit Sheet */}
      <BottomSheet
        open={daySheetOpen}
        onClose={() => setDaySheetOpen(false)}
        title={editingDay ? 'Редактировать день' : 'Новый день'}
        rightExtra={
          <button
            type="button"
            className="sheet-save-btn"
            onClick={handleSaveDay}
            disabled={savingDay || deletingDay}
          >
            {savingDay ? '...' : 'Сохранить'}
          </button>
        }
      >
        <form className="stack" onSubmit={handleSaveDay}>
          <div className="field">
            <label>День (коротко)</label>
            <input
              className="input"
              type="text"
              placeholder="Например, Вс"
              maxLength={12}
              value={dayTitle}
              onChange={e => setDayTitle(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>Фокус тренировки</label>
            <input
              className="input"
              type="text"
              placeholder="Например, Спина и бицепс"
              value={dayFocus}
              onChange={e => setDayFocus(e.target.value)}
            />
          </div>
          {editingDay && days.length > 1 && (
            <button
              type="button"
              className="btn danger-soft"
              style={{ marginTop: 4 }}
              onClick={handleDeleteDay}
              disabled={deletingDay || savingDay}
            >
              <Trash2 size={16} />
              <span>{deletingDay ? 'Удаление...' : 'Удалить день и его упражнения'}</span>
            </button>
          )}
        </form>
      </BottomSheet>
    </div>
  );
}
