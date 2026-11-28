window.FitLogProgress = (function () {
  var logs = [];

  async function load(userId) {
    if (FitLogConfig.isDemoMode()) {
      logs = FitLogAPI.getDemoState().progress || [];
    } else {
      var client = await FitLogAPI.initClient();
      var res = await FitLogAPI.withTimeout(
        client.from('progress_logs').select('*').eq('user_id', userId).order('log_date', { ascending: true })
      );
      if (res.error) throw res.error;
      logs = res.data || [];
    }
    render();
  }

  function render() {
    var root = document.getElementById('view-progress');
    if (!root) return;

    var latest = logs.length ? logs[logs.length - 1] : null;
    var wStats = FitLogWorkouts.getStats();
    var currentWeight = latest && latest.weight_kg ? latest.weight_kg + ' кг' : '60.0 кг';
    var maxPullups = latest && latest.pullups_max ? latest.pullups_max + ' раз' : '—';

    var chartSvg = buildChartSvg(logs);
    var photos = logs.filter(function (l) { return !!l.photo_url; });
    var photosHtml = photos.length
      ? '<div class="photo-grid">' + photos.map(function (p) {
          return '<button type="button" class="photo-thumb-btn" data-lightbox-src="' + escapeAttr(p.photo_url) + '" data-lightbox-cap="' + escapeAttr(p.log_date + (p.weight_kg ? ' · ' + p.weight_kg + ' кг' : '')) + '"><img src="' + escapeAttr(p.photo_url) + '" alt="Прогресс"></button>';
        }).join('') + '</div>'
      : '<p class="exercise-meta" style="margin:6px 0 0;">Добавьте фото при замере — оно сожмётся и откроется в плавном лайтбоксе по клику.</p>';

    var historyHtml = logs.slice().reverse().map(function (item) {
      return (
        '<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:0.5px solid var(--separator);">' +
        '  <div>' +
        '    <div style="font-size:14px;font-weight:600;">' + escapeHtml(item.log_date) + (item.note ? ' · ' + escapeHtml(item.note) : '') + '</div>' +
        '    <div class="exercise-meta">' + (item.pullups_max ? 'Подтягивания: ' + item.pullups_max : '') + '</div>' +
        '  </div>' +
        '  <span class="badge badge-blue">' + (item.weight_kg ? item.weight_kg + ' кг' : 'Фото') + '</span>' +
        '</div>'
      );
    }).join('');

    root.innerHTML =
      '<div class="section-head">' +
      '  <h2 class="section-title">Прогресс</h2>' +
      '  <button type="button" class="btn btn-primary btn-sm" id="btn-add-progress">' + FitLogConfig.ICONS.plus + '<span>Замер</span></button>' +
      '</div>' +
      '<div class="stats-grid">' +
      '  <div class="card stat-card"><div class="stat-label">Текущий вес</div><div class="stat-value">' + escapeHtml(currentWeight) + '</div></div>' +
      '  <div class="card stat-card"><div class="stat-label">Подходов на спину</div><div class="stat-value">' + wStats.backSets + ' / нед</div></div>' +
      '  <div class="card stat-card"><div class="stat-label">Макс. подтягивания</div><div class="stat-value">' + escapeHtml(maxPullups) + '</div></div>' +
      '  <div class="card stat-card"><div class="stat-label">Выполнено подходов</div><div class="stat-value">' + wStats.doneSets + '</div></div>' +
      '</div>' +
      '<div class="card">' +
      '  <h3 class="exercise-title">Динамика веса (кг)</h3>' +
      '  <div class="chart-wrap">' + chartSvg + '</div>' +
      '</div>' +
      '<div class="card">' +
      '  <h3 class="exercise-title">Фото прогресса</h3>' +
      photosHtml +
      '</div>' +
      '<div class="card">' +
      '  <h3 class="exercise-title" style="margin-bottom:6px;">История замеров</h3>' +
      (historyHtml || '<p class="exercise-meta">Замеров пока нет.</p>') +
      '</div>';

    document.getElementById('btn-add-progress').addEventListener('click', openAddModal);
    root.querySelectorAll('[data-lightbox-src]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        FitLogMain.openLightbox(btn.getAttribute('data-lightbox-src'), btn.getAttribute('data-lightbox-cap'));
      });
    });
  }

  function buildChartSvg(items) {
    var weightLogs = items.filter(function (i) { return typeof i.weight_kg === 'number' || (i.weight_kg && !isNaN(parseFloat(i.weight_kg))); });
    if (weightLogs.length < 2) {
      return '<p class="exercise-meta" style="margin:8px 0 0;">Добавьте минимум 2 замера веса для построения графика.</p>';
    }
    var vals = weightLogs.map(function (i) { return parseFloat(i.weight_kg); });
    var minV = Math.min.apply(null, vals) - 1;
    var maxV = Math.max.apply(null, vals) + 1;
    var w = 460;
    var h = 160;
    var padX = 36;
    var padY = 20;

    var pts = weightLogs.map(function (item, idx) {
      var x = padX + (idx / (weightLogs.length - 1)) * (w - padX * 2);
      var y = h - padY - ((parseFloat(item.weight_kg) - minV) / (maxV - minV)) * (h - padY * 2);
      return { x: x.toFixed(1), y: y.toFixed(1), v: parseFloat(item.weight_kg), d: item.log_date.slice(5) };
    });

    var poly = pts.map(function (p) { return p.x + ',' + p.y; }).join(' ');
    var circles = pts.map(function (p) {
      return (
        '<circle cx="' + p.x + '" cy="' + p.y + '" r="4.5" fill="var(--accent)"/>' +
        '<text x="' + p.x + '" y="' + (parseFloat(p.y) - 10) + '" text-anchor="middle" font-size="11" font-weight="600" fill="var(--text)">' + p.v + '</text>' +
        '<text x="' + p.x + '" y="' + (h - 2) + '" text-anchor="middle" font-size="10" fill="var(--text-secondary)">' + p.d + '</text>'
      );
    }).join('');

    return (
      '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" style="display:block;overflow:visible;">' +
      '  <polyline fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="' + poly + '"/>' +
      circles +
      '</svg>'
    );
  }

  function openAddModal() {
    var today = new Date().toISOString().slice(0, 10);
    var html =
      '<form id="progress-add-form">' +
      '  <div class="field-row">' +
      '    <div class="field"><label for="prog-date">Дата</label><input type="date" id="prog-date" value="' + today + '" required></div>' +
      '    <div class="field"><label for="prog-weight">Вес (кг)</label><input type="number" step="0.1" id="prog-weight" placeholder="60.5" required></div>' +
      '  </div>' +
      '  <div class="field-row">' +
      '    <div class="field"><label for="prog-pullups">Макс. подтягивания</label><input type="number" id="prog-pullups" placeholder="10"></div>' +
      '    <div class="field"><label for="prog-note">Заметка</label><input type="text" id="prog-note" placeholder="Утром натощак"></div>' +
      '  </div>' +
      '  <div class="field">' +
      '    <label>Фото прогресса (необязательно)</label>' +
      '    <div class="photo-input-row">' +
      '      <div class="photo-mini" id="prog-photo-mini">' + FitLogConfig.ICONS.camera + '</div>' +
      '      <label class="photo-pick-label" for="prog-photo-file">Выбрать фото</label>' +
      '      <input type="file" id="prog-photo-file" accept="image/*" class="hidden">' +
      '    </div>' +
      '  </div>' +
      '  <button type="submit" class="btn btn-primary btn-block" id="btn-save-prog">Сохранить замер</button>' +
      '</form>';

    FitLogMain.openModal('Новый замер', html);
    var fileInput = document.getElementById('prog-photo-file');
    var mini = document.getElementById('prog-photo-mini');
    var selectedFile = null;

    fileInput.addEventListener('change', async function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      selectedFile = file;
      try {
        var res = await FitLogAPI.compressImage(file, 1280, 0.84);
        mini.innerHTML = '<img src="' + escapeAttr(res.dataUrl) + '" alt="Миниатюра">';
      } catch (e) {}
    });

    document.getElementById('progress-add-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var saveBtn = document.getElementById('btn-save-prog');
      saveBtn.disabled = true;

      try {
        var logDate = document.getElementById('prog-date').value;
        var weightKg = parseFloat(document.getElementById('prog-weight').value);
        var pullupsMax = parseInt(document.getElementById('prog-pullups').value, 10) || null;
        var note = document.getElementById('prog-note').value.trim();
        var photoUrl = '';
        if (selectedFile) {
          photoUrl = await FitLogAPI.uploadMedia(selectedFile, 'progress', 1280);
        }

        if (FitLogConfig.isDemoMode()) {
          var state = FitLogAPI.getDemoState();
          state.progress.push({
            id: 'p-' + Date.now(), log_date: logDate, weight_kg: weightKg, pullups_max: pullupsMax, photo_url: photoUrl, note: note
          });
          FitLogAPI.saveDemoState(state);
          logs = state.progress;
        } else {
          var client = await FitLogAPI.initClient();
          var ses = await client.auth.getSession();
          var uid = ses.data.session.user.id;
          var ins = await client.from('progress_logs').insert({
            user_id: uid, log_date: logDate, weight_kg: weightKg, pullups_max: pullupsMax, photo_url: photoUrl, note: note
          }).select().single();
          if (ins.error) throw ins.error;
          logs.push(ins.data);
        }

        FitLogMain.closeModal();
        render();
        FitLogMain.toast('Замер сохранён');
      } catch (err) {
        FitLogMain.toast('Ошибка сохранения замера');
      } finally {
        saveBtn.disabled = false;
      }
    });
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function escapeAttr(str) { return escapeHtml(str); }

  return { load: load, render: render };
})();
