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
    const models = [
      'best_match',
      'ecmwf_ifs',
      'ecmwf_aifs025_single',
      'icon_seamless',
      'gfs_seamless',
      'ukmo_global_deterministic_10km',
      'gem_global',
      'meteofrance_arpege_world',
    ];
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
      hourly[`wind_direction_10m_${m}`] = hours.map(() => 240);
      hourly[`wind_gusts_10m_${m}`] = hours.map(() => (m === 'ecmwf_aifs025_single' ? null : 28));
      hourly[`relative_humidity_2m_${m}`] = hours.map(() => 62);
      hourly[`cloud_cover_${m}`] = hours.map(() => 45);
      hourly[`cloud_cover_low_${m}`] = hours.map(() => 25);
      hourly[`cloud_cover_mid_${m}`] = hours.map(() => 35);
      hourly[`cloud_cover_high_${m}`] = hours.map(() => 20);
      if (m === 'best_match' || m === 'gfs_seamless') {
        hourly[`uv_index_${m}`] = hours.map((_, i) => (i % 24 >= 9 && i % 24 <= 15 ? 4 : 0));
      }
      if (m === 'best_match' || m === 'gfs_seamless' || m === 'icon_seamless') {
        hourly[`freezing_level_height_${m}`] = hours.map(() => 1850);
      }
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
      daily[`wind_gusts_10m_max_${m}`] = days.map(() => (m === 'ecmwf_aifs025_single' ? null : 36));
      daily[`wind_direction_10m_dominant_${m}`] = days.map(() => 240);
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
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      } catch (_err) {
        // Ignore async Chrome child process flush race during tmp cleanup
      }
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
      let contentType = 'application/json';
      let body = '{}';
      if (url.includes('api.open-meteo.com/v1/forecast')) {
        const u = new URL(url);
        const lats = (u.searchParams.get('latitude') || '').split(',').filter(Boolean);
        if (lats.length > 1) compareRequests += 1;
        body = JSON.stringify(makeMockForecast(lats.length));
      } else if (url.includes('air-quality-api.open-meteo.com')) {
        body = JSON.stringify({ current: { uv_index: 2, us_aqi: 28, pm2_5: 5.1 } });
      } else if (
        url.includes('embed.windy.com') ||
        url.includes('meteoblue.com') ||
        url.includes('windguru.cz')
      ) {
        contentType = 'text/html; charset=utf-8';
        body = '<!doctype html><html><body>mock provider widget</body></html>';
      }
      await cdp.send('Fetch.fulfillRequest', {
        requestId: ev.requestId,
        responseCode: 200,
        responseHeaders: [
          { name: 'Content-Type', value: contentType },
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
      briefingVisible: !document.getElementById('briefing-card')?.classList.contains('hidden'),
      briefingHeadline: document.getElementById('briefing-headline')?.textContent?.trim() || '',
      briefingExpect: document.getElementById('briefing-expect')?.textContent?.trim() || '',
      briefingPrepare: document.getElementById('briefing-prepare')?.textContent?.trim() || '',
      nowcastDry: document.getElementById('nowcast-card')?.classList.contains('is-dry') || false,
      trailVisible: !document.getElementById('trail-card')?.classList.contains('hidden'),
      trailCols: document.querySelectorAll('#trail-table thead th').length,
      trailTabs: document.querySelectorAll('#trail-model-tabs .seg-pill').length,
      modelRows: document.querySelectorAll('#model-rows tr').length,
      startupIframes: document.querySelectorAll('#provider-stage iframe').length,
      cls: window.__cls || 0,
    })`);

    assert.ok(state.city && state.city !== 'Loading...', `Hero city failed to render: ${JSON.stringify(state)}`);
    assert.ok(state.temp && state.temp !== '--°', `Hero temp failed to render: ${JSON.stringify(state)}`);
    assert.equal(state.days, 10, `Expected 10 forecast rows, got ${state.days}`);
    assert.ok(state.tiles >= 4, `Expected condition tiles, got ${state.tiles}`);
    assert.equal(state.briefingVisible, true, 'Expected Daily Summary card visible');
    assert.ok(state.briefingHeadline.length > 8, `Expected briefing headline, got: ${state.briefingHeadline}`);
    assert.ok(state.briefingExpect.length > 20, `Expected briefing forecast copy, got: ${state.briefingExpect}`);
    assert.ok(state.briefingPrepare.includes('How to prepare:'), `Expected briefing prepare copy, got: ${state.briefingPrepare}`);
    assert.equal(state.nowcastDry, true, 'Expected dry single-line nowcast');
    assert.equal(state.trailVisible, true, 'Expected Wind & Mountain card visible');
    assert.ok(state.trailCols >= 9, `Expected 3h columns in Wind & Mountain table, got ${state.trailCols}`);
    assert.equal(state.trailTabs, 4, `Expected 4 trail model tabs, got ${state.trailTabs}`);
    assert.equal(state.modelRows, 8, `Expected 8 models in consensus table, got ${state.modelRows}`);
    assert.equal(state.startupIframes, 0, 'Expected 0 provider iframes before disclosure is opened');
    assert.ok(state.cls < 0.15, `CLS too high: ${state.cls}`);

    // Selecting Tomorrow updates the Daily Summary title cleanly, then switch back to Today
    await evalJs(`document.querySelectorAll('#date-pills .day-row')[1].click()`);
    const tomorrowTitle = await evalJs(`document.getElementById('briefing-title')?.textContent?.trim() || ''`);
    assert.match(tomorrowTitle, /Tomorrow Summary|Summary/, `Expected future day summary title, got: ${tomorrowTitle}`);
    await evalJs(`document.getElementById('back-today-btn').click()`);

    // Switch Wind & Mountain tab to GFS 13km (Windguru)
    await evalJs(`document.querySelectorAll('#trail-model-tabs .seg-pill')[1].click()`);
    const gfsNote = await evalJs(`document.getElementById('trail-footnote')?.textContent || ''`);
    assert.match(gfsNote, /Windguru/i, `Expected Windguru note after clicking GFS 13km tab, got: ${gfsNote}`);

    // Open Windy / Meteoblue / Windguru disclosure and verify lazy-loaded iframe switching + cleanup
    await evalJs(`document.querySelector('#providers-disclosure summary').click()`);
    await new Promise((r) => setTimeout(r, 250));
    const windySrc = await evalJs(`document.querySelector('#provider-stage iframe')?.src || ''`);
    assert.ok(windySrc.startsWith('https://embed.windy.com/embed.html?'), `Expected Windy iframe, got: ${windySrc}`);

    await evalJs(`document.querySelector('#provider-tabs [data-provider="meteoblue"]').click()`);
    await new Promise((r) => setTimeout(r, 200));
    const mbSrc = await evalJs(`document.querySelector('#provider-stage iframe')?.src || ''`);
    assert.ok(mbSrc.startsWith('https://www.meteoblue.com/en/weather/widget/three/'), `Expected Meteoblue iframe, got: ${mbSrc}`);

    await evalJs(`document.querySelector('#provider-tabs [data-provider="windguru"]').click()`);
    await new Promise((r) => setTimeout(r, 200));
    const wgSrc = await evalJs(`document.querySelector('#provider-stage iframe')?.src || ''`);
    assert.ok(wgSrc.startsWith('https://www.windguru.cz/widget-fcst-iframe.php?'), `Expected Windguru iframe, got: ${wgSrc}`);

    await evalJs(`document.querySelector('#providers-disclosure summary').click()`);
    await new Promise((r) => setTimeout(r, 150));
    const closedIframes = await evalJs(`document.querySelectorAll('#provider-stage iframe').length`);
    assert.equal(closedIframes, 0, 'Expected iframe to unmount when provider disclosure closes');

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
      `PASS weather smoke (${state.city} ${state.temp}, ${state.days} days, ${state.modelRows} models, 3 providers lazy-loaded, ${compareCards.populated}/${compareCards.total} compare in ${compareRequests} request, CLS ${state.cls.toFixed(4)})`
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
