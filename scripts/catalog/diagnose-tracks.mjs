import { Resolver } from 'node:dns/promises';
import { readFile } from 'node:fs/promises';
import { validateSourceUrl } from '../../apps/api/import/download.ts';
import { curlProbe, curlBodyProbe } from '../../apps/api/import/curl.ts';

const entries = JSON.parse(
  await readFile(new URL('./manifests/starter-tracks.json', import.meta.url), 'utf8'),
);
const url = validateSourceUrl(entries[0].downloadUrl);
console.log(`Источник: ${url.hostname}. Файлы не скачиваются, БД не используется.`);
const proxyConfigured = [
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'http_proxy',
  'https_proxy',
  'all_proxy',
].some((key) => !!process.env[key]);
console.log(`Прокси в переменных окружения: ${proxyConfigured ? 'настроен (значения скрыты)' : 'не задан'}.`);
console.log(`NODE_USE_ENV_PROXY: ${process.env.NODE_USE_ENV_PROXY === '1' ? '1' : 'не включён'}.`);
const resolver = new Resolver({ timeout: 2500, tries: 1 });
try {
  const answers = await Promise.allSettled([
    resolver.resolve4(url.hostname),
    resolver.resolve6(url.hostname),
  ]);
  const ipv4 = answers[0].status === 'fulfilled' && answers[0].value.length > 0;
  const ipv6 = answers[1].status === 'fulfilled' && answers[1].value.length > 0;
  console.log(`DNS-запросы: IPv4=${ipv4}, IPv6=${ipv6}.`);
} finally {
  resolver.cancel();
}
await Promise.all([
  (async () => {
    try {
      const response = await fetch(url, {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(10000),
      });
      console.log(`Node fetch (HEAD): HTTP ${response.status}.`);
      return response.ok || (response.status >= 300 && response.status < 400);
    } catch (error) {
      const raw = error.cause?.code || error.name;
      console.log(
        `Node fetch: ${typeof raw === 'string' && /^[A-Za-z0-9_]+$/.test(raw) ? raw : 'ошибка сети'}.`,
      );
      return false;
    }
  })(),
  ...[false, true].map(async (ipv4) => {
    try {
      const result = await curlProbe(url, { ipv4 });
      console.log(
        `curl${ipv4 ? ' IPv4' : ' auto'} (HEAD): HTTP ${result.status}, exit=${result.code ?? 'timeout'}.`,
      );
      return result.code === 0 && result.status >= 200 && result.status < 400;
    } catch {
      console.log(`curl${ipv4 ? ' IPv4' : ' auto'}: недоступен. Установи curl для сравнения.`);
      return false;
    }
  }),
]);
console.log('Проверка настоящего GET (до 64 КиБ, каждый запрос до 15 секунд)…');
const bodies = await Promise.all(
  [false, true].map(async (http1) => {
    try {
      const result = await curlBodyProbe(url, { http1 });
      console.log(
        `GET IPv4 ${http1 ? 'HTTP/1.1' : 'auto'}: HTTP ${result.status}, получено ${result.bytes} байт, curl=${result.code ?? (result.capped ? 'остановлен по лимиту' : 'timeout')}, тип=${result.contentType}.`,
      );
      return (
        result.status >= 200 &&
        result.status < 300 &&
        result.bytes > 0 &&
        /^(audio\/|application\/octet-stream)/i.test(result.contentType)
      );
    } catch {
      console.log(`GET ${http1 ? 'HTTP/1.1' : 'auto'}: curl недоступен.`);
      return false;
    }
  }),
);
if (bodies[1])
  console.log(
    'Части файла передаются. Для сборки через Range: npm run tracks:import -- --downloader=curl-range',
  );
else if (!bodies.some(Boolean))
  console.log(
    'GET не подтвердил передачу аудио. Успешный HEAD не означает доступность файла; не повторяй длительный импорт, пришли этот вывод.',
  );
if (proxyConfigured && process.env.NODE_USE_ENV_PROXY !== '1') {
  console.log(
    'Для уже настроенного HTTP(S)-прокси в Node 26 можно явно включить его: NODE_USE_ENV_PROXY=1 npm run tracks:import. ALL_PROXY поддерживается curl, но не этим режимом Node.',
  );
}
if (!bodies.some(Boolean)) process.exitCode = 1;
