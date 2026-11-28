window.FitLogAPI = (function () {
  var supabaseClient = null;
  var DEMO_STORAGE_KEY = 'fitlog_demo_state_v1';

  function withTimeout(promise, ms) {
    return Promise.race([
      promise,
      new Promise(function (_, reject) {
        setTimeout(function () {
          reject(new Error('TIMEOUT'));
        }, ms || FitLogConfig.SUPABASE_TIMEOUT_MS);
      })
    ]);
  }

  function loadScript(url) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.onload = function () {
        if (window.supabase && window.supabase.createClient) {
          resolve(window.supabase);
        } else {
          reject(new Error('SDK_INIT_FAILED'));
        }
      };
      script.onerror = function () {
        reject(new Error('SDK_LOAD_FAILED'));
      };
      document.head.appendChild(script);
    });
  }

  function loadSupabaseSDK() {
    if (window.supabase && window.supabase.createClient) {
      return Promise.resolve(window.supabase);
    }
    var urls = [
      'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js',
      'https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.min.js'
    ];
    return withTimeout(loadScript(urls[0]), 3500)
      .catch(function () { return withTimeout(loadScript(urls[1]), 6000); });
  }

  async function initClient() {
    if (FitLogConfig.isDemoMode()) {
      return null;
    }
    if (supabaseClient) return supabaseClient;
    var sdk = await loadSupabaseSDK();
    supabaseClient = sdk.createClient(FitLogConfig.SUPABASE_URL, FitLogConfig.SUPABASE_ANON_KEY);
    return supabaseClient;
  }

  function getDemoState() {
    try {
      var raw = localStorage.getItem(DEMO_STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    var initial = {
      user: { id: 'demo-user', email: 'athlete@fitlog.app' },
      profile: {
        id: 'demo-user',
        display_name: 'Атлет',
        role_badge: 'Атлет · 183 см',
        avatar_url: '',
        height_cm: 183
      },
      days: JSON.parse(JSON.stringify(FitLogConfig.DEFAULT_PROGRAM)),
      progress: [
        { id: 'p-1', log_date: '2026-11-10', weight_kg: 59.5, pullups_max: 8, photo_url: '', note: 'Старт программы' },
        { id: 'p-2', log_date: '2026-11-18', weight_kg: 60.0, pullups_max: 9, photo_url: '', note: 'Уверенный хват' },
        { id: 'p-3', log_date: '2026-11-27', weight_kg: 60.6, pullups_max: 10, photo_url: '', note: 'Готов к +2 кг в рюкзаке' }
      ],
      bugs: [],
      signedIn: true
    };
    saveDemoState(initial);
    return initial;
  }

  function saveDemoState(state) {
    try {
      localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
    } catch (e) {}
  }

  function compressImage(file, maxSize, quality) {
    return new Promise(function (resolve, reject) {
      if (!file) return reject(new Error('Файл не выбран'));
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          var w = img.width;
          var h = img.height;
          if (w > maxSize || h > maxSize) {
            if (w >= h) {
              h = Math.round((h * maxSize) / w);
              w = maxSize;
            } else {
              w = Math.round((w * maxSize) / h);
              h = maxSize;
            }
          }
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          var dataUrl = canvas.toDataURL('image/jpeg', quality || 0.84);
          canvas.toBlob(
            function (blob) {
              resolve({ blob: blob, dataUrl: dataUrl });
            },
            'image/jpeg',
            quality || 0.84
          );
        };
        img.onerror = function () {
          reject(new Error('Не удалось прочитать изображение'));
        };
        img.src = ev.target.result;
      };
      reader.onerror = function () {
        reject(new Error('Ошибка чтения файла'));
      };
      reader.readAsDataURL(file);
    });
  }

  async function uploadMedia(file, folder, maxSize) {
    var compressed = await compressImage(file, maxSize, 0.84);
    if (FitLogConfig.isDemoMode()) {
      return compressed.dataUrl;
    }
    var client = await initClient();
    var sessionRes = await withTimeout(client.auth.getSession());
    var user = sessionRes.data && sessionRes.data.session && sessionRes.data.session.user;
    if (!user) throw new Error('Требуется авторизация');
    var filePath = user.id + '/' + folder + '/' + Date.now() + '.jpg';
    var up = await withTimeout(
      client.storage.from(FitLogConfig.STORAGE_BUCKET).upload(filePath, compressed.blob, {
        contentType: 'image/jpeg',
        upsert: true
      })
    );
    if (up.error) throw up.error;
    var pub = client.storage.from(FitLogConfig.STORAGE_BUCKET).getPublicUrl(filePath);
    return pub.data.publicUrl;
  }

  function translateAuthError(msg) {
    if (!msg) return 'Произошла ошибка. Попробуйте ещё раз.';
    var lower = String(msg).toLowerCase();
    if (lower.includes('invalid login credentials')) return 'Неверная почта или пароль.';
    if (lower.includes('email not confirmed')) return 'Почта ещё не подтверждена. Проверьте входящие письма.';
    if (lower.includes('user already registered')) return 'Аккаунт с такой почтой уже зарегистрирован.';
    if (lower.includes('password should be at least')) return 'Пароль должен содержать минимум 6 символов.';
    if (lower.includes('unable to validate email')) return 'Введите корректный адрес электронной почты.';
    if (lower.includes('rate limit')) return 'Слишком много попыток. Подождите немного.';
    if (lower.includes('timeout')) return 'Превышено время ожидания ответа сервера.';
    return msg;
  }

  return {
    withTimeout: withTimeout,
    initClient: initClient,
    getDemoState: getDemoState,
    saveDemoState: saveDemoState,
    compressImage: compressImage,
    uploadMedia: uploadMedia,
    translateAuthError: translateAuthError
  };
})();
