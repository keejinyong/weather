import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function findChrome() {
  for (const bin of [process.env.CHROME_BIN, 'google-chrome', 'chromium', 'chromium-browser']) {
    if (!bin) continue;
    if (bin.startsWith('/') && fs.existsSync(bin)) return bin;
    for (const dir of (process.env.PATH || '').split(':')) {
      const full = path.join(dir, bin);
      if (fs.existsSync(full)) return full;
    }
  }
  return null;
}

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = new URL(req.url, 'http://127.0.0.1').pathname;
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const full = path.resolve(rootDir, rel);
      if (!full.startsWith(rootDir) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(full);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

function makeMockForecast(latCount) {
  const days = [];
  const hours = [];
  const start = new Date('2026-12-09T00:00:00Z');
  for (let d = 0; d < 10; d += 1) {
    const dt = new Date(start.getTime() + d * 86400000);
    days.push(dt.toISOString().slice(0, 10));
    for (let h = 0; h < 24; h += 1) {
      hours.push(`${dt.toISOString().slice(0, 10)}T${String(h).padStart(2, '0')}:00`);
    }
  }
  const makeOne = (idx) => {
    const models = ['best_match', 'ecmwf_ifs', 'ecmwf_aifs025_single', 'icon_seamless', 'gfs_seamless'];
    const hourly = { time: hours };
    const daily = { time: days };
    const current = { time: '2026-12-09T12:00' };
    for (const m of models) {
      hourly[`temperature_2m_${m}`] = hours.map((_, i) => 12 + idx + Math.sin(i / 4) * 3);
      hourly[`apparent_temperature_${m}`] = hours.map((_, i) => 11 + idx + Math.sin(i / 4) * 3);
      hourly[`precipitation_probability_${m}`] = hours.map(() => 15);
      hourly[`precipitation_${m}`] = hours.map(() => 0);
      hourly[`weather_code_${m}`] = hours.map(() => 2);
      hourly[`wind_speed_10m_${m}`] = hours.map(() => 14);
      hourly[`relative_humidity_2m_${m}`] = hours.map(() => 62);
      hourly[`is_day_${m}`] = hours.map((_, i) => (i % 24 >= 7 && i % 24 < 19 ? 1 : 0));
      daily[`temperature_2m_max_${m}`] = days.map(() => 16 + idx);
      daily[`temperature_2m_min_${m}`] = days.map(() => 7 + idx);
      daily[`precipitation_probability_max_${m}`] = days.map(() => 20);
      daily[`precipitation_sum_${m}`] = days.map(() => 0);
      daily[`weather_code_${m}`] = days.map(() => 2);
      daily[`sunrise_${m}`] = days.map((d) => `${d}T07:05`);
      daily[`sunset_${m}`] = days.map((d) => `${d}T16:32`);
      daily[`uv_index_max_${m}`] = days.map(() => 3);
      daily[`wind_speed_10m_max_${m}`] = days.map(() => 22);
      current[`temperature_2m_${m}`] = 13.5 + idx;
      current[`apparent_temperature_${m}`] = 12.1 + idx;
      current[`relative_humidity_2m_${m}`] = 60;
      current[`dew_point_2m_${m}`] = 5.8;
      current[`weather_code_${m}`] = 2;
      current[`cloud_cover_${m}`] = 45;
      current[`surface_pressure_${m}`] = 1016;
      current[`wind_speed_10m_${m}`] = 14;
      current[`wind_direction_10m_${m}`] = 240;
      current[`wind_gusts_10m_${m}`] = 26;
      current[`is_day_${m}`] = 1;
    }
    return {
      timezone: 'America/New_York',
      timezone_abbreviation: 'EST',
      elevation: 10,
      current,
      minutely_15: {
        time: Array.from({ length: 12 }, (_, i) => `2026-12-09T12:${String((i * 15) % 60).padStart(2, '0')}`),
        precipitation_best_match: Array(12).fill(0),
        temperature_2m_best_match: Array(12).fill(13.5),
        weather_code_best_match: Array(12).fill(2),
      },
      hourly,
      daily,
    };
  };
  if (latCount > 1) {
    return Array.from({ length: latCount }, (_, i) => ({
      timezone: 'UTC',
      current: { temperature_2m_best_match: 10 + i, weather_code_best_match: 2, is_day_best_match: 1 },
      daily: {
        time: ['2026-12-09'],
        temperature_2m_max_best_match: [15 + i],
        temperature_2m_min_best_match: [6 + i],
        precipitation_probability_max_best_match: [25],
        weather_code_best_match: [2],
      },
    }));
  }
  return makeOne(0);
}

async function launchCdp(chromePath) {
  const userDataDir = fs.mkdtempSync('/tmp/weather-smoke-');
  const proc = spawn(
    chromePath,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const wsUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chrome DevTools failed to start')), 15000);
    let stderr = '';
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}): ${stderr}`));
    });
  });

  const targetList = await fetch(wsUrl.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*$/, '/json/list')).then(
    (r) => r.json()
  );
  const pageTarget = targetList.find((t) => t.type === 'page');
  assert.ok(pageTarget && pageTarget.webSocketDebuggerUrl, 'No page target found');

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let seq = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method && listeners.has(msg.method)) {
      for (const fn of listeners.get(msg.method)) fn(msg.params);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const on = (method, fn) => {
    if (!listeners.has(method)) listeners.set(method, []);
    listeners.get(method).push(fn);
  };

  return {
    send,
    on,
    close() {
      try {
        ws.close();
      } catch (_err) {}
      proc.kill('SIGKILL');
      fs.rmSync(userDataDir, { recursive: true, force: true });
    },
  };
}

async function run() {
  const chrome = findChrome();
  assert.ok(chrome, 'Chrome/Chromium binary not found');
  const { server, baseUrl } = await startStaticServer(ROOT);
  const cdp = await launchCdp(chrome);
  const errors = [];
  let compareRequests = 0;

  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: 'https://*' }] });

    cdp.on('Runtime.exceptionThrown', (ev) => {
      errors.push(`Runtime exception: ${ev.exceptionDetails?.text || 'unknown'}`);
    });
    cdp.on('Runtime.consoleAPICalled', (ev) => {
      if (ev.type === 'error') {
        errors.push(`console.error: ${(ev.args || []).map((a) => a.value || a.description).join(' ')}`);
      }
    });
    cdp.on('Fetch.requestPaused', async (ev) => {
      const url = ev.request.url;
      let body = '{}';
      if (url.includes('api.open-meteo.com/v1/forecast')) {
        const u = new URL(url);
        const lats = (u.searchParams.get('latitude') || '').split(',').filter(Boolean);
        if (lats.length > 1) compareRequests += 1;
        body = JSON.stringify(makeMockForecast(lats.length));
      } else if (url.includes('air-quality-api.open-meteo.com')) {
        body = JSON.stringify({ current: { uv_index: 2, us_aqi: 28, pm2_5: 5.1 } });
      }
      await cdp.send('Fetch.fulfillRequest', {
        requestId: ev.requestId,
        responseCode: 200,
        responseHeaders: [
          { name: 'Content-Type', value: 'application/json' },
          { name: 'Access-Control-Allow-Origin', value: '*' },
        ],
        body: Buffer.from(body).toString('base64'),
      });
    });

    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `
        window.__cls = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if (!e.hadRecentInput) window.__cls += e.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
      `,
    });

    await cdp.send('Page.navigate', { url: `${baseUrl}/` });
    await new Promise((r) => setTimeout(r, 1500));

    const evalJs = async (expression) => {
      const res = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.text);
      return res.result.value;
    };

    const state = await evalJs(`({
      city: document.getElementById('hero-city')?.textContent?.trim() || '',
      temp: document.getElementById('hero-temp')?.textContent?.trim() || '',
      days: document.querySelectorAll('#date-pills .day-row').length,
      tiles: document.querySelectorAll('#conditions-grid .cond-tile').length,
      nowcastDry: document.getElementById('nowcast-card')?.classList.contains('is-dry') || false,
      cls: window.__cls || 0,
    })`);

    assert.ok(state.city && state.city !== 'Loading...', `Hero city failed to render: ${JSON.stringify(state)}`);
    assert.ok(state.temp && state.temp !== '--°', `Hero temp failed to render: ${JSON.stringify(state)}`);
    assert.equal(state.days, 10, `Expected 10 forecast rows, got ${state.days}`);
    assert.ok(state.tiles >= 4, `Expected condition tiles, got ${state.tiles}`);
    assert.equal(state.nowcastDry, true, 'Expected dry single-line nowcast');
    assert.ok(state.cls < 0.15, `CLS too high: ${state.cls}`);

    // Open Compare modal and verify 1 batch request loads all trip stops.
    await evalJs(`document.getElementById('compare-btn').click()`);
    await new Promise((r) => setTimeout(r, 600));
    const compareCards = await evalJs(`({
      total: document.querySelectorAll('#compare-list .compare-card').length,
      populated: Array.from(document.querySelectorAll('#compare-list .compare-temp')).filter((el) => el.textContent && el.textContent !== '--°').length,
    })`);
    assert.ok(compareCards.total >= 5, `Expected compare cards, got ${compareCards.total}`);
    assert.equal(compareCards.populated, compareCards.total, `Expected all compare cards populated: ${JSON.stringify(compareCards)}`);
    assert.equal(compareRequests, 1, `Expected 1 batch Open-Meteo request for Compare, got ${compareRequests}`);

    assert.deepEqual(errors, [], `Browser errors detected: ${errors.join('; ')}`);
    console.log(
      `PASS weather smoke (${state.city} ${state.temp}, ${state.days} days, ${compareCards.populated}/${compareCards.total} compare in ${compareRequests} request, CLS ${state.cls.toFixed(4)})`
    );
  } finally {
    cdp.close();
    server.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
