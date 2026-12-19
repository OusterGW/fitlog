import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, ChevronRight, Crop, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import BottomSheet from '../components/BottomSheet';
import ImageCropModal from '../components/ImageCropModal';
import {
  MAX_UPLOAD_BYTES,
  computeWorkoutStats,
  getTodayLocalDate,
  isSafeHttpUrl
} from '../lib/supabase';
import {
  createProgressLog,
  deleteProgressLog,
  updateProgressLog
} from '../services/progress';
import {
  PROGRESS_BUCKET,
  compressImage,
  removeKnownMediaUrls,
  removeStoragePaths,
  uploadStorageFile
} from '../services/storage';

const CHART_MODES = [
  { id: 'weight', label: 'Вес, кг' },
  { id: 'pullups', label: 'Подтягивания' },
  { id: 'volume', label: 'Тоннаж, кг' }
];

function formatShortDate(iso) {
  if (!iso || typeof iso !== 'string') return '';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}.${parts[1]}`;
}

function ProgressChart({ entries, mode }) {
  const points = useMemo(() => {
    return entries
      .map(item => {
        let val = null;
        if (mode === 'weight' && item.weight_kg !== null && item.weight_kg !== undefined) {
          val = Number(item.weight_kg);
        } else if (
          mode === 'pullups' &&
          item.pullups_max !== null &&
          item.pullups_max !== undefined &&
          Number(item.pullups_max) > 0
        ) {
          val = Number(item.pullups_max);
        } else if (
          mode === 'volume' &&
          item.volume_kg !== null &&
          item.volume_kg !== undefined &&
          Number(item.volume_kg) > 0
        ) {
          val = Number(item.volume_kg);
        }
        if (val === null || !Number.isFinite(val)) return null;
        return { date: formatShortDate(item.log_date), val };
      })
      .filter(Boolean)
      .slice(-12);
  }, [entries, mode]);

  if (points.length < 2) {
    return (
      <div style={{ fontSize: 13.5, color: 'var(--muted)', padding: '12px 2px 4px' }}>
        Добавьте минимум 2 записи с этим показателем для построения графика.
      </div>
    );
  }

  const vals = points.map(p => p.val);
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const spread = Math.max(rawMax - rawMin, mode === 'weight' ? 1 : 2);
  const minV = rawMin - spread * 0.2;
  const maxV = rawMax + spread * 0.2;

  const w = 460;
  const h = 176;
  const padX = 32;
  const padTop = 24;
  const padBottom = 26;
  const plotW = w - padX * 2;
  const plotH = h - padTop - padBottom;

  const coords = points.map((p, idx) => {
    const x = padX + (idx / (points.length - 1)) * plotW;
    const y = padTop + (1 - (p.val - minV) / (maxV - minV)) * plotH;
    return {
      x: Number(x.toFixed(1)),
      y: Number(y.toFixed(1)),
      val: p.val,
      date: p.date
    };
  });

  const linePoints = coords.map(c => `${c.x},${c.y}`).join(' ');
  const areaPath = `M ${coords[0].x} ${h - padBottom} L ${coords
    .map(c => `${c.x} ${c.y}`)
    .join(' L ')} L ${coords[coords.length - 1].x} ${h - padBottom} Z`;
  const gradId = `fitlogChartGrad_${mode}`;
  const labelStep = coords.length > 7 ? 2 : 1;

  return (
    <div className="chart-box">
      <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ display: 'block', overflow: 'visible' }}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map(t => {
          const y = padTop + t * plotH;
          return (
            <line
              key={t}
              x1={padX}
              y1={y}
              x2={w - padX}
              y2={y}
              stroke="var(--hairline)"
              strokeWidth="1"
            />
          );
        })}

        <path d={areaPath} fill={`url(#${gradId})`} />
        <polyline
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={linePoints}
        />

        {coords.map((c, idx) => {
          const showLabel = idx === 0 || idx === coords.length - 1 || idx % labelStep === 0;
          return (
            <g key={`${c.date}_${idx}`}>
              <circle cx={c.x} cy={c.y} r="4.2" fill="var(--accent)" />
              <circle cx={c.x} cy={c.y} r="2" fill="var(--surface-solid)" />
              {showLabel && (
                <>
                  <text
                    x={c.x}
                    y={c.y - 10}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="700"
                    fill="var(--text)"
                  >
                    {c.val}
                  </text>
                  <text
                    x={c.x}
                    y={h - 4}
                    textAnchor="middle"
                    fontSize="10.5"
                    fill="var(--muted)"
                  >
                    {c.date}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function ProgressPage({
  currentUser,
  days,
  logs,
  totalLogsCount,
  progressLoaded,
  onLogsChange,
  onOpenLightbox,
  onShowToast
}) {
  const [chartMode, setChartMode] = useState('weight');

  // Add / Edit measurement sheet
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingLog, setEditingLog] = useState(null);
  const [logDate, setLogDate] = useState(getTodayLocalDate);
  const [weightKg, setWeightKg] = useState('');
  const [pullupsMax, setPullupsMax] = useState('');
  const [note, setNote] = useState('');
  const [draftPhoto, setDraftPhoto] = useState(null); // { blob, preview }
  const [draftPhotoRemoved, setDraftPhotoRemoved] = useState(false);
  const [cropSrc, setCropSrc] = useState(null);
  const [savingLog, setSavingLog] = useState(false);
  const [deletingLog, setDeletingLog] = useState(false);

  const pendingRemovedUrlsRef = useRef([]);
  const draftPhotoRef = useRef(draftPhoto);
  draftPhotoRef.current = draftPhoto;
  const cropSrcRef = useRef(cropSrc);
  cropSrcRef.current = cropSrc;

  const safeRevokeBlob = (url, keepUrl = null) => {
    if (url && url.startsWith('blob:') && url !== keepUrl) {
      URL.revokeObjectURL(url);
    }
  };

  useEffect(
    () => () => {
      safeRevokeBlob(cropSrcRef.current, draftPhotoRef.current?.preview);
      safeRevokeBlob(draftPhotoRef.current?.preview);
    },
    []
  );

  const workoutStats = useMemo(() => computeWorkoutStats(days), [days]);

  const weightEntries = useMemo(
    () => logs.filter(l => l.weight_kg !== null && l.weight_kg !== undefined),
    [logs]
  );

  const latestWeight = weightEntries.length
    ? Number(weightEntries[weightEntries.length - 1].weight_kg)
    : null;
  const prevWeight =
    weightEntries.length >= 2 ? Number(weightEntries[weightEntries.length - 2].weight_kg) : null;
  const weightDelta =
    latestWeight !== null && prevWeight !== null
      ? Math.round((latestWeight - prevWeight) * 10) / 10
      : null;

  const bestPullups = useMemo(
    () =>
      logs.reduce((acc, l) => Math.max(acc, Number(l.pullups_max) || 0), workoutStats.maxPullups || 0),
    [logs, workoutStats.maxPullups]
  );

  const photoEntries = useMemo(
    () => logs.filter(l => isSafeHttpUrl(l.photo_url)),
    [logs]
  );
  const photoUrls = useMemo(() => photoEntries.map(p => p.photo_url), [photoEntries]);

  const resetFormMedia = () => {
    safeRevokeBlob(cropSrcRef.current, draftPhotoRef.current?.preview);
    safeRevokeBlob(draftPhotoRef.current?.preview);
    setCropSrc(null);
    setDraftPhoto(null);
    setDraftPhotoRemoved(false);
    pendingRemovedUrlsRef.current = [];
  };

  const openAddSheet = () => {
    resetFormMedia();
    setEditingLog(null);
    setLogDate(getTodayLocalDate());
    setWeightKg(latestWeight !== null ? String(latestWeight) : '');
    setPullupsMax('');
    setNote('');
    setSheetOpen(true);
  };

  const openEditSheet = item => {
    resetFormMedia();
    setEditingLog(item);
    setLogDate(item.log_date || getTodayLocalDate());
    setWeightKg(item.weight_kg !== null && item.weight_kg !== undefined ? String(item.weight_kg) : '');
    setPullupsMax(item.pullups_max ? String(item.pullups_max) : '');
    setNote(item.note || '');
    setSheetOpen(true);
  };

  const closeSheet = () => {
    resetFormMedia();
    setSheetOpen(false);
  };

  const handlePickPhoto = async file => {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      onShowToast?.('Файл больше 25 МБ');
      return;
    }
    try {
      const compressed = await compressImage(file, 1400, 0.85);
      safeRevokeBlob(draftPhotoRef.current?.preview);
      const preview = URL.createObjectURL(compressed);
      if (editingLog?.photo_url && isSafeHttpUrl(editingLog.photo_url)) {
        pendingRemovedUrlsRef.current = [editingLog.photo_url];
      }
      setDraftPhoto({ blob: compressed, preview });
      setDraftPhotoRemoved(false);
    } catch (err) {
      onShowToast?.('Не удалось обработать фото');
    }
  };

  const handleMarkRemovePhoto = () => {
    safeRevokeBlob(draftPhotoRef.current?.preview);
    setDraftPhoto(null);
    setDraftPhotoRemoved(true);
    if (editingLog?.photo_url && isSafeHttpUrl(editingLog.photo_url)) {
      pendingRemovedUrlsRef.current = [editingLog.photo_url];
    }
  };

  const handleConfirmCrop = blob => {
    safeRevokeBlob(cropSrcRef.current, draftPhotoRef.current?.preview);
    setCropSrc(null);
    if (!blob) return;
    safeRevokeBlob(draftPhotoRef.current?.preview);
    if (editingLog?.photo_url && isSafeHttpUrl(editingLog.photo_url)) {
      pendingRemovedUrlsRef.current = [editingLog.photo_url];
    }
    setDraftPhoto({ blob, preview: URL.createObjectURL(blob) });
    setDraftPhotoRemoved(false);
  };

  const handleSaveLog = async e => {
    e?.preventDefault?.();
    if (savingLog || deletingLog || !currentUser?.id) return;

    const parsedWeight = weightKg.trim() === '' ? null : parseFloat(weightKg);
    const parsedPullups = pullupsMax.trim() === '' ? null : parseInt(pullupsMax, 10);
    if (parsedWeight !== null && (!Number.isFinite(parsedWeight) || parsedWeight <= 0)) {
      onShowToast?.('Введите корректный вес');
      return;
    }
    const hasPhoto = Boolean(draftPhoto?.blob) || (!draftPhotoRemoved && Boolean(editingLog?.photo_url));
    if (
      parsedWeight === null &&
      parsedPullups === null &&
      !note.trim() &&
      !hasPhoto &&
      !(editingLog?.completed_sets > 0)
    ) {
      onShowToast?.('Укажите вес, подтягивания или заметку');
      return;
    }

    setSavingLog(true);
    let uploadedRef = null;
    try {
      let finalPhotoUrl = editingLog?.photo_url || null;
      if (draftPhotoRemoved) finalPhotoUrl = null;
      if (draftPhoto?.blob) {
        uploadedRef = await uploadStorageFile(PROGRESS_BUCKET, currentUser.id, draftPhoto.blob, {
          ext: 'jpg',
          contentType: 'image/jpeg'
        });
        finalPhotoUrl = uploadedRef.publicUrl;
      }

      const payload = {
        log_date: logDate || getTodayLocalDate(),
        weight_kg: parsedWeight,
        pullups_max: Number.isFinite(parsedPullups) ? parsedPullups : null,
        note: note.trim(),
        photo_url: finalPhotoUrl
      };

      if (editingLog) {
        const updated = await updateProgressLog(currentUser.id, editingLog.id, payload);
        const nextLogs = logs
          .map(item => (item.id === editingLog.id ? updated : item))
          .sort((a, b) => String(a.log_date).localeCompare(String(b.log_date)));
        onLogsChange?.(nextLogs, totalLogsCount);
      } else {
        const created = await createProgressLog(currentUser.id, payload);
        const nextLogs = [...logs, created].sort((a, b) =>
          String(a.log_date).localeCompare(String(b.log_date))
        );
        onLogsChange?.(nextLogs, totalLogsCount + 1);
      }

      // Удаляем старый файл только после успешного сохранения в БД
      if (pendingRemovedUrlsRef.current.length) {
        removeKnownMediaUrls(pendingRemovedUrlsRef.current);
      }

      closeSheet();
      onShowToast?.(editingLog ? 'Замер обновлён' : 'Замер сохранён');
    } catch (err) {
      // Rollback загруженного файла при ошибке БД / RLS
      if (uploadedRef) {
        removeStoragePaths(uploadedRef.bucket, [uploadedRef.path]);
      }
      onShowToast?.('Ошибка сохранения: ' + (err?.message || 'попробуйте снова'));
    } finally {
      setSavingLog(false);
    }
  };

  const handleDeleteLog = async () => {
    if (!editingLog || deletingLog || savingLog || !currentUser?.id) return;
    setDeletingLog(true);
    try {
      await deleteProgressLog(currentUser.id, editingLog.id);
      if (editingLog.photo_url && isSafeHttpUrl(editingLog.photo_url)) {
        removeKnownMediaUrls([editingLog.photo_url]);
      }
      const nextLogs = logs.filter(item => item.id !== editingLog.id);
      onLogsChange?.(nextLogs, Math.max(0, totalLogsCount - 1));
      closeSheet();
      onShowToast?.('Запись удалена');
    } catch (err) {
      onShowToast?.('Ошибка удаления: ' + (err?.message || 'попробуйте снова'));
    } finally {
      setDeletingLog(false);
    }
  };

  const chartIdx = Math.max(0, CHART_MODES.findIndex(m => m.id === chartMode));
  const activePreviewUrl = draftPhotoRemoved
    ? null
    : draftPhoto?.preview || (isSafeHttpUrl(editingLog?.photo_url) ? editingLog.photo_url : null);

  return (
    <div className="page-wrap">
      <div className="page-header">
        <div className="page-title-block">
          <div className="page-eyebrow">
            {totalLogsCount > 0 ? `Всего записей: ${totalLogsCount}` : 'Динамика и замеры'}
          </div>
          <h1 className="page-title">Прогресс</h1>
        </div>
        <div className="header-actions">
          <button type="button" className="icon-pill-btn active" onClick={openAddSheet}>
            <Plus size={16} strokeWidth={2.4} />
            <span>Замер</span>
          </button>
        </div>
      </div>

      {!progressLoaded ? (
        <div className="cards-stack">
          <div className="stats-grid">
            <div className="skeleton-block" style={{ height: 86 }} />
            <div className="skeleton-block" style={{ height: 86 }} />
            <div className="skeleton-block" style={{ height: 86 }} />
            <div className="skeleton-block" style={{ height: 86 }} />
          </div>
          <div className="skeleton-block" style={{ height: 220 }} />
        </div>
      ) : (
        <div className="cards-stack">
          {/* KPI Stats Grid */}
          <div className="stats-grid">
            <div className="stat-card is-entering" style={{ '--enter-delay': '0ms' }}>
              <div className="stat-value">{latestWeight !== null ? `${latestWeight} кг` : '—'}</div>
              <div className="stat-label">Текущий вес</div>
              {weightDelta !== null && (
                <div
                  className="stat-sub"
                  style={{ color: weightDelta >= 0 ? 'var(--green)' : 'var(--orange)' }}
                >
                  {weightDelta > 0 ? `+${weightDelta}` : weightDelta} кг к пред.
                </div>
              )}
            </div>
            <div className="stat-card is-entering" style={{ '--enter-delay': '40ms' }}>
              <div className="stat-value">{workoutStats.doneSets}</div>
              <div className="stat-label">Выполнено подходов</div>
              <div className="stat-sub">из {workoutStats.totalSets} в плане</div>
            </div>
            <div className="stat-card is-entering" style={{ '--enter-delay': '80ms' }}>
              <div className="stat-value">{workoutStats.volumeKg} кг</div>
              <div className="stat-label">Тоннаж программы</div>
            </div>
            <div className="stat-card is-entering" style={{ '--enter-delay': '120ms' }}>
              <div className="stat-value">{bestPullups || '—'}</div>
              <div className="stat-label">Макс. подтягивания</div>
            </div>
          </div>

          {/* Interactive Chart Card */}
          <div className="fit-card">
            <div className="chart-card-head">
              <h2 className="chart-card-title">Динамика</h2>
            </div>
            <div className="segmented compact" style={{ '--cols': 3, marginBottom: 12 }}>
              <div className="seg-slider" style={{ '--idx': chartIdx }} />
              {CHART_MODES.map(m => (
                <button
                  key={m.id}
                  type="button"
                  className={`seg-btn ${chartMode === m.id ? 'active' : ''}`}
                  onClick={() => setChartMode(m.id)}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <ProgressChart entries={logs} mode={chartMode} />
          </div>

          {/* Progress Photos Card */}
          <div className="fit-card">
            <div className="chart-card-head">
              <h2 className="chart-card-title">Фото прогресса</h2>
              {photoEntries.length > 0 && (
                <span className="badge gray">{photoEntries.length}</span>
              )}
            </div>
            {photoEntries.length > 0 ? (
              <div className="progress-photos-grid">
                {photoEntries.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    className="progress-photo-btn"
                    onClick={() => onOpenLightbox?.(photoUrls, idx)}
                    aria-label={`Фото прогресса от ${item.log_date}`}
                  >
                    <img src={item.photo_url} alt={`Прогресс ${item.log_date}`} loading="lazy" />
                  </button>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>
                Добавьте фото при замере — оно сожмётся и откроется в полноэкранном просмотре.
              </div>
            )}
          </div>

          {/* History Grouped List */}
          <div>
            <div className="ios-section-label">История замеров и тренировок</div>
            {logs.length === 0 ? (
              <div className="empty-state">
                Записей пока нет — добавьте первый замер или отметьте подходы в тренировке.
              </div>
            ) : (
              <div className="ios-group" style={{ marginBottom: 0 }}>
                {[...logs].reverse().map(item => {
                  const badgeText =
                    item.weight_kg !== null && item.weight_kg !== undefined
                      ? `${item.weight_kg} кг`
                      : `${item.completed_sets || 0} подх.`;
                  const subParts = [];
                  if (item.pullups_max) subParts.push(`Подтягивания: ${item.pullups_max}`);
                  if (Number(item.volume_kg) > 0) subParts.push(`Тоннаж: ${item.volume_kg} кг`);
                  if (item.completed_sets > 0 && item.weight_kg !== null && item.weight_kg !== undefined) {
                    subParts.push(`Подходов: ${item.completed_sets}`);
                  }
                  const hasPhoto = isSafeHttpUrl(item.photo_url);

                  return (
                    <button
                      key={item.id}
                      type="button"
                      className="ios-row"
                      onClick={() => openEditSheet(item)}
                    >
                      <div className="ios-row-left">
                        <div className="ios-row-text">
                          <div className="ios-row-title" style={{ fontWeight: 600 }}>
                            {item.log_date}
                            {item.note ? ` · ${item.note}` : ''}
                          </div>
                          {subParts.length > 0 && (
                            <div className="ios-row-sub">{subParts.join(' · ')}</div>
                          )}
                        </div>
                      </div>
                      <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                        {hasPhoto && <Camera size={14} color="var(--muted)" />}
                        <span className="badge blue">{badgeText}</span>
                        <ChevronRight size={16} color="var(--muted)" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Progress Sheet */}
      <BottomSheet
        open={sheetOpen}
        onClose={closeSheet}
        title={editingLog ? 'Редактировать замер' : 'Новый замер'}
        rightExtra={
          <button
            type="button"
            className="sheet-save-btn"
            onClick={handleSaveLog}
            disabled={savingLog || deletingLog}
          >
            {savingLog ? '...' : 'Сохранить'}
          </button>
        }
      >
        <form className="stack" onSubmit={handleSaveLog}>
          <div className="field-row">
            <div className="field">
              <label>Дата</label>
              <input
                className="input"
                type="date"
                value={logDate}
                onChange={e => setLogDate(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label>Вес (кг)</label>
              <input
                className="input"
                type="number"
                step="0.1"
                min="20"
                max="300"
                inputMode="decimal"
                placeholder="60.5"
                value={weightKg}
                onChange={e => setWeightKg(e.target.value)}
              />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label>Макс. подтягивания</label>
              <input
                className="input"
                type="number"
                min="0"
                max="200"
                inputMode="numeric"
                placeholder="10"
                value={pullupsMax}
                onChange={e => setPullupsMax(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Заметка</label>
              <input
                className="input"
                type="text"
                placeholder="Утром натощак"
                value={note}
                onChange={e => setNote(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label>Фото прогресса (необязательно)</label>
            {activePreviewUrl ? (
              <div className="photo-item">
                <img
                  src={activePreviewUrl}
                  alt="Предпросмотр"
                  onClick={() => onOpenLightbox?.([activePreviewUrl], 0)}
                />
                <button
                  type="button"
                  className="photo-crop-btn"
                  onClick={() => setCropSrc(activePreviewUrl)}
                >
                  <Crop size={13} />
                  <span>Обрезать</span>
                </button>
                <button
                  type="button"
                  className="photo-del-btn"
                  onClick={handleMarkRemovePhoto}
                  aria-label="Удалить фото"
                >
                  <X size={15} />
                </button>
              </div>
            ) : (
              <label className="upload-zone">
                <ImagePlus size={16} />
                <span>Выбрать фото прогресса</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (f) handlePickPhoto(f);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>

          {editingLog && (
            <button
              type="button"
              className="btn danger-soft"
              style={{ marginTop: 4 }}
              onClick={handleDeleteLog}
              disabled={deletingLog || savingLog}
            >
              <Trash2 size={16} />
              <span>{deletingLog ? 'Удаление...' : 'Удалить запись'}</span>
            </button>
          )}
        </form>
      </BottomSheet>

      <ImageCropModal
        open={Boolean(cropSrc)}
        src={cropSrc}
        aspect={null}
        title="Обрезать фото прогресса"
        onCancel={() => {
          safeRevokeBlob(cropSrc, draftPhoto?.preview);
          setCropSrc(null);
        }}
        onConfirm={handleConfirmCrop}
      />
    </div>
  );
}
