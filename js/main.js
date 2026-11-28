window.FitLogMain = (function () {
  var currentView = 'workouts';
  var currentUser = null;

  function hydrateIcons() {
    var menuBtn = document.getElementById('btn-menu');
    if (menuBtn) menuBtn.innerHTML = FitLogConfig.ICONS.menu;

    var modalClose = document.getElementById('modal-close');
    if (modalClose) modalClose.innerHTML = FitLogConfig.ICONS.close;

    var lbClose = document.getElementById('lightbox-close');
    if (lbClose) lbClose.innerHTML = FitLogConfig.ICONS.close;

    updateThemeIcon();

    document.querySelectorAll('[data-icon]').forEach(function (el) {
      var key = el.getAttribute('data-icon');
      if (FitLogConfig.ICONS[key]) el.innerHTML = FitLogConfig.ICONS[key];
    });
  }

  function updateThemeIcon() {
    var btn = document.getElementById('btn-theme');
    if (!btn) return;
    var theme = document.documentElement.getAttribute('data-theme') || 'light';
    btn.innerHTML = theme === 'dark' ? FitLogConfig.ICONS.sun : FitLogConfig.ICONS.moon;
  }

  function toggleTheme() {
    var cur = document.documentElement.getAttribute('data-theme') || 'light';
    var next = cur === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem('fitlog_theme', next);
      sessionStorage.setItem('fitlog_active_view', currentView);
    } catch (e) {}

    if (window.location && window.location.protocol !== 'about:' && !window.frameElement) {
      window.location.reload();
    } else {
      document.documentElement.setAttribute('data-theme', next);
      var meta = document.getElementById('meta-theme-color');
      if (meta) meta.setAttribute('content', next === 'dark' ? '#000000' : '#f5f5f7');
      updateThemeIcon();
    }
  }

  function switchView(viewName) {
    currentView = viewName;
    try { sessionStorage.setItem('fitlog_active_view', viewName); } catch (e) {}

    document.querySelectorAll('.view-section').forEach(function (sec) {
      sec.classList.toggle('hidden', sec.id !== 'view-' + viewName);
    });

    var dockButtons = document.querySelectorAll('.dock-btn');
    var dockPill = document.getElementById('dock-pill');
    var isMainTab = viewName === 'workouts' || viewName === 'progress';

    dockButtons.forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === viewName);
    });

    if (dockPill) {
      if (!isMainTab) {
        dockPill.classList.add('hidden-pill');
      } else {
        dockPill.classList.remove('hidden-pill');
        dockPill.style.transform = viewName === 'progress' ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)';
      }
    }

    if (viewName === 'progress') FitLogProgress.render();
    window.scrollTo(0, 0);
    if (viewName === 'bug') renderBugView();
    closeDropdown();
  }

  function renderBugView() {
    var root = document.getElementById('view-bug');
    if (!root) return;
    root.innerHTML =
      '<div class="section-head"><h2 class="section-title">Отправить баг</h2></div>' +
      '<div class="card">' +
      '  <form id="bug-report-form">' +
      '    <div class="field">' +
      '      <label for="bug-text">Опишите проблему</label>' +
      '      <textarea id="bug-text" placeholder="Что пошло не так и на каком экране..." required></textarea>' +
      '    </div>' +
      '    <button type="submit" class="btn btn-primary btn-block" id="btn-send-bug">Отправить</button>' +
      '  </form>' +
      '</div>';

    document.getElementById('bug-report-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var text = document.getElementById('bug-text').value.trim();
      if (!text) return;
      var btn = document.getElementById('btn-send-bug');
      btn.disabled = true;
      try {
        if (FitLogConfig.isDemoMode()) {
          var state = FitLogAPI.getDemoState();
          state.bugs.push({ id: Date.now(), description: text, created_at: new Date().toISOString() });
          FitLogAPI.saveDemoState(state);
        } else {
          var client = await FitLogAPI.initClient();
          await FitLogAPI.withTimeout(
            client.from('bug_reports').insert({
              user_id: currentUser ? currentUser.id : null,
              description: text,
              app_version: FitLogConfig.APP_VERSION
            })
          );
        }
        document.getElementById('bug-text').value = '';
        toast('Отчёт отправлен. Спасибо!');
        switchView('workouts');
      } catch (err) {
        toast('Не удалось отправить отчёт');
      } finally {
        btn.disabled = false;
      }
    });
  }

  function closeDropdown() {
    var dd = document.getElementById('top-dropdown');
    var btn = document.getElementById('btn-menu');
    if (dd) dd.classList.add('hidden');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function openModal(title, bodyHtml) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    var backdrop = document.getElementById('modal-backdrop');
    backdrop.classList.remove('hidden');
    backdrop.setAttribute('aria-hidden', 'false');
  }

  function closeModal() {
    var backdrop = document.getElementById('modal-backdrop');
    backdrop.classList.add('hidden');
    backdrop.setAttribute('aria-hidden', 'true');
  }

  function openLightbox(src, caption) {
    var lb = document.getElementById('lightbox');
    document.getElementById('lightbox-img').src = src;
    document.getElementById('lightbox-caption').textContent = caption || '';
    lb.classList.remove('hidden');
    lb.setAttribute('aria-hidden', 'false');
  }

  function closeLightbox() {
    var lb = document.getElementById('lightbox');
    lb.classList.add('hidden');
    lb.setAttribute('aria-hidden', 'true');
  }

  function toast(msg) {
    var container = document.getElementById('toast-container');
    if (!container) return;
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(function () {
      el.remove();
    }, 2800);
  }

  async function enterApp(user) {
    currentUser = user;
    var profile = null;
    if (FitLogConfig.isDemoMode()) {
      profile = FitLogAPI.getDemoState().profile;
    } else {
      var client = await FitLogAPI.initClient();
      var pRes = await FitLogAPI.withTimeout(
        client.from('profiles').select('*').eq('id', user.id).maybeSingle()
      );
      profile = pRes.data || {
        id: user.id,
        display_name: (user.user_metadata && user.user_metadata.display_name) || 'Атлет',
        role_badge: 'Атлет',
        avatar_url: ''
      };
    }

    try {
      await FitLogWorkouts.load(user.id, function () { FitLogProgress.render(); });
    } catch (e) {
      toast('Не удалось загрузить тренировки: проверьте SQL-схему');
    }
    try {
      await FitLogProgress.load(user.id);
    } catch (e) {}
    FitLogProfile.render(profile, handleLogout);

    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('splash-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');

    var restored = 'workouts';
    try { restored = sessionStorage.getItem('fitlog_active_view') || 'workouts'; } catch (e) {}
    switchView(restored);
  }

  async function handleLogout() {
    if (FitLogConfig.isDemoMode()) {
      var state = FitLogAPI.getDemoState();
      state.signedIn = false;
      FitLogAPI.saveDemoState(state);
    } else {
      try {
        var client = await FitLogAPI.initClient();
        await client.auth.signOut();
      } catch (e) {}
    }
    try { localStorage.removeItem('sb-' + (FitLogConfig.SUPABASE_URL.split('//')[1] || '').split('.')[0] + '-auth-token'); } catch (e) {}
    document.getElementById('splash-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.add('hidden');
    document.getElementById('auth-screen').classList.remove('hidden');
    toast('Вы вышли из аккаунта');
  }

  async function boot() {
    hydrateIcons();
    FitLogAuth.init(enterApp);

    var splash = document.getElementById('splash-screen');
    var spinner = document.getElementById('splash-spinner');
    var errBox = document.getElementById('splash-error');
    splash.classList.remove('hidden');
    spinner.classList.remove('hidden');
    errBox.classList.add('hidden');

    try {
      if (FitLogConfig.isDemoMode()) {
        var state = FitLogAPI.getDemoState();
        if (state.signedIn) {
          await enterApp(state.user);
        } else {
          splash.classList.add('hidden');
          document.getElementById('auth-screen').classList.remove('hidden');
        }
        return;
      }

      var client = await FitLogAPI.initClient();
      var sessionRes = await FitLogAPI.withTimeout(client.auth.getSession());
      var session = sessionRes.data && sessionRes.data.session;
      if (session && session.user) {
        await enterApp(session.user);
      } else {
        splash.classList.add('hidden');
        document.getElementById('auth-screen').classList.remove('hidden');
      }
    } catch (err) {
      spinner.classList.add('hidden');
      var errText = errBox.querySelector('.splash-error-text');
      if (errText) {
        var msg = (err && err.message) || '';
        if (msg === 'TIMEOUT') {
          errText.textContent = 'Сервер не отвечает дольше 8 секунд. Проверьте соединение или войдите заново.';
        } else if (msg === 'SDK_LOAD_FAILED' || msg === 'SDK_INIT_FAILED') {
          errText.textContent = 'Не удалось загрузить библиотеку Supabase. Проверьте интернет или отключите блокировщик.';
        } else {
          errText.textContent = 'Ошибка подключения: ' + (msg || 'неизвестная ошибка');
        }
      }
      errBox.classList.remove('hidden');
    }
  }

  function bindGlobalUI() {
    document.getElementById('btn-menu').addEventListener('click', function (e) {
      e.stopPropagation();
      var dd = document.getElementById('top-dropdown');
      var open = dd.classList.contains('hidden');
      dd.classList.toggle('hidden', !open);
      this.setAttribute('aria-expanded', open ? 'true' : 'false');
    });

    document.addEventListener('click', function (e) {
      var dd = document.getElementById('top-dropdown');
      if (dd && !dd.classList.contains('hidden') && !e.target.closest('.topbar-left')) {
        closeDropdown();
      }
    });

    document.querySelectorAll('[data-nav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchView(btn.getAttribute('data-nav'));
      });
    });

    document.querySelectorAll('[data-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchView(btn.getAttribute('data-tab'));
      });
    });

    document.getElementById('btn-theme').addEventListener('click', toggleTheme);
    document.getElementById('modal-close').addEventListener('click', closeModal);
    document.getElementById('modal-backdrop').addEventListener('click', function (e) {
      if (e.target === this) closeModal();
    });
    document.getElementById('lightbox-close').addEventListener('click', closeLightbox);
    document.getElementById('lightbox').addEventListener('click', function (e) {
      if (e.target === this) closeLightbox();
    });
    document.getElementById('btn-splash-retry').addEventListener('click', boot);
    document.getElementById('btn-splash-reset').addEventListener('click', handleLogout);
  }

  document.addEventListener('DOMContentLoaded', function () {
    bindGlobalUI();
    boot();
  });

  return {
    openModal: openModal,
    closeModal: closeModal,
    openLightbox: openLightbox,
    toast: toast
  };
})();
