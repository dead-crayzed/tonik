// Return fixed explanations only: driver messages can embed a URL/password.
export function connectionDiagnostic(input: unknown) {
  const error = input as { message?: string; code?: string; errors?: NodeJS.ErrnoException[] };
  if (error?.message === 'The server does not support SSL connections') {
    return {
      code: 'POSTGRES_SSL_UNSUPPORTED',
      hint: 'Сервер не поддерживает TLS. Для локального Docker URL с sslmode=prefer обрабатывается автоматически; проверь, не задан ли require/verify-full или другой host.',
    };
  }
  const nested = Array.isArray(error?.errors)
    ? error.errors.find((item) => typeof item?.code === 'string')
    : null;
  const rawCode = error?.code || nested?.code;
  const code =
    typeof rawCode === 'string' && /^[A-Z0-9_]{2,40}$/.test(rawCode) ? rawCode : 'CONFIG_OR_CONNECTION';
  const hints: Record<string, string> = {
    ECONNREFUSED: 'PostgreSQL недоступен по указанному адресу. Проверь контейнер и опубликованный порт 5432.',
    ENOTFOUND: 'Не найден хост PostgreSQL. Проверь адрес в реквизитах.',
    EAI_AGAIN: 'Не удалось разрешить имя хоста PostgreSQL. Проверь сеть и адрес.',
    EPERM:
      'Окружение запретило сетевое подключение. Это ограничение доступа, а не результат проверки пароля.',
    '28P01':
      'Пароль не подошёл. Используй исходный .env.postgres.local; пароль из Compose не заменяет пароль роли API/импортёра.',
    '3D000': 'Указанная база отсутствует. Проверь имя tonik_db в реквизитах.',
    '42P01': 'Не найдены ожидаемые таблицы. Проверь миграцию в базе tonik_db.',
    42501:
      'У роли недостаточно прав. Повтори административную проверку setup-postgres.py --docker --database tonik_db --check.',
    TONIK_PG_DRIVER_MISSING: 'Установи драйвер: npm install pg@8.',
    TONIK_PG_ROLE_INVALID:
      'Права роли отличаются от ожидаемых. Запусти setup-postgres.py --docker --database tonik_db --check.',
    TONIK_DATABASE_URL_MISSING:
      'Не найдены реквизиты. Нужен файл .env.postgres.local с DATABASE_URL и IMPORT_DATABASE_URL.',
    TONIK_DATABASE_URL_INVALID:
      'Неверный формат PostgreSQL URL. Используй файл, созданный setup-postgres.py.',
    SELF_SIGNED_CERT_IN_CHAIN:
      'Не доверен TLS-сертификат. Для удалённой базы настрой доверенный CA; проверка сертификатов не отключается автоматически.',
    DEPTH_ZERO_SELF_SIGNED_CERT:
      'Сертификат PostgreSQL самоподписанный. Для удалённой базы укажи доверенный CA.',
    UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'Не удалось проверить цепочку TLS-сертификата PostgreSQL.',
    ERR_TLS_CERT_ALTNAME_INVALID: 'Имя хоста не совпадает с TLS-сертификатом PostgreSQL.',
  };
  return {
    code,
    hint:
      hints[code] ||
      'Проверь доступ к .env.postgres.local, DATABASE_DRIVER=postgres и запуск базы. Исходная ошибка скрыта, чтобы не раскрыть реквизиты.',
  };
}
