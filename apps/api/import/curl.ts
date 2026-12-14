import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function run(
  args: string[],
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn('curl', args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: timeoutMs, signal });
    let output = '';
    child.stdout.on('data', (chunk) => {
      if (output.length < 16384) output += chunk;
    });
    // curl's stderr can contain proxy credentials. Never include it in errors.
    child.stderr.resume();
    child.once('error', (cause) => {
      if (cause.name === 'AbortError') {
        reject(cause);
        return;
      }
      const error: Error & { code?: string; retryable?: boolean } = new Error(
        'Не удалось запустить curl. Установи curl 8.4+ или выбери загрузчик fetch.',
      );
      error.code = 'CURL_UNAVAILABLE';
      reject(error);
    });
    child.once('close', (code) => resolve({ code, output }));
  });
}

export async function checkCurl() {
  const result = await run(['--disable', '--version'], 5000);
  const version = /^curl (\d+)\.(\d+)/.exec(result.output);
  if (
    result.code !== 0 ||
    !version ||
    Number(version[1]) < 8 ||
    (Number(version[1]) === 8 && Number(version[2]) < 4)
  ) {
    throw new Error('Для загрузки нужен curl 8.4+ (потоковое ограничение размера).');
  }
}

export function parseCurlHeaders(text: string) {
  const blocks = text
    .split(/\r?\n\r?\n/)
    .map((block) => block.trim())
    .filter((block) => /^HTTP\/\S+ \d{3}/.test(block));
  const block = blocks.at(-1);
  if (!block) throw new Error('curl не вернул HTTP-заголовки источника.');
  const lines = block.split(/\r?\n/);
  const status = Number(/^HTTP\/\S+ (\d{3})/.exec(lines.shift()!)![1]);
  const headers = new Headers();
  for (const line of lines) {
    const colon = line.indexOf(':');
    if (colon > 0) headers.append(line.slice(0, colon), line.slice(colon + 1).trim());
  }
  return { status, headers, ok: status >= 200 && status < 300 };
}

export async function curlRequest(
  url: URL,
  destination: string,
  {
    maximumBytes,
    timeoutMs = 60000,
    signal,
    onBytes = () => {},
    range,
    ifRange,
  }: {
    maximumBytes: number;
    timeoutMs?: number;
    signal?: AbortSignal;
    onBytes?: (n: number) => void;
    range?: string;
    ifRange?: string;
  },
) {
  const temporary = await mkdtemp(join(tmpdir(), 'tonik-curl-'));
  const headerPath = join(temporary, 'headers');
  try {
    // No -L: every redirect is validated by downloadAudio before another request.
    let previousBytes = -1;
    const report = async () => {
      try {
        const bytes = (await stat(destination)).size;
        if (bytes !== previousBytes) {
          previousBytes = bytes;
          onBytes(bytes);
        }
      } catch {
        /* The destination is created after the response starts. */
      }
    };
    const timer = setInterval(() => {
      void report();
    }, 5000);
    timer.unref();
    let result;
    try {
      result = await run(
        [
          '--disable',
          '--silent',
          '--show-error',
          '--ipv4',
          '--http1.1',
          '--proto',
          '=https',
          '--connect-timeout',
          '10',
          '--max-time',
          String(Math.max(1, timeoutMs / 1000)),
          '--max-filesize',
          String(maximumBytes),
          ...(range ? ['--range', range, '--header', 'Accept-Encoding: identity'] : []),
          ...(ifRange ? ['--header', `If-Range: ${ifRange}`] : []),
          '--user-agent',
          'TonikMusicImporter/1.0',
          '--dump-header',
          headerPath,
          '--output',
          destination,
          '--url',
          url.href,
        ],
        timeoutMs + 1000,
        signal,
      );
    } finally {
      clearInterval(timer);
      await report();
    }
    if (result.code !== 0) {
      const reasons: Record<number, string> = {
        5: 'не найден прокси',
        6: 'не найден хост источника',
        7: 'соединение не установлено',
        28: 'истёк таймаут соединения или передачи',
        35: 'ошибка TLS',
        60: 'сертификат не прошёл проверку',
        63: 'превышен лимит размера',
      };
      const bytes = Math.max(0, previousBytes);
      let status = 0;
      try {
        if ((await stat(headerPath)).size <= 65536)
          status = parseCurlHeaders(await readFile(headerPath, 'utf8')).status;
      } catch {
        /* HTTP headers may not have arrived. */
      }
      const error: Error & { code?: string; retryable?: boolean } = new Error(
        `curl: ${reasons[result.code ?? 0] || 'ошибка передачи'} (код ${result.code ?? 'timeout'}, HTTP ${status}); получено ${bytes} байт.`,
      );
      error.retryable =
        [null, 5, 6, 7, 28].includes(result.code) && !([null, 28].includes(result.code) && bytes === 0);
      throw error;
    }
    if ((await stat(headerPath)).size > 65536) throw new Error('HTTP-заголовки превышают лимит.');
    return parseCurlHeaders(await readFile(headerPath, 'utf8'));
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

export async function curlProbe(url: URL, { ipv4 = false } = {}) {
  const result = await run(
    [
      '--disable',
      '--silent',
      '--show-error',
      ...(ipv4 ? ['--ipv4'] : []),
      '--proto',
      '=https',
      '--head',
      '--connect-timeout',
      '5',
      '--max-time',
      '10',
      '--output',
      process.platform === 'win32' ? 'NUL' : '/dev/null',
      '--write-out',
      '%{http_code}',
      '--url',
      url.href,
    ],
    11000,
  );
  return {
    code: result.code,
    status: /^\d{3}$/.test(result.output.trim()) ? Number(result.output.trim()) : 0,
  };
}

export async function curlBodyProbe(url: URL, { http1 = false } = {}) {
  const temporary = await mkdtemp(join(tmpdir(), 'tonik-body-probe-'));
  const headerPath = join(temporary, 'headers');
  let bytes = 0;
  let capped = false;
  try {
    const code = await new Promise<number | null>((resolve, reject) => {
      const child = spawn(
        'curl',
        [
          '--disable',
          '--silent',
          '--show-error',
          '--ipv4',
          ...(http1 ? ['--http1.1'] : []),
          '--proto',
          '=https',
          '--connect-timeout',
          '5',
          '--max-time',
          '15',
          '--user-agent',
          'TonikMusicImporter/1.0',
          '--range',
          '0-65535',
          '--dump-header',
          headerPath,
          '--output',
          '-',
          '--url',
          url.href,
        ],
        { stdio: ['ignore', 'pipe', 'pipe'], timeout: 17000 },
      );
      child.stdout.on('data', (chunk) => {
        bytes += chunk.length;
        if (!capped && bytes >= 65536) {
          capped = true;
          child.kill('SIGTERM');
        }
      });
      child.stderr.resume();
      child.once('error', () => reject(new Error('curl недоступен для GET-проверки')));
      child.once('close', resolve);
    });
    let response = null;
    try {
      if ((await stat(headerPath)).size <= 65536)
        response = parseCurlHeaders(await readFile(headerPath, 'utf8'));
    } catch {
      /* No complete HTTP response, but byte count/error still matter. */
    }
    return {
      status: response?.status || 0,
      code,
      bytes,
      capped,
      contentType: response?.headers.get('content-type') || 'не указан',
    };
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
