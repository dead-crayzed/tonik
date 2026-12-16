# Tonik v2 · MVP

Музыкальная платформа для независимых артистов и слушателей. На одном компьютере можно пройти весь путь от загрузки демозаписи до её появления в рекомендациях и рассмотрения жалобы.

## Демонстрация для преподавателя

**Готовый архив Docker для x86-64.** Распакуйте архив, запустите Docker Desktop в режиме Linux-контейнеров или Docker Engine. Откройте `start.cmd` на Windows или выполните `sh start.sh` на Linux. После появления пароля в терминале перейдите на [главную](http://127.0.0.1:3030/). В готовом образе уже есть Node.js, FFmpeg и музыка. [Инструкция и сценарий](distribution/START.txt).

**Из исходников.** Установите Node.js 26 и FFmpeg с `ffprobe` и кодировщиком libmp3lame. Добавьте их в PATH. Из корня проекта выполните

```sh
npm ci
npm run demo
```

При первом скачивании зависимостей нужен интернет. Сборка и демо используют локальные файлы. Альтернативный вариант с Docker из клона — `sh distribution/start.sh` или `distribution\start.cmd` на Windows. На первом запуске Docker соберёт образ и скачает зависимости.

На [странице входа](http://127.0.0.1:3030/#/account) можно зарегистрироваться или войти в демонстрационный аккаунт. Общий временный пароль печатается в терминале при каждом запуске.

| Логин | Что проверить |
| --- | --- |
| `listener@example.test` | История, подборка «Твой микс», избранное и плейлист |
| `artist@example.test` | Студия, черновик «Переулки», статистика |
| `admin@example.test` | Жалоба, снятие релиза, журнал решений |

Демо создаёт временную базу с 14 фрагментами каталога и одной публикацией артиста. Ctrl+C завершает сеанс. При перезапуске серверные данные создаются заново. Для новой гостевой библиотеки откройте приватное окно.

## Разработка с сохранением данных

```sh
npm ci
npm run dev
```

Откройте адрес Vite из терминала, обычно [localhost:5173](http://localhost:5173). API по умолчанию слушает порт 3001. При запуске с локальной SQLite приложение устанавливает встроенную музыку и обновляет старые учебные записи. Ссылки в плейлистах и избранном сохраняются, теперь они ведут к новым композициям. Для других баз выполните `npm run db:seed`.

По умолчанию используется SQLite. Файл `.env` необязателен. Если в старом `.env` выбран PostgreSQL, а все три URL подключения отсутствуют, локальный `npm run dev` сообщит о переходе на SQLite. Для постоянного выбора SQLite во всех командах установите `DATABASE_DRIVER=sqlite` в `.env`. Для PostgreSQL укажите `DATABASE_URL` и `IMPORT_DATABASE_URL` через `.env.postgres.local`. Запуск сервера через `npm start` и команды импорта строго используют выбранный драйвер. Ошибки соединения с настроенной БД требуют исправления реквизитов.

Для просмотра production-сборки локально выполните `npm run build`, затем `npm start` и откройте [порт 3001](http://127.0.0.1:3001/). В окружении `NODE_ENV=production` требуется HTTPS и `STUDIO_SECURE_COOKIES=true`.

## Документация

- [Приложение и регистрация](docs/APPLICATION.md) · [Студия](docs/ARTIST_STUDIO.md)
- [Описание проекта и требования](docs/product/PROJECT_DESCRIPTION.md) · [Архитектура и схемы](docs/architecture/ARCHITECTURE.md)
- [Интерфейс](docs/design/DESIGN_SYSTEM.md) · [Проверки и результаты](docs/testing/TEST_REPORT.md)
- [Сценарий защиты](docs/presentation/DEFENSE.md) · [Презентация](docs/presentation/Tonik-v2.pdf)

## Сборка архивов

`python3 scripts/build/package-mvp.py` упаковывает исходники последнего коммита. `python3 scripts/build/package-mvp.py --offline` собирает Docker-образ linux/amd64 из рабочего дерева и сохраняет его в архиве. В папке `artifacts/` рядом с ZIP формируется файл SHA-256. Для воспроизводимости запускайте команды из чистой ветки.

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

## Каталог и структура

14 записей [Kevin MacLeod](https://incompetech.com/music/royalty-free/) и [Scott Buckley](https://www.scottbuckley.com.au/library/) распространяются по [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Для каждого трека взят отрезок 00:06–00:51, добавлены плавное начало и окончание. [Названия, авторы и ссылки на оригиналы](catalog/tracks.json).

- `apps/web` и `apps/api` содержат клиент и сервер. Общие типы лежат в `packages/contracts`.
- `catalog` хранит готовые MP3 128 и 192 кбит/с и два учебных WAV для проверки студии. Для воспроизведения каталога через `npm run dev` достаточно Node.js 26 и установленных через `npm ci` зависимостей. Студия и импорт используют FFmpeg и ffprobe.
- `scripts/catalog` отвечает за установку, проверку и импорт записей. В `scripts/postgres` находятся необязательные инструменты PostgreSQL. В `scripts/build` собраны подготовка веб-сборки и упаковка архивов.
- `distribution` содержит инструкции и файлы запуска Docker. На ARM используйте исходники для сборки образа под свою архитектуру.
