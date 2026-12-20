# HTTP API и доступ

Все пути в таблице начинаются с `/api`. Старый префикс `/api/studio/` поддерживается. Для изменения данных клиент передаёт `X-Studio-Request: 1`. Тело — JSON до 48 КиБ или содержимое одного файла для загрузок. При ошибке сервер возвращает объект с полем `error`.

| Метод и путь | Назначение и условия |
| --- | --- |
| GET health, session | Состояние БД, текущий пользователь или null |
| POST register | name, email, password, role со значением listener или artist |
| POST login, logout | Вход по email и password, завершение сессии |
| GET tracks | query, mood, artist, page, pageSize от 1 до 50, ids до 100 или scope |
| GET artists/:id | Публичная страница, число подписчиков, треков и прослушиваний |
| POST, PATCH profile | Создать или изменить имя, описание и жанры артиста |
| PUT profile/avatar, profile/banner | Загрузить изображение |
| GET library | Избранное, подписки и плейлисты текущего пользователя |
| PUT favorites | Перенос гостевых ids |
| PUT, DELETE favorites/:id, follows/:id | Изменить избранное или подписки |
| POST playlists | Создать по title |
| PATCH, DELETE playlists/:id | Изменить title или порядок ids, удалить список |
| PUT playlists/:id/cover | Передать изображение |
| PUT, DELETE playlists/:id/tracks/:track | Изменить состав |
| PUT history/:id | progress в секундах и play для события прослушивания |
| DELETE history, history/:id | Удалить историю или одну позицию |
| GET, POST releases | Студия владельца, создать черновик с title |
| PATCH, DELETE releases/:id | Сохранить title, genre, mood, story, status и rights или удалить |
| PUT releases/:id/audio?format=wav, releases/:id/cover | Аудио в wav, mp3 или flac, либо обложка |
| GET, HEAD URLs из variants | Воспроизведение, перемотка через Range |
| POST reports | track и message от пользователя |
| GET admin?page=1 | Модерация, жалобы, аккаунты и журнал |
| POST admin | target, reason и action из remove, restore, block, unblock, dismiss |

Запрос `GET /api/tracks?scope=popular&page=1&pageSize=12` возвращает items, total, catalogTotal, page и pageSize. Открытые подборки — all, popular, new. Для favorites, following, playlist, history и mix нужен вход. В режиме playlist передайте также playlist с идентификатором списка. Типы ответа приведены в [контрактах](../../packages/contracts/index.ts).

## Защита данных

Пароли проходят scrypt с индивидуальной солью. В БД хранится SHA-256 токена сессии. Cookie имеет HttpOnly, SameSite=Strict и срок семь дней. В production обязателен Secure. Сервер проверяет права на запись и файлы для каждого запроса. У аккаунта после блокировки удаляются сессии.

Сервер проверяет размер потока и декодирует содержимое. Sharp формирует WebP шириной 96, 400, 800 и 1200 пикселей. Для MP3 удаляются метаданные. Разрешено две одновременные обработки на процесс. Версии файлов используют UUID. Приватные ответы имеют запрет кеширования.

Коды 400 и 422 означают ошибку полей или содержимого, 401 — нужен вход, 403 — недостаточно прав, 404 — объект недоступен, 409 — конфликт состояния или квоты, 413 — превышение размера, 416 — неверный диапазон, 429 — ограничение частоты. Счётчики частоты живут в процессе и зависят от адреса подключения. При развёртывании за прокси это следует учитывать.
