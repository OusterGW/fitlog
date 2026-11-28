window.FitLogWorkouts = (function () {
  var days = [];
  var activeDayId = null;
  var timerSec = 0;
  var timerInterval = null;
  var onDataChangeCb = null;

  async function load(userId, onDataChange) {
    if (onDataChange) onDataChangeCb = onDataChange;
    if (FitLogConfig.isDemoMode()) {
      var state = FitLogAPI.getDemoState();
      days = state.days || [];
    } else {
      var client = await FitLogAPI.initClient();
      var dRes = await FitLogAPI.withTimeout(
        client.from('workout_days').select('*').eq('user_id', userId).order('sort_order', { ascending: true })
      );
      if (dRes.error) throw dRes.error;
      if (!dRes.data || dRes.data.length === 0) {
        days = await seedDefaultDays(client, userId);
      } else {
        var eRes = await FitLogAPI.withTimeout(
          client.from('exercises').select('*').eq('user_id', userId).order('sort_order', { ascending: true })
        );
        if (eRes.error) throw eRes.error;
        days = dRes.data.map(function (d) {
          return {
            id: d.id,
            title: d.title,
            focus: d.focus,
            exercises: (eRes.data || []).filter(function (ex) { return ex.day_id === d.id; })
          };
        });
      }
    }

    if (!activeDayId || !days.some(function (d) { return d.id === activeDayId; })) {
      activeDayId = days.length ? days[0].id : null;
    }
    render();
  }

  async function seedDefaultDays(client, userId) {
    var seeded = [];
    for (var i = 0; i < FitLogConfig.DEFAULT_PROGRAM.length; i++) {
      var tpl = FitLogConfig.DEFAULT_PROGRAM[i];
      var dIns = await client.from('workout_days').insert({
        user_id: userId,
        title: tpl.title,
        focus: tpl.focus,
        sort_order: i
      }).select().single();
      if (dIns.error) throw dIns.error;
      var exRows = tpl.exercises.map(function (ex, idx) {
        return {
          user_id: userId,
          day_id: dIns.data.id,
          name: ex.name,
          muscle_group: ex.muscle_group,
          target_sets: ex.target_sets,
          target_reps: ex.target_reps,
          rest_sec: ex.rest_sec,
          sort_order: idx,
          sets_data: ex.sets_data
        };
      });
      var eIns = await client.from('exercises').insert(exRows).select();
      if (eIns.error) throw eIns.error;
      seeded.push({
        id: dIns.data.id,
        title: dIns.data.title,
        focus: dIns.data.focus,
        exercises: eIns.data
      });
    }
    return seeded;
  }

  function persistDemo() {
    if (!FitLogConfig.isDemoMode()) return;
    var state = FitLogAPI.getDemoState();
    state.days = days;
    FitLogAPI.saveDemoState(state);
  }

  function formatTime(sec) {
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function startTimer(sec) {
    if (timerInterval) clearInterval(timerInterval);
    timerSec = sec;
    updateTimerUI();
    timerInterval = setInterval(function () {
      if (timerSec <= 1) {
        clearInterval(timerInterval);
        timerInterval = null;
        timerSec = 0;
        updateTimerUI();
        FitLogMain.toast('Отдых завершён — следующий подход');
        return;
      }
      timerSec -= 1;
      updateTimerUI();
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) clearInterval(timerInterval);
    timerInterval = null;
    timerSec = 0;
    updateTimerUI();
  }

  function updateTimerUI() {
    var el = document.getElementById('rest-timer-readout');
    if (el) el.textContent = formatTime(timerSec);
  }

  function getActiveDay() {
    return days.find(function (d) { return d.id === activeDayId; }) || days[0] || null;
  }

  function getMuscleBadgeClass(group) {
    if (group === 'Спина') return 'badge-blue';
    if (group === 'Выносливость' || group === 'Пресс') return 'badge-green';
    if (group === 'Плечи' || group === 'Грудь') return 'badge-orange';
    return 'badge-blue';
  }

  function getDayCompletion(day) {
    var total = 0;
    var done = 0;
    if (day && day.exercises) {
      day.exercises.forEach(function (ex) {
        (ex.sets_data || []).forEach(function (st) {
          total += 1;
          if (st.done) done += 1;
        });
      });
    }
    return { total: total, done: done, pct: total ? Math.round((done / total) * 100) : 0 };
  }

  function render() {
    var root = document.getElementById('view-workouts');
    if (!root) return;
    var day = getActiveDay();
    var comp = getDayCompletion(day);

    var daysHtml = days.map(function (d) {
      var active = day && d.id === day.id ? ' active' : '';
      return '<button type="button" class="day-pill' + active + '" data-day-id="' + escapeAttr(d.id) + '">' + escapeHtml(d.title) + '</button>';
    }).join('') + '<button type="button" class="day-pill" id="btn-add-day" title="Добавить день">+</button>';

    var summaryHtml = day
      ? '<div class="card workout-summary">' +
        '  <div class="workout-summary-top">' +
        '    <span class="workout-summary-title">' + escapeHtml(day.focus || day.title) + '</span>' +
        '    <span class="workout-summary-count" id="day-comp-count">' + comp.done + ' / ' + comp.total + '</span>' +
        '  </div>' +
        '  <div class="progress-track"><div class="progress-fill" id="day-comp-fill" style="width:' + comp.pct + '%;"></div></div>' +
        '</div>'
      : '';

    var timerHtml =
      '<div class="card timer-card">' +
      '  <div class="timer-left">' +
      '    <span class="timer-label">Таймер отдыха</span>' +
      '    <span class="timer-readout" id="rest-timer-readout">' + formatTime(timerSec) + '</span>' +
      '  </div>' +
      '  <div class="timer-actions">' +
      '    <button type="button" class="btn btn-secondary btn-sm" data-timer="60">60с</button>' +
      '    <button type="button" class="btn btn-secondary btn-sm" data-timer="90">90с</button>' +
      '    <button type="button" class="btn btn-secondary btn-sm" data-timer="120">2м</button>' +
      '    <button type="button" class="btn btn-danger btn-sm" id="btn-timer-stop">Сброс</button>' +
      '  </div>' +
      '</div>';

    var exHtml = '';
    if (day) {
      exHtml = day.exercises.map(function (ex, exIdx) {
        var sets = ex.sets_data || [];
        var setsRows = sets.map(function (st, sIdx) {
          return (
            '<div class="set-row">' +
            '  <span class="set-num">' + (sIdx + 1) + '</span>' +
            '  <div class="stepper">' +
            '    <button type="button" class="stepper-btn" data-step="-0.5" data-ex-id="' + escapeAttr(ex.id) + '" data-set-idx="' + sIdx + '" data-field="weight" aria-label="Уменьшить вес">' + FitLogConfig.ICONS.minus + '</button>' +
            '    <input type="number" step="0.5" min="0" class="set-input" data-ex-id="' + escapeAttr(ex.id) + '" data-set-idx="' + sIdx + '" data-field="weight" value="' + (st.weight !== undefined ? st.weight : 0) + '" aria-label="Вес кг">' +
            '    <button type="button" class="stepper-btn" data-step="0.5" data-ex-id="' + escapeAttr(ex.id) + '" data-set-idx="' + sIdx + '" data-field="weight" aria-label="Увеличить вес">' + FitLogConfig.ICONS.plus + '</button>' +
            '  </div>' +
            '  <div class="stepper">' +
            '    <button type="button" class="stepper-btn" data-step="-1" data-ex-id="' + escapeAttr(ex.id) + '" data-set-idx="' + sIdx + '" data-field="reps" aria-label="Уменьшить повторы">' + FitLogConfig.ICONS.minus + '</button>' +
            '    <input type="number" step="1" min="0" class="set-input" data-ex-id="' + escapeAttr(ex.id) + '" data-set-idx="' + sIdx + '" data-field="reps" value="' + (st.reps !== undefined ? st.reps : 10) + '" aria-label="Повторения">' +
            '    <button type="button" class="stepper-btn" data-step="1" data-ex-id="' + escapeAttr(ex.id) + '" data-set-idx="' + sIdx + '" data-field="reps" aria-label="Увеличить повторы">' + FitLogConfig.ICONS.plus + '</button>' +
            '  </div>' +
            '  <button type="button" class="set-check' + (st.done ? ' done' : '') + '" data-check-ex="' + escapeAttr(ex.id) + '" data-check-idx="' + sIdx + '" aria-label="Отметить подход">' + FitLogConfig.ICONS.check + '</button>' +
            '</div>'
          );
        }).join('');

        return (
          '<article class="card exercise-card">' +
          '  <div class="exercise-top">' +
          '    <div>' +
          '      <h3 class="exercise-title">' + escapeHtml(ex.name) + '</h3>' +
          '      <div class="exercise-meta">' +
          '        <span class="badge ' + getMuscleBadgeClass(ex.muscle_group) + '">' + escapeHtml(ex.muscle_group) + '</span> ' +
          '        <span>' + ex.target_sets + ' × ' + escapeHtml(ex.target_reps) + '</span>' +
          '      </div>' +
          '    </div>' +
          '    <div class="exercise-controls">' +
          (exIdx > 0 ? '<button type="button" class="icon-circle-btn icon-circle-sm" data-move="up" data-ex-id="' + escapeAttr(ex.id) + '" aria-label="Вверх">' + FitLogConfig.ICONS.up + '</button>' : '') +
          (exIdx < day.exercises.length - 1 ? '<button type="button" class="icon-circle-btn icon-circle-sm" data-move="down" data-ex-id="' + escapeAttr(ex.id) + '" aria-label="Вниз">' + FitLogConfig.ICONS.down + '</button>' : '') +
          '      <button type="button" class="icon-circle-btn icon-circle-sm" data-edit-ex="' + escapeAttr(ex.id) + '" aria-label="Изменить">' + FitLogConfig.ICONS.edit + '</button>' +
          '    </div>' +
          '  </div>' +
          '  <div class="set-row" style="font-size:11px;color:var(--text-secondary);font-weight:600;">' +
          '    <span style="text-align:center;">#</span>' +
          '    <span style="text-align:center;">Вес, кг</span>' +
          '    <span style="text-align:center;">Повторы</span>' +
          '    <span style="text-align:center;">✓</span>' +
          '  </div>' +
          '  <div class="sets-list">' + setsRows + '</div>' +
          '</article>'
        );
      }).join('');
    }

    root.innerHTML =
      '<div class="section-head">' +
      '  <h2 class="section-title">Тренировки</h2>' +
      '  <button type="button" class="btn btn-primary btn-sm" id="btn-add-exercise">' + FitLogConfig.ICONS.plus + '<span>Упражнение</span></button>' +
      '</div>' +
      '<div class="day-scroll">' + daysHtml + '</div>' +
      summaryHtml +
      timerHtml +
      exHtml;

    bindEvents();
  }

  function updateSummaryBar() {
    var day = getActiveDay();
    var comp = getDayCompletion(day);
    var cnt = document.getElementById('day-comp-count');
    var fill = document.getElementById('day-comp-fill');
    if (cnt) cnt.textContent = comp.done + ' / ' + comp.total;
    if (fill) fill.style.width = comp.pct + '%';
  }

  function bindEvents() {
    var root = document.getElementById('view-workouts');
    if (!root) return;

    root.querySelectorAll('[data-day-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeDayId = btn.getAttribute('data-day-id');
        render();
      });
    });

    var addDayBtn = document.getElementById('btn-add-day');
    if (addDayBtn) addDayBtn.addEventListener('click', openAddDayModal);

    var addExBtn = document.getElementById('btn-add-exercise');
    if (addExBtn) addExBtn.addEventListener('click', function () { openExerciseModal(null); });

    root.querySelectorAll('[data-timer]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        startTimer(parseInt(btn.getAttribute('data-timer'), 10));
      });
    });

    var stopBtn = document.getElementById('btn-timer-stop');
    if (stopBtn) stopBtn.addEventListener('click', stopTimer);

    root.querySelectorAll('.stepper-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var exId = btn.getAttribute('data-ex-id');
        var idx = parseInt(btn.getAttribute('data-set-idx'), 10);
        var field = btn.getAttribute('data-field');
        var delta = parseFloat(btn.getAttribute('data-step'));
        var day = getActiveDay();
        var ex = day && day.exercises.find(function (e) { return e.id === exId; });
        if (ex && ex.sets_data[idx]) {
          var cur = parseFloat(ex.sets_data[idx][field]) || 0;
          var next = Math.max(0, Math.round((cur + delta) * 10) / 10);
          ex.sets_data[idx][field] = next;
          var inp = btn.parentElement.querySelector('.set-input');
          if (inp) inp.value = next;
          saveExerciseSets(ex, false);
        }
      });
    });

    root.querySelectorAll('.set-input').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var exId = inp.getAttribute('data-ex-id');
        var idx = parseInt(inp.getAttribute('data-set-idx'), 10);
        var field = inp.getAttribute('data-field');
        var val = parseFloat(inp.value);
        if (isNaN(val) || val < 0) val = 0;
        var day = getActiveDay();
        var ex = day && day.exercises.find(function (e) { return e.id === exId; });
        if (ex && ex.sets_data[idx]) {
          ex.sets_data[idx][field] = val;
          saveExerciseSets(ex, false);
        }
      });
    });

    root.querySelectorAll('[data-check-ex]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var exId = btn.getAttribute('data-check-ex');
        var idx = parseInt(btn.getAttribute('data-check-idx'), 10);
        var day = getActiveDay();
        var ex = day && day.exercises.find(function (e) { return e.id === exId; });
        if (ex && ex.sets_data[idx]) {
          ex.sets_data[idx].done = !ex.sets_data[idx].done;
          btn.classList.toggle('done', ex.sets_data[idx].done);
          updateSummaryBar();
          if (ex.sets_data[idx].done) {
            startTimer(ex.rest_sec || 90);
          }
          saveExerciseSets(ex, true);
        }
      });
    });

    root.querySelectorAll('[data-move]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        moveExercise(btn.getAttribute('data-ex-id'), btn.getAttribute('data-move'));
      });
    });

    root.querySelectorAll('[data-edit-ex]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var day = getActiveDay();
        var ex = day && day.exercises.find(function (e) { return e.id === btn.getAttribute('data-edit-ex'); });
        if (ex) openExerciseModal(ex);
      });
    });
  }

  async function saveExerciseSets(ex, syncAutoProgress) {
    if (FitLogConfig.isDemoMode()) {
      persistDemo();
    } else {
      try {
        var client = await FitLogAPI.initClient();
        await client.from('exercises').update({ sets_data: ex.sets_data }).eq('id', ex.id);
      } catch (e) {}
    }
    if (syncAutoProgress && typeof FitLogProgress !== 'undefined' && FitLogProgress.recordWorkoutActivity) {
      await FitLogProgress.recordWorkoutActivity(getStats());
    } else if (onDataChangeCb) {
      onDataChangeCb();
    }
  }

  async function moveExercise(exId, dir) {
    var day = getActiveDay();
    if (!day) return;
    var idx = day.exercises.findIndex(function (e) { return e.id === exId; });
    var swapIdx = dir === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= day.exercises.length) return;
    var tmp = day.exercises[idx];
    day.exercises[idx] = day.exercises[swapIdx];
    day.exercises[swapIdx] = tmp;
    persistDemo();
    render();
    if (!FitLogConfig.isDemoMode()) {
      try {
        var client = await FitLogAPI.initClient();
        await Promise.all(day.exercises.map(function (e, i) {
          return client.from('exercises').update({ sort_order: i }).eq('id', e.id);
        }));
      } catch (e) {}
    }
  }

  function openAddDayModal() {
    var html =
      '<form id="add-day-form">' +
      '  <div class="field"><label for="day-title">День (коротко)</label><input type="text" id="day-title" placeholder="Например, Вс" required></div>' +
      '  <div class="field"><label for="day-focus">Фокус тренировки</label><input type="text" id="day-focus" placeholder="Лёгкая выносливость и пресс"></div>' +
      '  <button type="submit" class="btn btn-primary btn-block">Добавить день</button>' +
      '</form>';
    FitLogMain.openModal('Новый день', html);
    document.getElementById('add-day-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var title = document.getElementById('day-title').value.trim();
      var focus = document.getElementById('day-focus').value.trim();
      if (!title) return;
      if (FitLogConfig.isDemoMode()) {
        var newDay = { id: 'day-' + Date.now(), title: title, focus: focus, exercises: [] };
        days.push(newDay);
        activeDayId = newDay.id;
        persistDemo();
      } else {
        var client = await FitLogAPI.initClient();
        var s = await client.auth.getSession();
        var uid = s.data.session.user.id;
        var res = await client.from('workout_days').insert({ user_id: uid, title: title, focus: focus, sort_order: days.length }).select().single();
        if (!res.error) {
          days.push({ id: res.data.id, title: res.data.title, focus: res.data.focus, exercises: [] });
          activeDayId = res.data.id;
        }
      }
      FitLogMain.closeModal();
      render();
      FitLogMain.toast('День добавлен');
    });
  }

  function openExerciseModal(ex) {
    var isEdit = !!ex;
    var groups = ['Спина', 'Грудь', 'Плечи', 'Ноги', 'Пресс', 'Бицепс', 'Выносливость'];
    var optionsHtml = groups.map(function (g) {
      var sel = ex && ex.muscle_group === g ? ' selected' : '';
      return '<option value="' + g + '"' + sel + '>' + g + '</option>';
    }).join('');

    var html =
      '<form id="ex-modal-form">' +
      '  <div class="field"><label for="ex-name">Название упражнения</label><input type="text" id="ex-name" value="' + escapeAttr(ex ? ex.name : '') + '" placeholder="Подтягивания широким хватом" required></div>' +
      '  <div class="field"><label for="ex-group">Группа мышц</label><select id="ex-group">' + optionsHtml + '</select></div>' +
      '  <div class="field-row">' +
      '    <div class="field"><label for="ex-sets">Подходы</label><input type="number" id="ex-sets" min="1" max="10" value="' + (ex ? ex.target_sets : 3) + '" required></div>' +
      '    <div class="field"><label for="ex-reps">Повторы (цель)</label><input type="text" id="ex-reps" value="' + escapeAttr(ex ? ex.target_reps : '8-12') + '" required></div>' +
      '  </div>' +
      '  <div class="field"><label for="ex-rest">Отдых (сек)</label><input type="number" id="ex-rest" min="15" max="300" step="15" value="' + (ex ? ex.rest_sec : 90) + '" required></div>' +
      '  <div style="display:flex;gap:10px;margin-top:6px;">' +
      '    <button type="submit" class="btn btn-primary" style="flex:1;">' + (isEdit ? 'Сохранить' : 'Добавить') + '</button>' +
      (isEdit ? '<button type="button" id="btn-del-ex" class="btn btn-danger">Удалить</button>' : '') +
      '  </div>' +
      '</form>';

    FitLogMain.openModal(isEdit ? 'Редактировать упражнение' : 'Новое упражнение', html);

    if (isEdit) {
      document.getElementById('btn-del-ex').addEventListener('click', async function () {
        var day = getActiveDay();
        if (day) day.exercises = day.exercises.filter(function (item) { return item.id !== ex.id; });
        persistDemo();
        if (!FitLogConfig.isDemoMode()) {
          var client = await FitLogAPI.initClient();
          await client.from('exercises').delete().eq('id', ex.id);
        }
        FitLogMain.closeModal();
        render();
        FitLogMain.toast('Упражнение удалено');
      });
    }

    document.getElementById('ex-modal-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var day = getActiveDay();
      if (!day) return;
      var name = document.getElementById('ex-name').value.trim();
      var group = document.getElementById('ex-group').value;
      var setsCount = parseInt(document.getElementById('ex-sets').value, 10) || 3;
      var repsText = document.getElementById('ex-reps').value.trim() || '8-12';
      var restSec = parseInt(document.getElementById('ex-rest').value, 10) || 90;

      if (isEdit) {
        ex.name = name;
        ex.muscle_group = group;
        ex.target_sets = setsCount;
        ex.target_reps = repsText;
        ex.rest_sec = restSec;
        while (ex.sets_data.length < setsCount) {
          var last = ex.sets_data[ex.sets_data.length - 1] || { weight: 0, reps: 10, done: false };
          ex.sets_data.push({ weight: last.weight, reps: last.reps, done: false });
        }
        if (ex.sets_data.length > setsCount) ex.sets_data = ex.sets_data.slice(0, setsCount);
        persistDemo();
        if (!FitLogConfig.isDemoMode()) {
          var client = await FitLogAPI.initClient();
          await client.from('exercises').update({
            name: name, muscle_group: group, target_sets: setsCount, target_reps: repsText, rest_sec: restSec, sets_data: ex.sets_data
          }).eq('id', ex.id);
        }
      } else {
        var setsArr = [];
        for (var i = 0; i < setsCount; i++) setsArr.push({ weight: 0, reps: 10, done: false });
        if (FitLogConfig.isDemoMode()) {
          day.exercises.push({
            id: 'ex-' + Date.now(), name: name, muscle_group: group, target_sets: setsCount, target_reps: repsText, rest_sec: restSec, sets_data: setsArr
          });
          persistDemo();
        } else {
          var cl = await FitLogAPI.initClient();
          var ses = await cl.auth.getSession();
          var uid = ses.data.session.user.id;
          var ins = await cl.from('exercises').insert({
            user_id: uid, day_id: day.id, name: name, muscle_group: group, target_sets: setsCount, target_reps: repsText, rest_sec: restSec, sort_order: day.exercises.length, sets_data: setsArr
          }).select().single();
          if (!ins.error) day.exercises.push(ins.data);
        }
      }

      FitLogMain.closeModal();
      render();
      FitLogMain.toast(isEdit ? 'Изменения сохранены' : 'Упражнение добавлено');
    });
  }

  function getStats() {
    var backSets = 0;
    var doneSets = 0;
    var volumeKg = 0;
    var maxPullups = 0;
    days.forEach(function (d) {
      (d.exercises || []).forEach(function (ex) {
        if (ex.muscle_group === 'Спина') backSets += (ex.sets_data || []).length;
        var isPullup = (ex.name || '').toLowerCase().includes('подтягиван');
        (ex.sets_data || []).forEach(function (st) {
          if (st.done) {
            doneSets += 1;
            var w = parseFloat(st.weight) || 0;
            var r = parseInt(st.reps, 10) || 0;
            volumeKg += w * r;
            if (isPullup && r > maxPullups) maxPullups = r;
          }
        });
      });
    });
    return {
      backSets: backSets,
      doneSets: doneSets,
      volumeKg: Math.round(volumeKg * 10) / 10,
      maxPullups: maxPullups
    };
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function escapeAttr(str) { return escapeHtml(str); }

  return { load: load, render: render, getStats: getStats };
})();
