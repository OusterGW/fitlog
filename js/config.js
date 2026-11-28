window.FitLogConfig = {
  SUPABASE_URL: 'https://YOUR_PROJECT_ID.supabase.co',
  SUPABASE_ANON_KEY: 'YOUR_SUPABASE_ANON_KEY',
  SUPABASE_TIMEOUT_MS: 8000,
  STORAGE_BUCKET: 'fitlog-media',
  APP_VERSION: '1.0.0',

  isDemoMode() {
    return (
      !this.SUPABASE_URL ||
      this.SUPABASE_URL.includes('YOUR_PROJECT_ID') ||
      !this.SUPABASE_ANON_KEY ||
      this.SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY')
    );
  },

  ICONS: {
    menu: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/></svg>',
    sun: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="4.93" y1="4.93" x2="7.05" y2="7.05"/><line x1="16.95" y1="16.95" x2="19.07" y2="19.07"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/><line x1="4.93" y1="19.07" x2="7.05" y2="16.95"/><line x1="16.95" y1="7.05" x2="19.07" y2="4.93"/></svg>',
    moon: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    close: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/></svg>',
    dumbbell: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 6.5v11"/><path d="M17.5 6.5v11"/><path d="M3.5 9v6"/><path d="M20.5 9v6"/><line x1="6.5" y1="12" x2="17.5" y2="12"/></svg>',
    chart: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 17 9 11 13 15 21 7"/><polyline points="16 7 21 7 21 12"/></svg>',
    user: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-3.8 3.6-6 8-6s8 2.2 8 6"/></svg>',
    bug: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="6" width="8" height="12" rx="4"/><path d="M19 10l-3 1"/><path d="M5 10l3 1"/><path d="M19 15l-3-1"/><path d="M5 15l3-1"/><path d="M10 3l1 3"/><path d="M14 3l-1 3"/></svg>',
    minus: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    plus: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    check: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 13 9 17 19 7"/></svg>',
    edit: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    trash: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>',
    up: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg>',
    down: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>',
    timer: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><polyline points="12 9 12 13 14.5 14.5"/><line x1="9" y1="2" x2="15" y2="2"/></svg>',
    camera: '<svg class="svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>'
  },

  DEFAULT_PROGRAM: [
    {
      id: 'day-1',
      title: 'Пн · Спина и бицепс',
      focus: 'Ширина спины, толщина и руки',
      exercises: [
        { id: 'ex-101', name: 'Подтягивания широким хватом', muscle_group: 'Спина', target_sets: 4, target_reps: '6-10', rest_sec: 120, sets_data: [{ weight: 0, reps: 8, done: false }, { weight: 0, reps: 8, done: false }, { weight: 0, reps: 7, done: false }, { weight: 0, reps: 7, done: false }] },
        { id: 'ex-102', name: 'Тяга гантели одной рукой в наклоне', muscle_group: 'Спина', target_sets: 4, target_reps: '10-12', rest_sec: 90, sets_data: [{ weight: 10, reps: 12, done: false }, { weight: 10, reps: 12, done: false }, { weight: 10, reps: 10, done: false }, { weight: 10, reps: 10, done: false }] },
        { id: 'ex-103', name: 'Подтягивания обратным хватом', muscle_group: 'Спина', target_sets: 3, target_reps: '6-8', rest_sec: 90, sets_data: [{ weight: 0, reps: 8, done: false }, { weight: 0, reps: 7, done: false }, { weight: 0, reps: 6, done: false }] },
        { id: 'ex-104', name: 'Подъёмы гантелей «молот»', muscle_group: 'Бицепс', target_sets: 3, target_reps: '10-12', rest_sec: 60, sets_data: [{ weight: 8, reps: 12, done: false }, { weight: 8, reps: 12, done: false }, { weight: 8, reps: 10, done: false }] }
      ]
    },
    {
      id: 'day-2',
      title: 'Вт · Грудь и плечи',
      focus: 'Средние дельты, верх груди, трицепс',
      exercises: [
        { id: 'ex-201', name: 'Отжимания с рюкзаком', muscle_group: 'Грудь', target_sets: 4, target_reps: '10-15', rest_sec: 90, sets_data: [{ weight: 6, reps: 15, done: false }, { weight: 6, reps: 14, done: false }, { weight: 6, reps: 12, done: false }, { weight: 6, reps: 12, done: false }] },
        { id: 'ex-202', name: 'Жим гантелей стоя', muscle_group: 'Плечи', target_sets: 4, target_reps: '8-12', rest_sec: 90, sets_data: [{ weight: 8, reps: 10, done: false }, { weight: 8, reps: 10, done: false }, { weight: 8, reps: 9, done: false }, { weight: 8, reps: 9, done: false }] },
        { id: 'ex-203', name: 'Махи гантелями в стороны', muscle_group: 'Плечи', target_sets: 4, target_reps: '12-16', rest_sec: 60, sets_data: [{ weight: 5, reps: 15, done: false }, { weight: 5, reps: 15, done: false }, { weight: 5, reps: 14, done: false }, { weight: 5, reps: 14, done: false }] }
      ]
    },
    {
      id: 'day-3',
      title: 'Чт · Ноги и пресс',
      focus: 'Сила ног и проработка кора',
      exercises: [
        { id: 'ex-301', name: 'Болгарские сплит-приседания', muscle_group: 'Ноги', target_sets: 4, target_reps: '10-12', rest_sec: 90, sets_data: [{ weight: 8, reps: 12, done: false }, { weight: 8, reps: 12, done: false }, { weight: 8, reps: 10, done: false }, { weight: 8, reps: 10, done: false }] },
        { id: 'ex-302', name: 'Румынская тяга с гантелями', muscle_group: 'Ноги', target_sets: 3, target_reps: '10-12', rest_sec: 90, sets_data: [{ weight: 10, reps: 12, done: false }, { weight: 10, reps: 12, done: false }, { weight: 10, reps: 12, done: false }] },
        { id: 'ex-303', name: 'Подъёмы ног в висе на турнике', muscle_group: 'Пресс', target_sets: 3, target_reps: '10-15', rest_sec: 60, sets_data: [{ weight: 0, reps: 12, done: false }, { weight: 0, reps: 12, done: false }, { weight: 0, reps: 10, done: false }] },
        { id: 'ex-304', name: 'Русские скручивания с гантелью', muscle_group: 'Пресс', target_sets: 3, target_reps: '16-20', rest_sec: 60, sets_data: [{ weight: 5, reps: 20, done: false }, { weight: 5, reps: 18, done: false }, { weight: 5, reps: 16, done: false }] }
      ]
    },
    {
      id: 'day-4',
      title: 'Пт · Выносливость',
      focus: 'Интервальный бег и круговая работа',
      exercises: [
        { id: 'ex-401', name: 'Круговой комплекс (турник + пол)', muscle_group: 'Выносливость', target_sets: 4, target_reps: '1 круг', rest_sec: 90, sets_data: [{ weight: 0, reps: 1, done: false }, { weight: 0, reps: 1, done: false }, { weight: 0, reps: 1, done: false }, { weight: 0, reps: 1, done: false }] },
        { id: 'ex-402', name: 'Планка на предплечьях (сек)', muscle_group: 'Пресс', target_sets: 3, target_reps: '45-60', rest_sec: 45, sets_data: [{ weight: 0, reps: 50, done: false }, { weight: 0, reps: 50, done: false }, { weight: 0, reps: 45, done: false }] }
      ]
    },
    {
      id: 'day-5',
      title: 'Сб · Спина (объём)',
      focus: 'Повторная стимуляция широчайших',
      exercises: [
        { id: 'ex-501', name: 'Подтягивания классическим хватом', muscle_group: 'Спина', target_sets: 3, target_reps: '7-10', rest_sec: 90, sets_data: [{ weight: 0, reps: 9, done: false }, { weight: 0, reps: 8, done: false }, { weight: 0, reps: 8, done: false }] },
        { id: 'ex-502', name: 'Тяга двух гантелей в наклоне', muscle_group: 'Спина', target_sets: 3, target_reps: '12-15', rest_sec: 90, sets_data: [{ weight: 10, reps: 15, done: false }, { weight: 10, reps: 14, done: false }, { weight: 10, reps: 12, done: false }] },
        { id: 'ex-503', name: 'Отжимания с паузой 1 сек', muscle_group: 'Грудь', target_sets: 3, target_reps: '12-15', rest_sec: 75, sets_data: [{ weight: 0, reps: 15, done: false }, { weight: 0, reps: 14, done: false }, { weight: 0, reps: 12, done: false }] }
      ]
    }
  ]
};
