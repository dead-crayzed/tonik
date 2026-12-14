# Tonik

Учебная музыкальная платформа на React, TypeScript и Node.js. В приложении есть поиск по каталогу, избранное, очередь воспроизведения и кабинет артиста для загрузки и публикации треков.

## Запуск

Установите Node.js 22.18+ и FFmpeg с ffprobe. Выполните из корня проекта

```bash
npm ci
npm run db:seed
npm run dev
```

Откройте адрес Vite из терминала. По умолчанию API слушает порт 3001. Команда `db:seed` создаёт шесть демотреков в SQLite. Данные сохраняются в `.data/`. Для изменения параметров скопируйте `.env.example` в `.env`.

Для запуска собранного сайта выполните `npm run build`, затем `npm start`. Сайт и API будут доступны на http://127.0.0.1:3001.

## Проверки

```bash
npm run lint
npm test
node scripts/verify-catalog.mjs
python3 -m unittest discover -s tests -p '*_test.py'
npm run build
```

## Структура

- `apps/web` — интерфейс, плеер и клиентские запросы
- `apps/api` — HTTP API, кабинет артиста, адаптеры БД и обработка аудио
- `public` — обложки и исходные демозаписи
- `database` — схемы БД
- `scripts` — запуск, импорт музыки и настройка PostgreSQL
- `tests` — тесты Node.js и Python

[Руководство приложения](docs/APPLICATION.md) · [Кабинет артиста](docs/ARTIST_STUDIO.md) · [Руководство команды](docs/TONIK_TEAM_GUIDE.md)

## Team

| Member | Role |
|---|---|
| Kuznetsov | Team Lead / Backend Developer |
| Damir | Frontend Developer |
| Arushanyan | QA / Tester |
| Slobodenyuk | Project Manager / UI/UX Designer |

## Collaboration

We use GitHub Issues for tasks, GitHub Projects for planning and Pull Requests for code reviews.

All contributors should read [Team Guide](docs/TONIK_TEAM_GUIDE.md) before starting work.

## License

No license has been selected yet. All rights are reserved until a license is added.
