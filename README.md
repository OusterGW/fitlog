# FitLog — Трекер тренировок (iOS 27 Minimalism)

Минималистичное веб-приложение (PWA) для учёта тренировочных дней, подходов, таймера отдыха и замеров прогресса в стиле чистого **iOS 27 Minimalism** (React 19 + Vite + Supabase).

## Возможности

- **Тренировки:** переключение дней недели, сводный прогресс-бар дня и тоннаж, встроенный таймер отдыха (`60с / 90с / 2м / +15с`), шаговые счётчики веса и повторений, быстрое редактирование программы и порядка упражнений.
- **Прогресс:** KPI-карточки, интерактивный SVG-график (`Вес`, `Подтягивания`, `Тоннаж`), фото прогресса с кадрированием и полноэкранным просмотром, история замеров и автоматической статистики тренировок.
- **Настройки:** профиль с аватаром и выбором цвета инициалов, Светлая / Тёмная (OLED) / Авто тема, автотаймер отдыха, сброс отметок, восстановление базовой программы, обратная связь с медиа-вложениями.
- **Авторизация и безопасность:** вход, регистрация с 8-значным OTP-кодом подтверждения почты, сброс пароля, кэш мгновенного старта по `user.id`, полная изоляция данных через Postgres RLS.

## Структура проекта

```text
├── app/
│   ├── index.html
│   └── src/
│       ├── components/          # Avatar, BottomSheet, ImageCropModal, IosSwitch, Lightbox, Toast
│       ├── lib/supabase.js      # Клиент Supabase, константы программы, утилиты
│       ├── pages/               # AuthPage, WorkoutsPage, ProgressPage, SettingsPage
│       ├── services/            # workouts, progress, storage, analytics, sw
│       ├── styles/              # tokens.css, global.css
│       ├── App.jsx
│       └── main.jsx
├── sql/
│   ├── 01_profiles.sql
│   ├── 02_workouts.sql
│   ├── 03_progress_logs.sql
│   ├── 04_feedback_and_analytics.sql
│   ├── 05_storage.sql
│   └── 06_notifications.sql
├── supabase/
│   └── functions/
│       └── send-workout-reminders/
├── manifest.json
├── sw.js
└── vite.config.js
```

## Настройка Supabase и запуск

1. Выполните по порядку SQL-скрипты в **Supabase → SQL Editor**:
   - `sql/01_profiles.sql`
   - `sql/02_workouts.sql`
   - `sql/03_progress_logs.sql`
   - `sql/04_feedback_and_analytics.sql`
   - `sql/05_storage.sql`
   - `sql/06_notifications.sql`
2. При необходимости переопределите ключи через переменные окружения Vite:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY` (только публичный `anon` / `sb_publishable_...` ключ; никогда не используйте `service_role` на клиенте).
   - `VITE_VAPID_PUBLIC_KEY` (публичный VAPID-ключ для фоновых Web Push уведомлений).
3. Для фоновой отправки напоминаний при закрытом приложении:
   - задеплойте Edge Function `supabase/functions/send-workout-reminders`;
   - задайте в Supabase Secrets переменные `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`;
   - настройте `pg_cron` (шаблон запроса есть в конце `sql/06_notifications.sql`).
3. Установка и сборка (готово для **GitHub Pages** / статического хостинга):
   ```bash
   npm install
   npm run build
   ```
   Сборка обновляет `index.html` и папку `assets/` в корне репозитория.
