import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Bug,
  Camera,
  ChevronRight,
  Crop,
  ExternalLink,
  ImagePlus,
  Info,
  LogOut,
  RefreshCw,
  RotateCcw,
  Send,
  Timer,
  Trash2,
  X
} from 'lucide-react';
import Avatar from '../components/Avatar';
import BottomSheet from '../components/BottomSheet';
import ImageCropModal from '../components/ImageCropModal';
import IosSwitch from '../components/IosSwitch';
import {
  APP_VERSION,
  AVATAR_COLORS,
  MAX_UPLOAD_BYTES,
  isSafeHttpUrl,
  pickAvatarColor,
  safeFullName,
  saveLocalAvatarColor,
  supabase,
  withTimeout
} from '../lib/supabase';
import { isIosDevice, logAppActivity } from '../services/analytics';
import {
  DEFAULT_REMINDER,
  WEEKDAYS,
  detectTimezone,
  formatReminderSummary,
  getActivePushSubscription,
  getNotificationCapabilities,
  saveWorkoutReminder,
  sendTestNotification,
  subscribePush,
  unsubscribePush
} from '../services/notifications';
import {
  AVATARS_BUCKET,
  BUG_MEDIA_BUCKET,
  compressImage,
  removeKnownMediaUrls,
  removeStoragePaths,
  uploadStorageFile
} from '../services/storage';
import { replaceProgramWithDefault, resetExercisesDone } from '../services/workouts';

const BUG_STATUS_META = {
  pending: { label: 'Новое', badge: 'orange' },
  in_progress: { label: 'В работе', badge: 'blue' },
  resolved: { label: 'Исправлено', badge: 'green' },
  cancelled: { label: 'Отменено', badge: 'gray' }
};

export default function SettingsPage({
  currentUser,
  currentProfile,
  days,
  themeMode,
  onChangeTheme,
  autoRestTimer,
  onToggleAutoRestTimer,
  workoutReminder = DEFAULT_REMINDER,
  onChangeWorkoutReminder,
  myBugs = [],
  bugComments = {},
  onChangeDaysLocal,
  onSelectDay,
  onReloadProfile,
  onReloadWorkouts,
  onReloadBugs,
  onShowToast,
  onOpenLightbox
}) {
  // Profile edit sheet
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftHeight, setDraftHeight] = useState('');
  const [draftColor, setDraftColor] = useState('');
  const [draftAvatar, setDraftAvatar] = useState(null); // { blob, preview }
  const [draftAvatarRemoved, setDraftAvatarRemoved] = useState(false);
  const [cropFileSrc, setCropFileSrc] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Program confirm sheets
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resettingChecks, setResettingChecks] = useState(false);
  const [confirmDefaultOpen, setConfirmDefaultOpen] = useState(false);
  const [restoringProgram, setRestoringProgram] = useState(false);

  // Bug report sheet & history
  const [bugSheetOpen, setBugSheetOpen] = useState(false);
  const [bugTitle, setBugTitle] = useState('');
  const [bugDesc, setBugDesc] = useState('');
  const [bugSteps, setBugSteps] = useState('');
  const [bugMedia, setBugMedia] = useState([]);
  const [bugSending, setBugSending] = useState(false);

  const [myBugsOpen, setMyBugsOpen] = useState(false);
  const [selectedMyBugId, setSelectedMyBugId] = useState(null);
  const [myCommentInputs, setMyCommentInputs] = useState({});
  const [sendingMyComment, setSendingMyComment] = useState(false);
  const [cancellingBug, setCancellingBug] = useState(false);
  const openedBugFromListRef = useRef(false);

  const [aboutOpen, setAboutOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  // Workout reminders sheet
  const [reminderSheetOpen, setReminderSheetOpen] = useState(false);
  const [draftReminderEnabled, setDraftReminderEnabled] = useState(false);
  const [draftReminderDays, setDraftReminderDays] = useState(DEFAULT_REMINDER.days_of_week);
  const [draftReminderTime, setDraftReminderTime] = useState(DEFAULT_REMINDER.reminder_time);
  const [draftReminderMessage, setDraftReminderMessage] = useState(DEFAULT_REMINDER.message);
  const [draftReminderTimezone, setDraftReminderTimezone] = useState(detectTimezone);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [savingReminder, setSavingReminder] = useState(false);
  const [testingNotification, setTestingNotification] = useState(false);
  const reminderInFlightRef = useRef(false);

  const cropFileSrcRef = useRef(cropFileSrc);
  cropFileSrcRef.current = cropFileSrc;
  const draftAvatarRef = useRef(draftAvatar);
  draftAvatarRef.current = draftAvatar;
  const bugMediaRef = useRef(bugMedia);
  bugMediaRef.current = bugMedia;

  const selectedMyBug = myBugs.find(b => b.id === selectedMyBugId) || null;

  const safeRevokeCropSrc = (url, previewUrl) => {
    if (url && url.startsWith('blob:') && url !== previewUrl) {
      URL.revokeObjectURL(url);
    }
  };

  useEffect(
    () => () => {
      safeRevokeCropSrc(cropFileSrcRef.current, draftAvatarRef.current?.preview);
      if (draftAvatarRef.current?.preview) {
        URL.revokeObjectURL(draftAvatarRef.current.preview);
      }
      bugMediaRef.current.forEach(m => m.preview && URL.revokeObjectURL(m.preview));
    },
    []
  );

  const openProfileSheet = () => {
    safeRevokeCropSrc(cropFileSrc, draftAvatar?.preview);
    if (draftAvatar?.preview) URL.revokeObjectURL(draftAvatar.preview);
    setDraftAvatar(null);
    setDraftAvatarRemoved(false);
    setCropFileSrc(null);
    setDraftName(safeFullName(currentProfile));
    setDraftHeight(currentProfile?.height_cm ? String(currentProfile.height_cm) : '');
    setDraftColor(pickAvatarColor(currentUser?.id, currentProfile?.avatar_color));
    setProfileSheetOpen(true);
  };

  const closeProfileSheet = () => {
    safeRevokeCropSrc(cropFileSrc, draftAvatar?.preview);
    if (draftAvatar?.preview) URL.revokeObjectURL(draftAvatar.preview);
    setDraftAvatar(null);
    setDraftAvatarRemoved(false);
    setCropFileSrc(null);
    setProfileSheetOpen(false);
  };

  const handlePickAvatarFile = file => {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      onShowToast?.('Файл больше 25 МБ');
      return;
    }
    safeRevokeCropSrc(cropFileSrc, draftAvatar?.preview);
    setCropFileSrc(URL.createObjectURL(file));
  };

  const handleConfirmAvatarCrop = blob => {
    safeRevokeCropSrc(cropFileSrc, draftAvatar?.preview);
    setCropFileSrc(null);
    if (!blob) return;
    if (draftAvatar?.preview) URL.revokeObjectURL(draftAvatar.preview);
    setDraftAvatar({ blob, preview: URL.createObjectURL(blob) });
    setDraftAvatarRemoved(false);
  };

  const handleMarkDeleteAvatar = () => {
    if (draftAvatar?.preview) URL.revokeObjectURL(draftAvatar.preview);
    setDraftAvatar(null);
    setDraftAvatarRemoved(true);
  };

  const handleSaveProfile = async () => {
    if (savingProfile || !currentUser?.id) return;
    const clean = draftName.trim();
    if (!clean) {
      onShowToast?.('Введите имя');
      return;
    }
    const parsedHeight = draftHeight.trim() === '' ? null : parseInt(draftHeight, 10);
    if (parsedHeight !== null && (!Number.isFinite(parsedHeight) || parsedHeight < 80 || parsedHeight > 260)) {
      onShowToast?.('Укажите корректный рост (80–260 см)');
      return;
    }

    setSavingProfile(true);
    const oldAvatarUrl = currentProfile?.avatar_url;
    let uploadedRef = null;
    try {
      const updatePayload = {
        full_name: clean,
        display_name: clean,
        avatar_color: draftColor,
        height_cm: parsedHeight,
        updated_at: new Date().toISOString()
      };

      if (draftAvatar?.blob) {
        uploadedRef = await uploadStorageFile(AVATARS_BUCKET, currentUser.id, draftAvatar.blob, {
          ext: 'jpg',
          contentType: 'image/jpeg'
        });
        updatePayload.avatar_url = uploadedRef.publicUrl;
      } else if (draftAvatarRemoved) {
        updatePayload.avatar_url = null;
      }

      let { data, error } = await withTimeout(
        supabase
          .from('profiles')
          .update(updatePayload)
          .eq('id', currentUser.id)
          .select('id')
      );

      // Безопасный fallback, если в базе отсутствуют необязательные колонки
      if (error && /column|schema/i.test(error.message || '')) {
        const fallbackPayload = {
          display_name: clean,
          ...(updatePayload.avatar_url !== undefined ? { avatar_url: updatePayload.avatar_url } : {}),
          updated_at: updatePayload.updated_at
        };
        const res = await withTimeout(
          supabase
            .from('profiles')
            .update(fallbackPayload)
            .eq('id', currentUser.id)
            .select('id')
        );
        data = res.data;
        error = res.error;
      }

      if (error) throw error;
      if (!Array.isArray(data) || !data.length) {
        throw new Error('Нет прав на обновление профиля');
      }

      if ((uploadedRef || draftAvatarRemoved) && oldAvatarUrl && isSafeHttpUrl(oldAvatarUrl)) {
        removeKnownMediaUrls([oldAvatarUrl]);
      }

      saveLocalAvatarColor(currentUser.id, draftColor);
      closeProfileSheet();
      await onReloadProfile?.();
      onShowToast?.('Профиль сохранён');
    } catch (err) {
      if (uploadedRef) {
        removeStoragePaths(uploadedRef.bucket, [uploadedRef.path]);
      }
      onShowToast?.('Ошибка: ' + (err?.message || 'не удалось сохранить'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleResetAllChecks = async () => {
    if (resettingChecks || !currentUser?.id) return;
    const allExercises = days.flatMap(d => d.exercises || []);
    setResettingChecks(true);
    try {
      await resetExercisesDone(currentUser.id, allExercises);
      const nextDays = days.map(d => ({
        ...d,
        exercises: (d.exercises || []).map(ex => ({
          ...ex,
          sets_data: (ex.sets_data || []).map(st => ({ ...st, done: false }))
        }))
      }));
      onChangeDaysLocal?.(nextDays);
      setConfirmResetOpen(false);
      onShowToast?.('Все отметки подходов сброшены');
    } catch (err) {
      onShowToast?.('Ошибка: ' + (err?.message || 'не удалось сбросить'));
    } finally {
      setResettingChecks(false);
    }
  };

  const handleRestoreDefaultProgram = async () => {
    if (restoringProgram || !currentUser?.id) return;
    setRestoringProgram(true);
    try {
      const oldDayIds = days.map(d => d.id).filter(Boolean);
      const nextDays = await replaceProgramWithDefault(currentUser.id, oldDayIds);
      onChangeDaysLocal?.(nextDays);
      onSelectDay?.(nextDays[0]?.id || null);
      setConfirmDefaultOpen(false);
      onShowToast?.('Базовая программа восстановлена');
    } catch (err) {
      onShowToast?.('Ошибка: ' + (err?.message || 'не удалось восстановить программу'));
      await onReloadWorkouts?.();
    } finally {
      setRestoringProgram(false);
    }
  };

  const handlePickBugMedia = files => {
    const picked = [];
    for (const file of Array.from(files || [])) {
      if (file.size > MAX_UPLOAD_BYTES) {
        onShowToast?.(`Файл «${file.name}» больше 25 МБ`);
        continue;
      }
      picked.push({
        file,
        type: file.type.startsWith('video/') ? 'video' : 'image',
        preview: URL.createObjectURL(file)
      });
    }
    if (picked.length) setBugMedia(prev => [...prev, ...picked]);
  };

  const closeBugSheet = () => {
    if (bugSending) return;
    bugMedia.forEach(m => m.preview && URL.revokeObjectURL(m.preview));
    setBugMedia([]);
    setBugSheetOpen(false);
  };

  const handleSubmitBug = async () => {
    if (bugSending || !currentUser?.id) return;
    if (!bugTitle.trim()) {
      onShowToast?.('Укажите заголовок сообщения');
      return;
    }
    setBugSending(true);
    const uploadedRefs = [];
    try {
      const uploadedMedia = [];
      for (const item of bugMedia) {
        let bodyToUpload = item.file;
        let ext = (item.file.name.split('.').pop() || 'bin').toLowerCase();
        let contentType = item.file.type || 'application/octet-stream';
        if (item.type === 'image') {
          bodyToUpload = await compressImage(item.file, 2560, 0.92);
          ext = 'jpg';
          contentType = 'image/jpeg';
        }
        const res = await uploadStorageFile(BUG_MEDIA_BUCKET, currentUser.id, bodyToUpload, {
          ext,
          contentType
        });
        uploadedRefs.push(res);
        uploadedMedia.push({ url: res.publicUrl, type: item.type });
      }

      const { data: inserted, error } = await withTimeout(
        supabase
          .from('bug_reports')
          .insert([
            {
              user_id: currentUser.id,
              title: bugTitle.trim(),
              description: bugDesc.trim(),
              steps: bugSteps.trim(),
              media_urls: uploadedMedia,
              status: 'pending'
            }
          ])
          .select('id')
          .single()
      );
      if (error) throw error;
      if (!inserted?.id) throw new Error('Не удалось создать обращение');

      logAppActivity(currentUser.id, 'bug_report', bugTitle.trim());
      bugMedia.forEach(m => m.preview && URL.revokeObjectURL(m.preview));
      setBugMedia([]);
      setBugTitle('');
      setBugDesc('');
      setBugSteps('');
      setBugSheetOpen(false);
      onShowToast?.('Спасибо! Отчёт отправлен');
      await onReloadBugs?.();
    } catch (err) {
      if (uploadedRefs.length) {
        const grouped = {};
        for (const r of uploadedRefs) {
          if (!grouped[r.bucket]) grouped[r.bucket] = [];
          grouped[r.bucket].push(r.path);
        }
        await Promise.all(Object.entries(grouped).map(([b, paths]) => removeStoragePaths(b, paths)));
      }
      onShowToast?.('Ошибка отправки: ' + (err?.message || 'попробуйте снова'));
    } finally {
      setBugSending(false);
    }
  };

  const handleSendMyComment = async bugId => {
    const body = (myCommentInputs[bugId] || '').trim();
    if (!body || sendingMyComment || !currentUser?.id) return;
    setSendingMyComment(true);
    try {
      const { error } = await withTimeout(
        supabase.from('bug_comments').insert([{ bug_id: bugId, user_id: currentUser.id, body }]).select('id')
      );
      if (error) {
        onShowToast?.('Ошибка: ' + error.message);
        return;
      }
      setMyCommentInputs(prev => ({ ...prev, [bugId]: '' }));
      await onReloadBugs?.();
    } finally {
      setSendingMyComment(false);
    }
  };

  const handleCancelMyBug = async bugId => {
    if (!bugId || cancellingBug || !currentUser?.id) return;
    setCancellingBug(true);
    try {
      const { data, error } = await withTimeout(
        supabase
          .from('bug_reports')
          .update({ status: 'cancelled' })
          .eq('id', bugId)
          .eq('user_id', currentUser.id)
          .select('id, status')
      );
      if (error) {
        onShowToast?.('Ошибка: ' + error.message);
        return;
      }
      if (!Array.isArray(data) || !data.length) {
        onShowToast?.('Не удалось отменить обращение');
        return;
      }
      onShowToast?.('Обращение отменено');
      await onReloadBugs?.();
    } finally {
      setCancellingBug(false);
    }
  };

  const openReminderSheet = () => {
    const src = workoutReminder || DEFAULT_REMINDER;
    setDraftReminderEnabled(Boolean(src.enabled));
    setDraftReminderDays(
      Array.isArray(src.days_of_week) && src.days_of_week.length
        ? [...src.days_of_week]
        : [...DEFAULT_REMINDER.days_of_week]
    );
    setDraftReminderTime(src.reminder_time || DEFAULT_REMINDER.reminder_time);
    setDraftReminderMessage(src.message || DEFAULT_REMINDER.message);
    setDraftReminderTimezone(src.timezone || detectTimezone());
    setReminderSheetOpen(true);
    getActivePushSubscription()
      .then(sub => setPushSubscribed(Boolean(sub)))
      .catch(() => setPushSubscribed(false));
  };

  const toggleReminderDay = dayId => {
    setDraftReminderDays(prev =>
      prev.includes(dayId)
        ? prev.filter(d => d !== dayId)
        : [...prev, dayId].sort((a, b) => a - b)
    );
  };

  const handleSaveReminder = async () => {
    if (reminderInFlightRef.current || savingReminder || !currentUser?.id) return;
    if (draftReminderEnabled && draftReminderDays.length === 0) {
      onShowToast?.('Выберите хотя бы один день недели');
      return;
    }

    reminderInFlightRef.current = true;
    setSavingReminder(true);
    try {
      const tz = detectTimezone() || draftReminderTimezone || 'UTC';
      const nextPayload = {
        enabled: draftReminderEnabled,
        days_of_week: draftReminderDays.length ? draftReminderDays : DEFAULT_REMINDER.days_of_week,
        reminder_time: draftReminderTime || DEFAULT_REMINDER.reminder_time,
        timezone: tz,
        message: draftReminderMessage.trim() || DEFAULT_REMINDER.message
      };

      let pushRes = null;
      if (draftReminderEnabled) {
        pushRes = await subscribePush(currentUser.id);
        setPushSubscribed(pushRes?.mode === 'push');
      }

      const saved = await saveWorkoutReminder(currentUser.id, nextPayload);

      if (!draftReminderEnabled) {
        await unsubscribePush(currentUser.id);
        setPushSubscribed(false);
      }

      onChangeWorkoutReminder?.(saved);
      logAppActivity(currentUser.id, 'reminder_save', saved.enabled ? saved.reminder_time : 'off');
      setReminderSheetOpen(false);

      if (!saved.enabled) {
        onShowToast?.('Напоминания выключены');
      } else if (pushRes?.reason === 'denied') {
        onShowToast?.('Расписание сохранено, но уведомления запрещены в браузере');
      } else if (pushRes?.reason === 'unsupported') {
        const caps = getNotificationCapabilities();
        onShowToast?.(
          caps.iosNeedsHomeScreen
            ? 'Сохранено. На iPhone добавь FitLog на экран «Домой» для уведомлений'
            : 'Расписание сохранено (браузер без поддержки уведомлений)'
        );
      } else if (pushRes?.mode === 'push') {
        onShowToast?.('Напоминания и Web Push включены');
      } else {
        onShowToast?.('Напоминания включены');
      }
    } catch (err) {
      onShowToast?.(err?.message || 'Не удалось сохранить напоминания');
    } finally {
      reminderInFlightRef.current = false;
      setSavingReminder(false);
    }
  };

  const handleTestNotification = async () => {
    if (testingNotification || savingReminder) return;
    setTestingNotification(true);
    try {
      const res = await sendTestNotification(currentUser?.id, {
        message: draftReminderMessage.trim() || DEFAULT_REMINDER.message
      });
      if (res?.mode === 'push') {
        onShowToast?.('Тестовый Web Push отправлен');
      } else {
        onShowToast?.('Тестовое уведомление отправлено');
      }
    } catch (err) {
      onShowToast?.(err?.message || 'Не удалось отправить уведомление');
    } finally {
      setTestingNotification(false);
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await unsubscribePush(currentUser?.id).catch(() => {});
      const { error } = await withTimeout(supabase.auth.signOut(), 10000);
      if (error) {
        onShowToast?.('Ошибка выхода: ' + error.message);
      }
    } catch (err) {
      onShowToast?.('Не удалось выйти: ' + (err?.message || 'проверьте соединение'));
    } finally {
      setSigningOut(false);
    }
  };

  const themeIdx = themeMode === 'dark' ? 1 : themeMode === 'auto' ? 2 : 0;
  const totalExercisesCount = days.reduce((sum, d) => sum + (d.exercises?.length || 0), 0);

  return (
    <div className="page-wrap">
      <div className="page-header">
        <div className="page-title-block">
          <div className="page-eyebrow">Профиль и параметры</div>
          <h1 className="page-title">Настройки</h1>
        </div>
      </div>

      {/* Profile Group */}
      <div className="ios-group">
        <button
          type="button"
          className="ios-row"
          onClick={openProfileSheet}
          style={{ paddingTop: 14, paddingBottom: 14 }}
        >
          <div className="ios-row-left">
            <Avatar profile={currentProfile} size={54} />
            <div className="ios-row-text">
              <div style={{ fontSize: 17, fontWeight: 700 }}>{safeFullName(currentProfile)}</div>
              <div className="ios-row-sub">
                {currentUser?.email}
                {currentProfile?.height_cm ? ` · ${currentProfile.height_cm} см` : ''}
              </div>
            </div>
          </div>
          <ChevronRight size={18} color="var(--muted)" />
        </button>
      </div>

      {/* Appearance */}
      <div className="ios-section-label">Оформление</div>
      <div className="ios-group" style={{ padding: 12 }}>
        <div className="segmented" style={{ '--cols': 3 }}>
          <div className="seg-slider" style={{ '--idx': themeIdx }} />
          <button
            type="button"
            className={`seg-btn ${themeMode === 'light' ? 'active' : ''}`}
            onClick={() => onChangeTheme?.('light')}
          >
            Светлая
          </button>
          <button
            type="button"
            className={`seg-btn ${themeMode === 'dark' ? 'active' : ''}`}
            onClick={() => onChangeTheme?.('dark')}
          >
            Тёмная
          </button>
          <button
            type="button"
            className={`seg-btn ${themeMode === 'auto' ? 'active' : ''}`}
            onClick={() => onChangeTheme?.('auto')}
          >
            Авто
          </button>
        </div>
      </div>

      {/* Workouts Preferences */}
      <div className="ios-section-label">Тренировки</div>
      <div className="ios-group">
        <div className="ios-row">
          <div className="ios-row-left">
            <div className="ios-row-icon" style={{ background: 'var(--accent)' }}>
              <Timer size={16} />
            </div>
            <div className="ios-row-text">
              <div className="ios-row-title">Автотаймер отдыха</div>
              <div className="ios-row-sub">Запускать отсчёт при отметке подхода</div>
            </div>
          </div>
          <IosSwitch
            checked={autoRestTimer}
            onChange={onToggleAutoRestTimer}
            label="Автотаймер отдыха"
          />
        </div>

        <button type="button" className="ios-row" onClick={openReminderSheet}>
          <div className="ios-row-left">
            <div className="ios-row-icon" style={{ background: 'var(--red)' }}>
              <Bell size={16} />
            </div>
            <div className="ios-row-text">
              <div className="ios-row-title">Напоминания о тренировках</div>
              <div className="ios-row-sub">{formatReminderSummary(workoutReminder)}</div>
            </div>
          </div>
          <ChevronRight size={18} color="var(--muted)" />
        </button>

        <button
          type="button"
          className="ios-row"
          onClick={() => setConfirmResetOpen(true)}
          disabled={totalExercisesCount === 0}
        >
          <div className="ios-row-left">
            <div className="ios-row-icon" style={{ background: 'var(--green)' }}>
              <RotateCcw size={16} />
            </div>
            <div className="ios-row-text">
              <div className="ios-row-title">Сбросить отметки подходов</div>
              <div className="ios-row-sub">Снять галочки во всех тренировочных днях</div>
            </div>
          </div>
          <ChevronRight size={18} color="var(--muted)" />
        </button>

        <button
          type="button"
          className="ios-row"
          onClick={() => setConfirmDefaultOpen(true)}
        >
          <div className="ios-row-left">
            <div className="ios-row-icon" style={{ background: 'var(--orange)' }}>
              <RefreshCw size={16} />
            </div>
            <div className="ios-row-text">
              <div className="ios-row-title">Восстановить базовую программу</div>
              <div className="ios-row-sub">Заменить текущие дни на стандартный сплит</div>
            </div>
          </div>
          <ChevronRight size={18} color="var(--muted)" />
        </button>
      </div>

      {/* Feedback & About */}
      <div className="ios-section-label">Обратная связь и информация</div>
      <div className="ios-group">
        <button type="button" className="ios-row" onClick={() => setBugSheetOpen(true)}>
          <div className="ios-row-left">
            <div className="ios-row-icon" style={{ background: '#ff9500' }}>
              <Bug size={16} />
            </div>
            <div className="ios-row-text">
              <div className="ios-row-title">Сообщить о баге или идее</div>
            </div>
          </div>
          <ChevronRight size={18} color="var(--muted)" />
        </button>

        {myBugs.length > 0 && (
          <button type="button" className="ios-row" onClick={() => setMyBugsOpen(true)}>
            <div className="ios-row-left">
              <div className="ios-row-text">
                <div className="ios-row-title">Мои обращения ({myBugs.length})</div>
              </div>
            </div>
            <ChevronRight size={18} color="var(--muted)" />
          </button>
        )}

        <button type="button" className="ios-row" onClick={() => setAboutOpen(true)}>
          <div className="ios-row-left">
            <div className="ios-row-icon" style={{ background: '#007aff' }}>
              <Info size={16} />
            </div>
            <div className="ios-row-text">
              <div className="ios-row-title">О приложении</div>
            </div>
          </div>
          <ChevronRight size={18} color="var(--muted)" />
        </button>
      </div>

      {/* Sign out */}
      <div className="ios-group">
        <button type="button" className="ios-row" onClick={handleSignOut} disabled={signingOut}>
          <div className="ios-row-left">
            <LogOut size={18} color="var(--red)" />
            <span className="ios-row-title" style={{ color: 'var(--red)', fontWeight: 600 }}>
              {signingOut ? 'Выход...' : 'Выйти из аккаунта'}
            </span>
          </div>
        </button>
      </div>

      {/* Profile Edit Sheet */}
      <BottomSheet
        open={profileSheetOpen}
        onClose={closeProfileSheet}
        title="Редактировать профиль"
        rightExtra={
          <button
            type="button"
            className="sheet-save-btn"
            onClick={handleSaveProfile}
            disabled={savingProfile}
          >
            {savingProfile ? '...' : 'Сохранить'}
          </button>
        }
      >
        <div className="stack">
          <div className="row" style={{ gap: 14, paddingBottom: 4 }}>
            <Avatar
              profile={{
                ...currentProfile,
                full_name: draftName || currentProfile?.full_name,
                avatar_color: draftColor || currentProfile?.avatar_color,
                avatar_url: draftAvatarRemoved
                  ? null
                  : draftAvatar?.preview || currentProfile?.avatar_url
              }}
              size={64}
            />
            <div className="stack" style={{ gap: 8, flex: 1 }}>
              <label className="btn sm accent-soft" style={{ cursor: 'pointer' }}>
                <Camera size={15} />
                <span>Выбрать фото</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (f) handlePickAvatarFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
              {!draftAvatarRemoved && (draftAvatar?.preview || currentProfile?.avatar_url) && (
                <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                  <button
                    type="button"
                    className="btn sm soft"
                    style={{ flex: 1, whiteSpace: 'nowrap' }}
                    onClick={() => setCropFileSrc(draftAvatar?.preview || currentProfile.avatar_url)}
                  >
                    <Crop size={14} />
                    <span>Обрезать</span>
                  </button>
                  <button
                    type="button"
                    className="btn sm danger-soft"
                    style={{ flex: 1, whiteSpace: 'nowrap' }}
                    onClick={handleMarkDeleteAvatar}
                  >
                    <Trash2 size={14} />
                    <span>Удалить</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label>Имя</label>
              <input
                className="input"
                value={draftName}
                onChange={e => setDraftName(e.target.value)}
                placeholder="Ваше имя"
              />
            </div>
            <div className="field">
              <label>Рост (см)</label>
              <input
                className="input"
                type="number"
                min="80"
                max="260"
                inputMode="numeric"
                value={draftHeight}
                onChange={e => setDraftHeight(e.target.value)}
                placeholder="183"
              />
            </div>
          </div>

          <div className="field">
            <label>Цвет инициалов</label>
            <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
              {AVATAR_COLORS.map(color => (
                <button
                  key={color}
                  type="button"
                  aria-label={color}
                  onClick={() => setDraftColor(color)}
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    background: color,
                    boxShadow:
                      draftColor === color
                        ? '0 0 0 3px var(--surface-solid), 0 0 0 5px var(--accent)'
                        : 'none'
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* Confirm Reset Checks Sheet */}
      <BottomSheet
        open={confirmResetOpen}
        onClose={() => !resettingChecks && setConfirmResetOpen(false)}
        title="Сбросить отметки"
      >
        <div className="stack">
          <p style={{ margin: 0, fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
            Все выполненные подходы во всех тренировочных днях станут неотмеченными. Вес и количество повторений сохранятся.
          </p>
          <div className="row" style={{ gap: 10 }}>
            <button
              type="button"
              className="btn soft"
              style={{ flex: 1 }}
              onClick={() => setConfirmResetOpen(false)}
              disabled={resettingChecks}
            >
              Отмена
            </button>
            <button
              type="button"
              className="btn"
              style={{ flex: 1 }}
              onClick={handleResetAllChecks}
              disabled={resettingChecks}
            >
              {resettingChecks ? 'Сброс...' : 'Сбросить'}
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Confirm Restore Default Program Sheet */}
      <BottomSheet
        open={confirmDefaultOpen}
        onClose={() => !restoringProgram && setConfirmDefaultOpen(false)}
        title="Базовая программа"
      >
        <div className="stack">
          <p style={{ margin: 0, fontSize: 15, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
            Текущие тренировочные дни и упражнения будут заменены на 5-дневный базовый сплит FitLog. История замеров в разделе «Прогресс» не пострадает.
          </p>
          <div className="row" style={{ gap: 10 }}>
            <button
              type="button"
              className="btn soft"
              style={{ flex: 1 }}
              onClick={() => setConfirmDefaultOpen(false)}
              disabled={restoringProgram}
            >
              Отмена
            </button>
            <button
              type="button"
              className="btn danger-soft"
              style={{ flex: 1 }}
              onClick={handleRestoreDefaultProgram}
              disabled={restoringProgram}
            >
              {restoringProgram ? 'Восстановление...' : 'Восстановить'}
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Bug Report Create Sheet */}
      <BottomSheet
        open={bugSheetOpen}
        onClose={closeBugSheet}
        title="Обратная связь"
        rightExtra={
          <button
            type="button"
            className="sheet-save-btn"
            onClick={handleSubmitBug}
            disabled={bugSending}
          >
            {bugSending ? '...' : 'Отправить'}
          </button>
        }
      >
        <div className="stack">
          <div className="field">
            <label>Тема</label>
            <input
              className="input"
              value={bugTitle}
              onChange={e => setBugTitle(e.target.value)}
              placeholder="Кратко опишите проблему или идею"
            />
          </div>
          <div className="field">
            <label>Подробности</label>
            <textarea
              className="textarea"
              value={bugDesc}
              onChange={e => setBugDesc(e.target.value)}
              placeholder="Что случилось или что хотелось бы улучшить?"
            />
          </div>
          <div className="field">
            <label>Шаги (если это ошибка)</label>
            <input
              className="input"
              value={bugSteps}
              onChange={e => setBugSteps(e.target.value)}
              placeholder="Например: Открыл тренировки → нажал на таймер..."
            />
          </div>
          <div className="field">
            <label>Скриншоты или видео (необязательно)</label>
            <div className="photo-grid">
              {bugMedia.map((m, idx) => (
                <div key={idx} className="photo-item">
                  {m.type === 'video' ? (
                    <video src={m.preview} controls style={{ width: '100%', maxHeight: 240 }} />
                  ) : (
                    <img
                      src={m.preview}
                      alt=""
                      onClick={() => onOpenLightbox?.([m.preview], 0)}
                    />
                  )}
                  <button
                    type="button"
                    className="photo-del-btn"
                    onClick={() => {
                      URL.revokeObjectURL(m.preview);
                      setBugMedia(prev => prev.filter((_, i) => i !== idx));
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>
              ))}
            </div>
            <label className="upload-zone">
              <ImagePlus size={16} />
              <span>Прикрепить медиа</span>
              <input
                type="file"
                accept="image/*,video/*"
                multiple
                className="hidden"
                onChange={e => {
                  handlePickBugMedia(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
      </BottomSheet>

      {/* My Bug Reports Sheet */}
      <BottomSheet open={myBugsOpen} onClose={() => setMyBugsOpen(false)} title="Мои обращения">
        <div className="stack">
          {myBugs.map(b => {
            const st = BUG_STATUS_META[b.status] || BUG_STATUS_META.pending;
            const commentsCount = (bugComments[b.id] || []).length;
            return (
              <button
                key={b.id}
                type="button"
                className="ios-group"
                style={{ marginBottom: 0, padding: 14, width: '100%', textAlign: 'left' }}
                onClick={() => {
                  openedBugFromListRef.current = true;
                  setMyBugsOpen(false);
                  setSelectedMyBugId(b.id);
                }}
              >
                <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                  <strong
                    style={{
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {b.title}
                  </strong>
                  <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                    <span className={`badge ${st.badge}`}>{st.label}</span>
                    <ChevronRight size={16} color="var(--muted)" />
                  </div>
                </div>
                {b.description && (
                  <div
                    style={{
                      fontSize: 14,
                      color: 'var(--text-secondary)',
                      marginBottom: commentsCount > 0 ? 6 : 0
                    }}
                  >
                    {b.description}
                  </div>
                )}
                {commentsCount > 0 && (
                  <div style={{ fontSize: 12.5, color: 'var(--accent)', fontWeight: 500 }}>
                    Комментариев: {commentsCount}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* My Bug Detail & Comments Sheet */}
      <BottomSheet
        open={Boolean(selectedMyBug)}
        onClose={() => {
          setSelectedMyBugId(null);
          if (openedBugFromListRef.current) {
            openedBugFromListRef.current = false;
            setMyBugsOpen(true);
          }
        }}
        title={selectedMyBug?.title || 'Обращение'}
      >
        {selectedMyBug && (() => {
          const st = BUG_STATUS_META[selectedMyBug.status] || BUG_STATUS_META.pending;
          const comments = bugComments[selectedMyBug.id] || [];
          const mediaItems = (Array.isArray(selectedMyBug.media_urls) ? selectedMyBug.media_urls : []).filter(
            m => isSafeHttpUrl(m?.url)
          );
          const photoUrls = mediaItems.filter(m => m.type !== 'video').map(m => m.url);

          return (
            <div className="stack">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className={`badge ${st.badge}`}>{st.label}</span>
                <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                  {new Date(selectedMyBug.created_at).toLocaleString('ru-RU', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit'
                  })}
                </span>
              </div>

              {selectedMyBug.description && (
                <div style={{ fontSize: 15, lineHeight: 1.45 }}>{selectedMyBug.description}</div>
              )}
              {selectedMyBug.steps && (
                <div style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                  <strong>Шаги:</strong> {selectedMyBug.steps}
                </div>
              )}

              {mediaItems.length > 0 && (
                <div className="photo-grid">
                  {mediaItems.map((m, idx) => (
                    <div key={idx} className="photo-item">
                      {m.type === 'video' ? (
                        <video src={m.url} controls style={{ width: '100%', maxHeight: 240 }} />
                      ) : (
                        <img
                          src={m.url}
                          alt=""
                          onClick={() => onOpenLightbox?.(photoUrls, photoUrls.indexOf(m.url))}
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}

              {(selectedMyBug.status === 'pending' || selectedMyBug.status === 'in_progress') && (
                <button
                  type="button"
                  className="btn sm danger-soft"
                  disabled={cancellingBug}
                  onClick={() => handleCancelMyBug(selectedMyBug.id)}
                >
                  {cancellingBug ? 'Отмена...' : 'Отменить обращение'}
                </button>
              )}

              <div className="ios-section-label" style={{ padding: '4px 0 0' }}>
                Комментарии ({comments.length})
              </div>
              {comments.length > 0 && (
                <div className="ios-group" style={{ marginBottom: 0 }}>
                  {comments.map(c => (
                    <div key={c.id} className="ios-row" style={{ alignItems: 'flex-start' }}>
                      <div className="ios-row-text">
                        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 2 }}>
                          {safeFullName(c.profiles) || (c.user_id === currentUser?.id ? 'Вы' : 'Разработчик')}
                        </div>
                        <div style={{ fontSize: 14.5, lineHeight: 1.4 }}>{c.body}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="row" style={{ marginTop: 4 }}>
                <input
                  className="input"
                  placeholder="Написать комментарий..."
                  value={myCommentInputs[selectedMyBug.id] || ''}
                  onChange={e =>
                    setMyCommentInputs(prev => ({ ...prev, [selectedMyBug.id]: e.target.value }))
                  }
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMyComment(selectedMyBug.id);
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn sm"
                  onClick={() => handleSendMyComment(selectedMyBug.id)}
                  disabled={sendingMyComment}
                >
                  <Send size={15} />
                </button>
              </div>
            </div>
          );
        })()}
      </BottomSheet>

      {/* About Sheet */}
      <BottomSheet open={aboutOpen} onClose={() => setAboutOpen(false)} title="О приложении">
        <div className="stack" style={{ paddingBottom: 6 }}>
          <div className="row" style={{ gap: 14 }}>
            <img src="./icon.png" alt="FitLog" style={{ width: 52, height: 52, borderRadius: 14 }} />
            <div>
              <div style={{ fontSize: 18, fontWeight: 700 }}>FitLog</div>
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                Версия {APP_VERSION} · iOS 27 Minimalism
              </div>
            </div>
          </div>
          <p style={{ margin: 0, fontSize: 14.5, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
            Минималистичный трекер тренировок, подходов, таймера отдыха и замеров прогресса с синхронизацией в Supabase.
          </p>
          <div className="ios-group" style={{ marginBottom: 0 }}>
            {isIosDevice() ? (
              <>
                <div className="ios-row">
                  <span className="ios-row-title">Установка на iPhone: Safari → Поделиться → На экран «Домой»</span>
                </div>
              </>
            ) : (
              <div className="ios-row">
                <span className="ios-row-title">Можно установить как PWA через меню браузера</span>
              </div>
            )}
            <a
              className="ios-row"
              href="https://supabase.com"
              target="_blank"
              rel="noopener noreferrer"
              style={{ textDecoration: 'none' }}
            >
              <span className="ios-row-title">Синхронизация: Supabase Cloud</span>
              <ExternalLink size={16} color="var(--muted)" />
            </a>
          </div>
        </div>
      </BottomSheet>

      {/* Workout Reminders Sheet */}
      <BottomSheet
        open={reminderSheetOpen}
        onClose={() => !savingReminder && setReminderSheetOpen(false)}
        title="Напоминания"
        rightExtra={
          <button
            type="button"
            className="sheet-save-btn"
            onClick={handleSaveReminder}
            disabled={savingReminder}
          >
            {savingReminder ? '...' : 'Сохранить'}
          </button>
        }
      >
        {(() => {
          const caps = getNotificationCapabilities();
          let noticeText = 'После сохранения браузер запросит разрешение на уведомления.';
          if (caps.iosNeedsHomeScreen) {
            noticeText =
              'На iPhone системные уведомления работают только в приложении на экране «Домой»: Safari → Поделиться → На экран «Домой».';
          } else if (caps.permission === 'denied') {
            noticeText =
              'Уведомления запрещены в этом браузере. Разрешите их в настройках сайта, чтобы получать напоминания.';
          } else if (!caps.supported) {
            noticeText = 'Этот браузер не поддерживает уведомления.';
          } else if (!caps.vapidConfigured) {
            noticeText =
              'Локальные напоминания активны при открытом приложении. Для фонового Web Push подключите VAPID-ключ и Edge Function в Supabase.';
          } else if (pushSubscribed) {
            noticeText =
              'Web Push на этом устройстве активен — напоминания придут даже при закрытой вкладке.';
          }

          return (
            <div className="stack">
              <div className="ios-group" style={{ marginBottom: 0 }}>
                <div className="ios-row">
                  <div className="ios-row-left">
                    <div className="ios-row-icon" style={{ background: 'var(--red)' }}>
                      <Bell size={16} />
                    </div>
                    <div className="ios-row-text">
                      <div className="ios-row-title">Напоминать о тренировках</div>
                      <div className="ios-row-sub">
                        {draftReminderEnabled ? 'По выбранным дням' : 'Напоминания отключены'}
                      </div>
                    </div>
                  </div>
                  <IosSwitch
                    checked={draftReminderEnabled}
                    onChange={setDraftReminderEnabled}
                    label="Напоминать о тренировках"
                  />
                </div>
              </div>

              <div className={`expand-wrap ${draftReminderEnabled ? 'is-open' : ''}`}>
                <div className="expand-inner">
                  <div className="stack" style={{ paddingTop: 2 }}>
                    <div className="notice-box">{noticeText}</div>

                    <div className="field">
                      <label>Дни недели</label>
                      <div className="weekday-grid">
                        {WEEKDAYS.map(day => {
                          const active = draftReminderDays.includes(day.id);
                          return (
                            <button
                              key={day.id}
                              type="button"
                              className={`weekday-chip ${active ? 'active' : ''}`}
                              aria-pressed={active}
                              onClick={() => toggleReminderDay(day.id)}
                            >
                              {day.short}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="field">
                      <label>Время напоминания</label>
                      <input
                        type="time"
                        className="input time-input"
                        value={draftReminderTime}
                        onChange={e => setDraftReminderTime(e.target.value || DEFAULT_REMINDER.reminder_time)}
                      />
                      <span style={{ fontSize: 12, color: 'var(--muted)', paddingLeft: 4 }}>
                        Часовой пояс: {draftReminderTimezone}
                      </span>
                    </div>

                    <div className="field">
                      <label>Текст уведомления</label>
                      <input
                        type="text"
                        className="input"
                        maxLength={160}
                        placeholder={DEFAULT_REMINDER.message}
                        value={draftReminderMessage}
                        onChange={e => setDraftReminderMessage(e.target.value)}
                      />
                    </div>

                    <button
                      type="button"
                      className="btn soft"
                      onClick={handleTestNotification}
                      disabled={testingNotification || savingReminder}
                    >
                      <Bell size={16} />
                      <span>{testingNotification ? 'Отправка...' : 'Проверить уведомление'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </BottomSheet>

      <ImageCropModal
        open={Boolean(cropFileSrc)}
        src={cropFileSrc}
        aspect={1}
        title="Фото профиля"
        onCancel={() => {
          safeRevokeCropSrc(cropFileSrc, draftAvatar?.preview);
          setCropFileSrc(null);
        }}
        onConfirm={handleConfirmAvatarCrop}
      />
    </div>
  );
}
