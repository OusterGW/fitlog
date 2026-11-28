# FitLog PWA

Мобильное веб-приложение для отслеживания тренировок, подходов и прогресса (чистый HTML, CSS и JS без сборщиков, готово для GitHub Pages + Supabase).

## Быстрый старт на GitHub Pages + Supabase

1. Создайте проект в [Supabase](https://supabase.com/).
2. Откройте **SQL Editor** в панели Supabase и выполните содержимое файла `supabase-schema.sql`.
3. В файле `js/config.js` замените `SUPABASE_URL` и `SUPABASE_ANON_KEY` на ваши значения из **Project Settings → API**.
4. Загрузите все файлы из этой папки в репозиторий GitHub и включите **Settings → Pages → Deploy from branch**.
5. На iPhone откройте сайт в Safari и нажмите **Поделиться → На экран «Домой»**.

> Пока в `js/config.js` стоят плейсхолдеры, приложение автоматически работает в локальном демо-режиме с сохранением данных в `localStorage`.
