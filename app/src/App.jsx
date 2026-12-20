import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dumbbell, Settings, TrendingUp } from 'lucide-react';
import BottomSheet from './components/BottomSheet';
import Toast from './components/Toast';
import { supabase, translateAuthError, withTimeout } from './lib/supabase';
import WorkoutsPage from './pages/WorkoutsPage';
import { logAppActivity, recordAppVisit } from './services/analytics';
import {
  DEFAULT_REMINDER,
  checkAndFireLocalReminder,
  clearReminderLocalCache,
  fetchWorkoutReminder
} from './services/notifications';
import { fetchProgressLogs, syncWorkoutActivityLog } from './services/progress';
import { ensureServiceWorker, subscribeSwNavigate } from './services/sw';
import { fetchWorkouts } from './services/workouts';

const AuthPage = lazy(() => import('./pages/AuthPage'));
const ProgressPage = lazy(() => import('./pages/ProgressPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const Lightbox = lazy(() => import('./components/Lightbox'));

const VALID_TABS = new Set(['workouts', 'progress', 'settings']);
const AUTO_REST_KEY = 'fitlog_auto_rest_timer';

function getBootstrapCacheKey(userId) {
  return `fitlog_bootstrap_cache_v1_${userId}`;
}

function readBootstrapCache(userId) {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(getBootstrapCacheKey(userId));
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function writeBootstrapCache(userId, patch) {
  if (!userId || !patch) return;
  try {
    const prev = readBootstrapCache(userId) || {};
    localStorage.setItem(getBootstrapCacheKey(userId), JSON.stringify({ ...prev, ...patch }));
  } catch (e) {}
}

function removeBootstrapCache(userId) {
  if (!userId) return;
  try {
    localStorage.removeItem(getBootstrapCacheKey(userId));
  } catch (e) {}
}

function readInitialTab() {
  try {
    const hash = window.location.hash.replace(/^#\/?/, '').trim();
    if (VALID_TABS.has(hash)) return hash;
    const params = new URLSearchParams(window.location.search);
    const page = params.get('page') || '';
    if (VALID_TABS.has(page)) return page;
    if (page === 'profile') return 'settings';
  } catch (e) {}
  return 'workouts';
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [tab, setTab] = useState(readInitialTab);

  const [themeMode, setThemeMode] = useState(() => {
    try {
      const saved = localStorage.getItem('fitlog_theme');
      return saved === 'light' || saved === 'dark' || saved === 'auto' ? saved : 'auto';
    } catch (e) {
      return 'auto';
    }
  });

  const [autoRestTimer, setAutoRestTimer] = useState(() => {
    try {
      return localStorage.getItem(AUTO_REST_KEY) !== '0';
    } catch (e) {
      return true;
    }
  });

  // App Data
  const [days, setDays] = useState([]);
  const [activeDayId, setActiveDayId] = useState(null);
  const [workoutsLoaded, setWorkoutsLoaded] = useState(false);
  const [progressLogs, setProgressLogs] = useState([]);
  const [totalLogsCount, setTotalLogsCount] = useState(0);
  const [progressLoaded, setProgressLoaded] = useState(false);
  const [myBugs, setMyBugs] = useState([]);
  const [bugComments, setBugComments] = useState({});
  const [workoutReminder, setWorkoutReminder] = useState(DEFAULT_REMINDER);

  const activeUserIdRef = useRef(null);
  const bootstrappedUserIdRef = useRef(null);
  const activeDayIdRef = useRef(activeDayId);
  activeDayIdRef.current = activeDayId;
  const progressLogsRef = useRef(progressLogs);
  progressLogsRef.current = progressLogs;

  // Global UI overlays
  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef(null);
  const [lightboxState, setLightboxState] = useState({ images: [], index: 0 });
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryPass, setRecoveryPass] = useState('');
  const [recoverySaving, setRecoverySaving] = useState(false);
  const [dockHidden, setDockHidden] = useState(false);

  const showToast = useCallback(msg => {
    setToastMsg(String(msg || ''));
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 2800);
  }, []);

  useEffect(() => () => clearTimeout(toastTimerRef.current), []);

  const openLightbox = useCallback((images, index = 0) => {
    if (!Array.isArray(images) || !images.length) return;
    setLightboxState({ images, index });
  }, []);

  const handleToggleAutoRestTimer = useCallback(next => {
    const enabled = Boolean(next);
    setAutoRestTimer(enabled);
    try {
      localStorage.setItem(AUTO_REST_KEY, enabled ? '1' : '0');
    } catch (e) {}
  }, []);

  // Theme sync
  useEffect(() => {
    try {
      localStorage.setItem('fitlog_theme', themeMode);
    } catch (e) {}

    const apply = () => {
      const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      const isDark = themeMode === 'dark' || (themeMode === 'auto' && prefersDark);
      const bg = isDark ? '#000000' : '#f2f2f7';
      if (themeMode === 'light' || themeMode === 'dark') {
        document.documentElement.setAttribute('data-theme', themeMode);
      } else {
        document.documentElement.removeAttribute('data-theme');
      }
      document.documentElement.style.backgroundColor = bg;
      document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
      document.getElementById('themeColorMeta')?.setAttribute('content', bg);
    };

    apply();
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    mq?.addEventListener?.('change', apply);
    return () => mq?.removeEventListener?.('change', apply);
  }, [themeMode]);

  // Hash routing sync
  const navigateTab = useCallback(
    nextTab => {
      if (!VALID_TABS.has(nextTab)) return;
      setDockHidden(false);
      setTab(nextTab);
      try {
        window.location.hash = `#/${nextTab}`;
      } catch (e) {}
      if (user?.id) {
        logAppActivity(user.id, 'switch_page', nextTab);
      }
    },
    [user?.id]
  );

  // Auto-compact bottom dock on scroll down (stays compact at page bottom)
  useEffect(() => {
    if (!user) return;
    let lastY = window.scrollY || 0;
    let rafId = 0;

    const updateDock = () => {
      rafId = 0;
      const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const curY = Math.max(0, Math.min(window.scrollY || 0, maxY));
      const nearTop = curY <= 44;

      if (nearTop) {
        setDockHidden(false);
        lastY = curY;
        return;
      }

      const dy = curY - lastY;
      if (dy > 10 && curY > 72) {
        setDockHidden(true);
        lastY = curY;
      } else if (dy < -8) {
        setDockHidden(false);
        lastY = curY;
      }
    };

    const onScroll = () => {
      if (!rafId) rafId = requestAnimationFrame(updateDock);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [user, tab]);

  useEffect(() => {
    const onHashChange = () => {
      const h = window.location.hash.replace(/^#\/?/, '').trim();
      if (VALID_TABS.has(h)) setTab(h);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    ensureServiceWorker();
    return subscribeSwNavigate(data => {
      if (data?.page && VALID_TABS.has(data.page)) {
        navigateTab(data.page);
      }
    });
  }, [navigateTab]);

  const loadMyProfile = useCallback(async authUser => {
    if (!authUser?.id) return null;
    const { data, error } = await withTimeout(
      supabase.from('profiles').select('*').eq('id', authUser.id).maybeSingle()
    );
    if (!error && data) {
      setProfile(data);
      writeBootstrapCache(authUser.id, { profile: data });
      return data;
    }

    const fallbackName =
      authUser.user_metadata?.full_name ||
      authUser.user_metadata?.display_name ||
      authUser.email?.split('@')[0] ||
      'Атлет';

    let createdRes = await withTimeout(
      supabase
        .from('profiles')
        .upsert({
          id: authUser.id,
          email: authUser.email,
          full_name: fallbackName,
          display_name: fallbackName
        })
        .select('*')
        .maybeSingle()
    );
    if (createdRes.error && /column|schema/i.test(createdRes.error.message || '')) {
      createdRes = await withTimeout(
        supabase
          .from('profiles')
          .upsert({ id: authUser.id, display_name: fallbackName })
          .select('*')
          .maybeSingle()
      );
    }
    const created = createdRes.data || {
      id: authUser.id,
      email: authUser.email,
      full_name: fallbackName,
      display_name: fallbackName
    };
    setProfile(created);
    writeBootstrapCache(authUser.id, { profile: created });
    return created;
  }, []);

  const loadWorkoutsData = useCallback(async userId => {
    if (!userId) return;
    try {
      const nextDays = await fetchWorkouts(userId);
      setDays(nextDays);
      const curActive = activeDayIdRef.current;
      const nextActive =
        curActive && nextDays.some(d => d.id === curActive) ? curActive : nextDays[0]?.id || null;
      setActiveDayId(nextActive);
      writeBootstrapCache(userId, { days: nextDays, activeDayId: nextActive });
    } catch (err) {
      // keep cached view if offline
    } finally {
      setWorkoutsLoaded(true);
    }
  }, []);

  const loadProgressData = useCallback(async userId => {
    if (!userId) return;
    try {
      const { logs, totalCount } = await fetchProgressLogs(userId);
      setProgressLogs(logs);
      setTotalLogsCount(totalCount);
      writeBootstrapCache(userId, { progressLogs: logs, totalLogsCount: totalCount });
    } catch (err) {
      // keep cached view if offline
    } finally {
      setProgressLoaded(true);
    }
  }, []);

  const loadBugsData = useCallback(async userId => {
    if (!userId) return;
    try {
      let { data, error } = await supabase
        .from('bug_reports')
        .select('*, profiles(*)')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) {
        const fb = await supabase
          .from('bug_reports')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false });
        data = fb.data;
        error = fb.error;
      }
      if (error || !Array.isArray(data)) return;
      setMyBugs(data);

      if (data.length > 0) {
        const bugIds = data.map(b => b.id);
        let { data: comments, error: cErr } = await supabase
          .from('bug_comments')
          .select('*, profiles(*)')
          .in('bug_id', bugIds)
          .order('created_at', { ascending: true });
        if (cErr) {
          const cFb = await supabase
            .from('bug_comments')
            .select('*')
            .in('bug_id', bugIds)
            .order('created_at', { ascending: true });
          comments = cFb.data;
          cErr = cFb.error;
        }
        if (!cErr && Array.isArray(comments)) {
          const grouped = {};
          for (const c of comments) {
            if (!grouped[c.bug_id]) grouped[c.bug_id] = [];
            grouped[c.bug_id].push(c);
          }
          setBugComments(grouped);
        }
      } else {
        setBugComments({});
      }
    } catch (e) {}
  }, []);

  const loadReminderData = useCallback(async userId => {
    if (!userId) return;
    try {
      const next = await fetchWorkoutReminder(userId);
      if (activeUserIdRef.current !== userId) return;
      setWorkoutReminder(next);
      writeBootstrapCache(userId, { reminder: next });
    } catch (e) {}
  }, []);

  const handleReminderChange = useCallback(
    nextReminder => {
      setWorkoutReminder(nextReminder);
      if (user?.id) {
        writeBootstrapCache(user.id, { reminder: nextReminder });
      }
    },
    [user?.id]
  );

  // Auth listener with deduplicated SIGNED_IN & full state/cache reset on sign out / switch
  useEffect(() => {
    let active = true;

    const resetSessionState = (prevUid, clearCache = true) => {
      if (clearCache && prevUid) {
        removeBootstrapCache(prevUid);
        clearReminderLocalCache(prevUid);
      }
      setProfile(null);
      setDays([]);
      setActiveDayId(null);
      setWorkoutsLoaded(false);
      setProgressLogs([]);
      setTotalLogsCount(0);
      setProgressLoaded(false);
      setMyBugs([]);
      setBugComments({});
      setWorkoutReminder(DEFAULT_REMINDER);
      setLightboxState({ images: [], index: 0 });
      setRecoveryOpen(false);
    };

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!active) return;
      const u = session?.user || null;
      setUser(u);
      if (u) {
        activeUserIdRef.current = u.id;
        bootstrappedUserIdRef.current = u.id;
        const cached = readBootstrapCache(u.id);
        if (cached) {
          if (cached.profile) setProfile(cached.profile);
          if (Array.isArray(cached.days)) {
            setDays(cached.days);
            setActiveDayId(
              cached.activeDayId && cached.days.some(d => d.id === cached.activeDayId)
                ? cached.activeDayId
                : cached.days[0]?.id || null
            );
            setWorkoutsLoaded(true);
          }
          if (Array.isArray(cached.progressLogs)) {
            setProgressLogs(cached.progressLogs);
            setTotalLogsCount(
              typeof cached.totalLogsCount === 'number'
                ? cached.totalLogsCount
                : cached.progressLogs.length
            );
            setProgressLoaded(true);
          }
          if (cached.reminder) {
            setWorkoutReminder(cached.reminder);
          }
          setAuthReady(true);
        }

        await Promise.all([
          loadMyProfile(u),
          loadWorkoutsData(u.id),
          loadProgressData(u.id),
          loadReminderData(u.id)
        ]);
        if (!active) return;
        if (!cached) setAuthReady(true);

        loadBugsData(u.id);
        recordAppVisit(u.id);
      } else if (active) {
        activeUserIdRef.current = null;
        bootstrappedUserIdRef.current = null;
        setAuthReady(true);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryOpen(true);
      }
      const nextUser = session?.user || null;
      const prevUid = activeUserIdRef.current;

      if (!nextUser) {
        activeUserIdRef.current = null;
        bootstrappedUserIdRef.current = null;
        setUser(null);
        resetSessionState(prevUid, true);
        setAuthReady(true);
        return;
      }

      if (prevUid && prevUid !== nextUser.id) {
        resetSessionState(prevUid, true);
      }
      activeUserIdRef.current = nextUser.id;
      setUser(nextUser);

      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        if (event === 'SIGNED_IN' && bootstrappedUserIdRef.current === nextUser.id) {
          setAuthReady(true);
          return;
        }
        bootstrappedUserIdRef.current = nextUser.id;
        await Promise.all([
          loadMyProfile(nextUser),
          loadWorkoutsData(nextUser.id),
          loadProgressData(nextUser.id),
          loadReminderData(nextUser.id)
        ]);
        if (!active) return;
        setAuthReady(true);
        loadBugsData(nextUser.id);
        recordAppVisit(nextUser.id);
      } else {
        setAuthReady(true);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadMyProfile, loadWorkoutsData, loadProgressData, loadBugsData]);

  // Refresh data on resume
  useEffect(() => {
    if (!user?.id) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        recordAppVisit(user.id);
        loadWorkoutsData(user.id);
        loadProgressData(user.id);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [user?.id, loadWorkoutsData, loadProgressData]);

  const handleDaysChangeLocal = useCallback(
    nextDays => {
      setDays(nextDays);
      if (user?.id) {
        writeBootstrapCache(user.id, { days: nextDays });
      }
    },
    [user?.id]
  );

  useEffect(() => {
    if (!user?.id || !workoutReminder?.enabled) return undefined;
    checkAndFireLocalReminder(user.id, workoutReminder);
    const id = setInterval(() => {
      checkAndFireLocalReminder(user.id, workoutReminder);
    }, 60_000);
    return () => clearInterval(id);
  }, [user?.id, workoutReminder]);

  const handleSelectDay = useCallback(
    dayId => {
      setActiveDayId(dayId);
      if (user?.id) {
        writeBootstrapCache(user.id, { activeDayId: dayId });
      }
    },
    [user?.id]
  );

  const handleLogsChange = useCallback(
    (nextLogs, nextTotalCount) => {
      setProgressLogs(nextLogs);
      const safeCount = typeof nextTotalCount === 'number' ? nextTotalCount : nextLogs.length;
      setTotalLogsCount(safeCount);
      if (user?.id) {
        writeBootstrapCache(user.id, { progressLogs: nextLogs, totalLogsCount: safeCount });
      }
    },
    [user?.id]
  );

  const handleSyncProgress = useCallback(
    async stats => {
      if (!user?.id) return;
      try {
        const res = await syncWorkoutActivityLog(user.id, progressLogsRef.current, stats);
        if (!res?.row) return;
        const prev = progressLogsRef.current;
        const nextLogs =
          res.mode === 'update'
            ? prev.map(item => (item.id === res.row.id ? res.row : item))
            : [...prev, res.row];
        const nextTotal = res.mode === 'insert' ? totalLogsCount + 1 : totalLogsCount;
        handleLogsChange(nextLogs, nextTotal);
      } catch (e) {}
    },
    [user?.id, totalLogsCount, handleLogsChange]
  );

  const handleSaveRecoveryPass = async () => {
    if (recoveryPass.length < 6) {
      showToast('Пароль должен быть не короче 6 символов');
      return;
    }
    setRecoverySaving(true);
    try {
      const { error } = await withTimeout(supabase.auth.updateUser({ password: recoveryPass }));
      if (error) showToast(translateAuthError(error.message));
      else {
        setRecoveryOpen(false);
        setRecoveryPass('');
        showToast('Пароль обновлён');
      }
    } catch (err) {
      showToast(translateAuthError(err?.message || String(err)));
    } finally {
      setRecoverySaving(false);
    }
  };

  const tabs = useMemo(
    () => [
      { id: 'workouts', label: 'Тренировки', icon: Dumbbell },
      { id: 'progress', label: 'Прогресс', icon: TrendingUp },
      { id: 'settings', label: 'Настройки', icon: Settings }
    ],
    []
  );

  const activeTabIdx = Math.max(0, tabs.findIndex(t => t.id === tab));

  if (!authReady) {
    return (
      <div className="auth-wrap">
        <div className="stack" style={{ alignItems: 'center', gap: 14 }}>
          <img src="./icon.png" alt="FitLog" style={{ width: 64, height: 64, borderRadius: 16 }} />
          <div className="spinner" />
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="app-shell">
        {!user ? (
          <Suspense
            fallback={
              <div className="page-wrap" style={{ display: 'flex', justifyContent: 'center', paddingTop: 80 }}>
                <div className="spinner" />
              </div>
            }
          >
            <AuthPage onShowToast={showToast} />
          </Suspense>
        ) : (
          <>
            {tab === 'workouts' && (
              <WorkoutsPage
                currentUser={user}
                days={days}
                workoutsLoaded={workoutsLoaded}
                activeDayId={activeDayId}
                onSelectDay={handleSelectDay}
                onChangeDaysLocal={handleDaysChangeLocal}
                onSyncProgress={handleSyncProgress}
                onReloadWorkouts={() => loadWorkoutsData(user.id)}
                autoRestTimer={autoRestTimer}
                onShowToast={showToast}
              />
            )}

            <Suspense
              fallback={
                <div className="page-wrap" style={{ display: 'flex', justifyContent: 'center', paddingTop: 80 }}>
                  <div className="spinner" />
                </div>
              }
            >
              {tab === 'progress' && (
                <ProgressPage
                  currentUser={user}
                  days={days}
                  logs={progressLogs}
                  totalLogsCount={totalLogsCount}
                  progressLoaded={progressLoaded}
                  onLogsChange={handleLogsChange}
                  onOpenLightbox={openLightbox}
                  onShowToast={showToast}
                />
              )}

              {tab === 'settings' && (
                <SettingsPage
                  currentUser={user}
                  currentProfile={profile}
                  days={days}
                  themeMode={themeMode}
                  onChangeTheme={setThemeMode}
                  autoRestTimer={autoRestTimer}
                  onToggleAutoRestTimer={handleToggleAutoRestTimer}
                  workoutReminder={workoutReminder}
                  onChangeWorkoutReminder={handleReminderChange}
                  myBugs={myBugs}
                  bugComments={bugComments}
                  onChangeDaysLocal={handleDaysChangeLocal}
                  onSelectDay={handleSelectDay}
                  onReloadProfile={() => loadMyProfile(user)}
                  onReloadWorkouts={() => loadWorkoutsData(user.id)}
                  onReloadBugs={() => loadBugsData(user.id)}
                  onShowToast={showToast}
                  onOpenLightbox={openLightbox}
                />
              )}
            </Suspense>
          </>
        )}
      </div>

      {/* Floating Glass Bottom Dock */}
      {user && (
        <nav className={`dock-wrap ${dockHidden ? 'dock-hidden' : ''}`} aria-label="Навигация">
          <div className="dock" style={{ '--tabs': tabs.length, '--active-idx': activeTabIdx }}>
            <div className="dock-pill" />
            {tabs.map(t => {
              const IconComp = t.icon;
              const active = t.id === tab;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`dock-item ${active ? 'active' : ''}`}
                  onClick={() => navigateTab(t.id)}
                >
                  <IconComp size={21} strokeWidth={active ? 2.3 : 1.9} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Password Recovery Sheet */}
      <BottomSheet
        open={recoveryOpen}
        onClose={() => setRecoveryOpen(false)}
        title="Новый пароль"
        rightExtra={
          <button
            type="button"
            className="sheet-save-btn"
            onClick={handleSaveRecoveryPass}
            disabled={recoverySaving}
          >
            {recoverySaving ? '...' : 'Сохранить'}
          </button>
        }
      >
        <div className="field">
          <label>Введите новый пароль</label>
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            placeholder="Минимум 6 символов"
            value={recoveryPass}
            onChange={e => setRecoveryPass(e.target.value)}
          />
        </div>
      </BottomSheet>

      <Toast message={toastMsg} />

      {lightboxState.images.length > 0 && (
        <Suspense fallback={null}>
          <Lightbox
            images={lightboxState.images}
            index={lightboxState.index}
            onChangeIndex={index => setLightboxState(prev => ({ ...prev, index }))}
            onClose={() => setLightboxState({ images: [], index: 0 })}
          />
        </Suspense>
      )}
    </>
  );
}
