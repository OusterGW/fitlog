window.FitLogAuth = (function () {
  var mode = 'login';

  function init(onSuccess) {
    var tabs = document.querySelectorAll('[data-auth-mode]');
    var pill = document.getElementById('auth-tab-pill');
    var nameField = document.getElementById('auth-name-field');
    var submitBtn = document.getElementById('auth-submit-btn');
    var form = document.getElementById('auth-form');
    var notice = document.getElementById('auth-notice');
    var demoHint = document.getElementById('demo-badge-hint');

    if (FitLogConfig.isDemoMode() && demoHint) {
      demoHint.textContent = 'Локальный режим: можно войти с любыми данными.';
      demoHint.classList.remove('hidden');
    }

    function setMode(nextMode) {
      mode = nextMode;
      tabs.forEach(function (btn) {
        var active = btn.getAttribute('data-auth-mode') === mode;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      if (pill) {
        pill.style.transform = mode === 'register' ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 0, 0)';
      }
      if (nameField) nameField.classList.toggle('hidden', mode !== 'register');
      if (submitBtn) submitBtn.textContent = mode === 'register' ? 'Создать аккаунт' : 'Войти';
      hideNotice();
    }

    function showNotice(text, isInfo) {
      if (!notice) return;
      notice.textContent = text;
      notice.classList.toggle('info', !!isInfo);
      notice.classList.remove('hidden');
    }

    function hideNotice() {
      if (notice) notice.classList.add('hidden');
    }

    tabs.forEach(function (btn) {
      btn.addEventListener('click', function () {
        setMode(btn.getAttribute('data-auth-mode'));
      });
    });

    if (form) {
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        hideNotice();
        var email = document.getElementById('auth-email').value.trim();
        var password = document.getElementById('auth-password').value;
        var name = document.getElementById('auth-name').value.trim();

        if (!email || !password) {
          showNotice('Заполните почту и пароль.');
          return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = mode === 'register' ? 'Создание...' : 'Вход...';
        try {
          if (FitLogConfig.isDemoMode()) {
            var state = FitLogAPI.getDemoState();
            state.signedIn = true;
            state.user.email = email;
            if (mode === 'register' && name) state.profile.display_name = name;
            FitLogAPI.saveDemoState(state);
            await onSuccess(state.user);
            return;
          }

          var client = await FitLogAPI.initClient();
          if (mode === 'login') {
            var res = await FitLogAPI.withTimeout(client.auth.signInWithPassword({ email: email, password: password }));
            if (res.error) throw res.error;
            await onSuccess(res.data.user);
          } else {
            var reg = await FitLogAPI.withTimeout(
              client.auth.signUp({
                email: email,
                password: password,
                options: { data: { display_name: name || 'Атлет' } }
              })
            );
            if (reg.error) throw reg.error;
            if (!reg.data.session) {
              showNotice('Мы отправили письмо для подтверждения почты. Подтвердите адрес и войдите.', true);
            } else {
              await onSuccess(reg.data.user);
            }
          }
        } catch (err) {
          showNotice(FitLogAPI.translateAuthError(err && err.message));
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = mode === 'register' ? 'Создать аккаунт' : 'Войти';
        }
      });
    }
  }

  return { init: init };
})();
