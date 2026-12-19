import { supabase } from '../lib/supabase';

export const AVATARS_BUCKET = 'avatars';
export const PROGRESS_BUCKET = 'progress-photos';
export const BUG_MEDIA_BUCKET = 'bug-media';
export const LEGACY_MEDIA_BUCKET = 'fitlog-media';

const ALL_KNOWN_BUCKETS = [AVATARS_BUCKET, PROGRESS_BUCKET, BUG_MEDIA_BUCKET, LEGACY_MEDIA_BUCKET];

export async function compressImage(file, maxSize = 1280, quality = 0.84) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('Файл не выбран'));
      return;
    }
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      const maxDim = Math.max(width, height);
      if (maxDim > maxSize) {
        const ratio = maxSize / maxDim;
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        blob => (blob ? resolve(blob) : reject(new Error('Не удалось сжать фото'))),
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось прочитать изображение'));
    };
    img.src = url;
  });
}

export function buildUniqueStoragePath(userId, ext = 'jpg') {
  const safeExt = String(ext || 'jpg').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
  return `${userId}/${Date.now()}_${Math.random().toString(36).slice(2)}.${safeExt}`;
}

export function extractStoragePath(publicUrl, bucket) {
  if (typeof publicUrl !== 'string' || !bucket) return null;
  const marker = `/storage/v1/object/public/${bucket}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  const raw = publicUrl.slice(idx + marker.length).split(/[?#]/)[0];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch (e) {
    return raw;
  }
}

export async function removeStoragePaths(bucket, paths = []) {
  if (!bucket || !Array.isArray(paths) || !paths.length) return;
  const unique = [...new Set(paths.map(p => (typeof p === 'string' ? p.trim() : '')).filter(Boolean))];
  if (!unique.length) return;
  try {
    await supabase.storage.from(bucket).remove(unique);
  } catch (e) {}
}

export async function removeStorageUrls(bucket, urls = []) {
  if (!bucket || !Array.isArray(urls) || !urls.length) return;
  const paths = urls.map(u => extractStoragePath(u, bucket)).filter(Boolean);
  if (!paths.length) return;
  await removeStoragePaths(bucket, paths);
}

export async function removeKnownMediaUrls(urls = []) {
  if (!Array.isArray(urls) || !urls.length) return;
  await Promise.all(ALL_KNOWN_BUCKETS.map(bucket => removeStorageUrls(bucket, urls)));
}

export async function uploadStorageFile(
  bucket,
  userId,
  body,
  { ext = 'jpg', contentType = 'image/jpeg', cacheControl = '31536000' } = {}
) {
  if (!userId) throw new Error('Требуется авторизация');
  const path = buildUniqueStoragePath(userId, ext);
  const { error } = await supabase.storage.from(bucket).upload(path, body, {
    contentType,
    cacheControl,
    upsert: false
  });

  if (error && /bucket not found|not found/i.test(error.message || '') && bucket !== LEGACY_MEDIA_BUCKET) {
    const fallbackPath = `${userId}/${bucket}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
    const fb = await supabase.storage.from(LEGACY_MEDIA_BUCKET).upload(fallbackPath, body, {
      contentType,
      cacheControl,
      upsert: false
    });
    if (fb.error) throw fb.error;
    const { data: pub } = supabase.storage.from(LEGACY_MEDIA_BUCKET).getPublicUrl(fallbackPath);
    return { bucket: LEGACY_MEDIA_BUCKET, path: fallbackPath, publicUrl: pub.publicUrl };
  }

  if (error) throw error;
  const { data: pub } = supabase.storage.from(bucket).getPublicUrl(path);
  return { bucket, path, publicUrl: pub.publicUrl };
}
