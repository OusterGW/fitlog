window.FitLogProfile = (function () {
  var currentProfile = null;
  var onLogoutCb = null;

  function render(profile, onLogout) {
    currentProfile = profile;
    if (onLogout) onLogoutCb = onLogout;
    var root = document.getElementById('view-profile');
    if (!root) return;

    var initials = (profile.display_name || 'А').trim().charAt(0).toUpperCase();
    var avatarHtml = profile.avatar_url
      ? '<img src="' + escapeAttr(profile.avatar_url) + '" alt="Аватар">'
      : '<span>' + escapeHtml(initials) + '</span>';

    var roleHtml = profile.role_badge
      ? '<span class="badge badge-blue">' + escapeHtml(profile.role_badge) + '</span>'
      : '';

    root.innerHTML =
      '<div class="card profile-center">' +
      '  <div class="profile-avatar" id="profile-avatar-view" title="Открыть фото">' + avatarHtml + '</div>' +
      '  <h2 class="profile-name">' + escapeHtml(profile.display_name || 'Атлет') + '</h2>' +
      roleHtml +
      '  <div class="profile-actions">' +
      '    <button type="button" class="btn btn-primary btn-edit" id="btn-edit-profile">Изменить</button>' +
      '    <button type="button" class="btn btn-danger btn-logout" id="btn-logout-profile">Выйти</button>' +
      '  </div>' +
      '</div>';

    var avatarEl = document.getElementById('profile-avatar-view');
    if (avatarEl && profile.avatar_url) {
      avatarEl.addEventListener('click', function () {
        FitLogMain.openLightbox(profile.avatar_url, profile.display_name || 'Профиль');
      });
    }

    document.getElementById('btn-edit-profile').addEventListener('click', openEditModal);
    document.getElementById('btn-logout-profile').addEventListener('click', function () {
      if (onLogoutCb) onLogoutCb();
    });
  }

  function openEditModal() {
    var tempAvatar = currentProfile.avatar_url || '';
    var initials = (currentProfile.display_name || 'А').trim().charAt(0).toUpperCase();

    var html =
      '<form id="profile-edit-form">' +
      '  <div class="field">' +
      '    <label>Фото профиля</label>' +
      '    <div class="photo-input-row">' +
      '      <div class="photo-mini" id="edit-avatar-mini">' +
      (tempAvatar ? '<img src="' + escapeAttr(tempAvatar) + '" alt="Миниатюра">' : '<span>' + escapeHtml(initials) + '</span>') +
      '      </div>' +
      '      <label class="photo-pick-label" for="edit-avatar-file">Выбрать фото</label>' +
      '      <input type="file" id="edit-avatar-file" accept="image/*" class="hidden">' +
      '      <button type="button" id="btn-remove-avatar" class="btn btn-danger btn-sm' + (tempAvatar ? '' : ' hidden') + '">Удалить</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="edit-display-name">Имя</label>' +
      '    <input type="text" id="edit-display-name" value="' + escapeAttr(currentProfile.display_name || '') + '" required>' +
      '  </div>' +
      '  <button type="submit" class="btn btn-primary btn-block" id="btn-save-profile">Сохранить</button>' +
      '</form>';

    FitLogMain.openModal('Редактировать профиль', html);

    var fileInput = document.getElementById('edit-avatar-file');
    var mini = document.getElementById('edit-avatar-mini');
    var removeBtn = document.getElementById('btn-remove-avatar');
    var selectedFile = null;
    var removed = false;

    fileInput.addEventListener('change', async function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      selectedFile = file;
      removed = false;
      try {
        var res = await FitLogAPI.compressImage(file, 500, 0.85);
        tempAvatar = res.dataUrl;
        mini.innerHTML = '<img src="' + escapeAttr(tempAvatar) + '" alt="Миниатюра">';
        removeBtn.classList.remove('hidden');
      } catch (err) {
        FitLogMain.toast('Не удалось обработать фото');
      }
    });

    removeBtn.addEventListener('click', function () {
      selectedFile = null;
      removed = true;
      tempAvatar = '';
      mini.innerHTML = '<span>' + escapeHtml(initials) + '</span>';
      removeBtn.classList.add('hidden');
    });

    document.getElementById('profile-edit-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var saveBtn = document.getElementById('btn-save-profile');
      var newName = document.getElementById('edit-display-name').value.trim();
      if (!newName) return;
      saveBtn.disabled = true;

      try {
        var finalAvatar = currentProfile.avatar_url || '';
        if (removed) finalAvatar = '';
        if (selectedFile) {
          finalAvatar = await FitLogAPI.uploadMedia(selectedFile, 'avatars', 500);
        }

        if (FitLogConfig.isDemoMode()) {
          var state = FitLogAPI.getDemoState();
          state.profile.display_name = newName;
          state.profile.avatar_url = finalAvatar;
          FitLogAPI.saveDemoState(state);
          currentProfile = state.profile;
        } else {
          var client = await FitLogAPI.initClient();
          var up = await FitLogAPI.withTimeout(
            client.from('profiles').upsert({
              id: currentProfile.id,
              display_name: newName,
              avatar_url: finalAvatar,
              updated_at: new Date().toISOString()
            })
          );
          if (up.error) throw up.error;
          currentProfile.display_name = newName;
          currentProfile.avatar_url = finalAvatar;
        }

        FitLogMain.closeModal();
        render(currentProfile, onLogoutCb);
        FitLogMain.toast('Профиль обновлён');
      } catch (err) {
        FitLogMain.toast('Ошибка сохранения профиля');
      } finally {
        saveBtn.disabled = false;
      }
    });
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function escapeAttr(str) {
    return escapeHtml(str);
  }

  return { render: render };
})();
