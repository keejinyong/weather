import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../weather-engine.js');

function makeHourlyTimes(startIso, count) {
  const out = [];
  const start = Date.parse(startIso + ':00Z');
  for (let i = 0; i < count; i++) {
    const d = new Date(start + i * 3600 * 1000);
    out.push(d.toISOString().slice(0, 16));
  }
  return out;
}

test('detectBestMatchAlias detects mirrored global model and preserves distinct regional model', () => {
  const times = makeHourlyTimes('2026-12-08T00', 24);
  const base = times.map((_, i) => 25 + i * 0.2);

  // Singapore-like case: best_match === ecmwf_ifs
  const sgHourly = {
    time: times,
    temperature_2m_best_match: base.slice(),
    temperature_2m_ecmwf_ifs: base.slice(),
    temperature_2m_ecmwf_aifs025_single: base.map((v) => v + 0.6),
    temperature_2m_icon_seamless: base.map((v) => v + 1.0),
    temperature_2m_gfs_seamless: base.map((v) => v + 0.4),
  };
  const sgAlias = E.detectBestMatchAlias(sgHourly);
  assert.equal(sgAlias.aliasedTo, 'ecmwf_ifs');
  assert.match(sgAlias.label, /ECMWF IFS/);

  // Tokyo-like case: best_match differs from all global models
  const tyoHourly = {
    ...sgHourly,
    temperature_2m_best_match: base.map((v) => v - 0.8),
  };
  const tyoAlias = E.detectBestMatchAlias(tyoHourly);
  assert.equal(tyoAlias.aliasedTo, null);
  assert.equal(tyoAlias.label, 'Regional High-Res');
});

test('computeMultiModelConsensus interpolates sub-hour, excludes duplicate alias weight, and handles 10-day partial nulls', () => {
  const times = makeHourlyTimes('2026-12-08T00', 24);
  const days = Array.from({ length: 10 }, (_, i) => `2026-12-${String(8 + i).padStart(2, '0')}`);

  const json = {
    timezone: 'Asia/Singapore',
    timezone_abbreviation: 'GMT+8',
    elevation: 46,
    current: {
      time: '2026-12-08T06:45',
      temperature_2m: 26.0,
      apparent_temperature: 30.0,
      relative_humidity_2m: 88,
      dew_point_2m: 23.8,
      weather_code: 2,
      wind_speed_10m: 8.0,
      wind_gusts_10m: 15.0,
      surface_pressure: 1011,
      cloud_cover: 45,
      is_day: 0,
    },
    hourly: {
      time: times,
      // Mirrors ecmwf_ifs -> should be excluded from weighting so ecmwf_ifs isn't double-counted
      temperature_2m_best_match: times.map((_, i) => (i === 6 ? 25.0 : i === 7 ? 26.0 : 25.0)),
      temperature_2m_ecmwf_ifs: times.map((_, i) => (i === 6 ? 25.0 : i === 7 ? 26.0 : 25.0)),
      temperature_2m_ecmwf_aifs025_single: times.map((_, i) => (i === 6 ? 26.0 : i === 7 ? 27.0 : 26.0)),
      temperature_2m_icon_seamless: times.map((_, i) => (i === 6 ? 26.4 : i === 7 ? 26.4 : 26.4)),
      temperature_2m_gfs_seamless: times.map((_, i) => (i === 6 ? 25.8 : i === 7 ? 25.8 : 25.8)),
      apparent_temperature_best_match: times.map(() => 29.0),
      apparent_temperature_ecmwf_ifs: times.map(() => 29.0),
      apparent_temperature_ecmwf_aifs025_single: times.map(() => 30.5),
      apparent_temperature_icon_seamless: times.map(() => 31.0),
      apparent_temperature_gfs_seamless: times.map(() => 29.8),
      precipitation_probability_best_match: times.map(() => 10),
      precipitation_probability_ecmwf_ifs: times.map(() => 10),
      precipitation_probability_ecmwf_aifs025_single: times.map(() => 20),
      precipitation_probability_icon_seamless: times.map(() => 0),
      precipitation_probability_gfs_seamless: times.map(() => 60),
      precipitation_best_match: times.map(() => 0),
      precipitation_ecmwf_ifs: times.map(() => 0),
      precipitation_ecmwf_aifs025_single: times.map(() => 0),
      precipitation_icon_seamless: times.map(() => 0),
      precipitation_gfs_seamless: times.map(() => 0.4),
      weather_code_best_match: times.map(() => 2),
      weather_code_ecmwf_ifs: times.map(() => 2),
      weather_code_ecmwf_aifs025_single: times.map(() => 3),
      weather_code_icon_seamless: times.map(() => 3),
      weather_code_gfs_seamless: times.map(() => 61),
    },
    daily: {
      time: days,
      temperature_2m_max_best_match: days.map(() => 32.0),
      temperature_2m_min_best_match: days.map(() => 25.0),
      temperature_2m_max_ecmwf_ifs: days.map(() => 32.0),
      temperature_2m_min_ecmwf_ifs: days.map(() => 25.0),
      temperature_2m_max_ecmwf_aifs025_single: days.map(() => 31.2),
      temperature_2m_min_ecmwf_aifs025_single: days.map(() => 25.6),
      // ICON stops at day 7 (days 8..10 are null)
      temperature_2m_max_icon_seamless: days.map((_, i) => (i < 7 ? 33.0 : null)),
      temperature_2m_min_icon_seamless: days.map((_, i) => (i < 7 ? 26.0 : null)),
      temperature_2m_max_gfs_seamless: days.map(() => 32.4),
      temperature_2m_min_gfs_seamless: days.map(() => 25.4),
      precipitation_probability_max_best_match: days.map(() => 40),
      precipitation_probability_max_ecmwf_ifs: days.map(() => 40),
      precipitation_probability_max_ecmwf_aifs025_single: days.map(() => 50),
      precipitation_probability_max_icon_seamless: days.map((_, i) => (i < 7 ? 20 : null)),
      precipitation_probability_max_gfs_seamless: days.map(() => 70),
      precipitation_sum_best_match: days.map(() => 2.2),
      precipitation_sum_ecmwf_ifs: days.map(() => 2.2),
      precipitation_sum_ecmwf_aifs025_single: days.map(() => 1.8),
      precipitation_sum_icon_seamless: days.map((_, i) => (i < 7 ? 0.2 : null)),
      precipitation_sum_gfs_seamless: days.map(() => 5.0),
      weather_code_best_match: days.map(() => 80),
      // UV index only populated on best_match & gfs_seamless
      uv_index_max_best_match: days.map(() => 8.5),
      uv_index_max_ecmwf_ifs: days.map(() => null),
      sunrise_best_match: days.map((d) => `${d}T06:54`),
      sunset_best_match: days.map((d) => `${d}T19:02`),
      wind_speed_10m_max_best_match: days.map(() => 16.2),
    },
  };

  const c = E.computeMultiModelConsensus(json, Date.parse('2026-12-08T06:45:00+08:00'));
  assert.equal(c.bestMatchAlias, 'ecmwf_ifs');

  // Verify :45 interpolation: ecmwf_ifs=25.75, aifs=26.75, icon=26.4, gfs=25.8
  // Distinct normalized weights: 0.22/0.70, 0.28/0.70, 0.12/0.70, 0.08/0.70
  const expectedMean =
    (25.75 * 0.22 + 26.75 * 0.28 + 26.4 * 0.12 + 25.8 * 0.08) / (0.22 + 0.28 + 0.12 + 0.08);
  assert.equal(c.now.tempC, Math.round(expectedMean * 10) / 10);
  assert.equal(c.now.confidence, 'high'); // (26.75 - 25.75)/2 = 0.5 <= 0.8
  assert.equal(c.now.models[0].isAlias, true);

  // Median rain prob across distinct [10, 20, 0, 60] => (10+20)/2 = 15
  assert.equal(c.now.precipProb, 15);
  assert.equal(c.now.modelsWithRain, 1);
  assert.equal(c.now.totalPrecipModels, 4);

  // Day 10 should still compute valid consensus even though ICON is null
  assert.equal(c.daily.length, 10);
  assert.ok(Number.isFinite(c.daily[9].maxTempC));
  assert.equal(c.daily[9].uvIndexMax, 8.5);
});

test('parseNeaSingapore picks nearest non-stale sensors, string WBGT, and BOM apparent temp', () => {
  const nowMs = Date.parse('2026-12-08T06:48:00+08:00');
  const tempJson = {
    data: {
      stations: [
        { id: 'S109', name: 'Ang Mo Kio', location: { latitude: 1.3793, longitude: 103.85 } },
        { id: 'S24', name: 'Changi', location: { latitude: 1.3678, longitude: 103.9826 } },
      ],
      readings: [
        {
          timestamp: '2026-12-08T06:45:00+08:00',
          data: [
            { stationId: 'S109', value: 27.2 },
            { stationId: 'S24', value: 26.8 },
          ],
        },
      ],
    },
  };
  const rhJson = {
    data: {
      stations: [{ id: 'S109', name: 'Ang Mo Kio', location: { latitude: 1.3793, longitude: 103.85 } }],
      readings: [{ timestamp: '2026-12-08T06:45:00+08:00', data: [{ stationId: 'S109', value: 88 }] }],
    },
  };
  const rainJson = {
    data: {
      stations: [{ id: 'S218', name: 'Bukit Batok', location: { latitude: 1.3649, longitude: 103.7506 } }],
      readings: [{ timestamp: '2026-12-08T06:45:00+08:00', data: [{ stationId: 'S218', value: 0.4 }] }],
    },
  };
  const forecast2hJson = {
    data: {
      area_metadata: [
        { name: 'Bishan', label_location: { latitude: 1.3508, longitude: 103.839 } },
        { name: 'Changi', label_location: { latitude: 1.357, longitude: 103.987 } },
      ],
      items: [
        {
          valid_period: { text: '6.30 am to 8.30 am' },
          forecasts: [
            { area: 'Bishan', forecast: 'Showers' },
            { area: 'Changi', forecast: 'Partly Cloudy' },
          ],
        },
      ],
    },
  };
  const wbgtJson = {
    data: {
      records: [
        {
          datetime: '2026-12-08T06:30:00+08:00',
          item: {
            readings: [
              {
                station: { id: 'S124', name: 'Changi', townCenter: 'Changi' },
                location: { latitude: '1.36777', longitude: '103.98226' },
                wbgt: '31.4',
                heatStress: 'Moderate',
              },
            ],
          },
        },
      ],
    },
  };

  const res = E.parseNeaSingapore({
    tempJson,
    rhJson,
    rainJson,
    forecast2hJson,
    wbgtJson,
    lat: 1.3521,
    lon: 103.8198,
    nowMs,
  });

  assert.equal(res.hasLiveTemp, true);
  assert.equal(res.stationId, 'S109');
  assert.equal(res.tempC, 27.2);
  assert.equal(res.rhPct, 88);
  assert.equal(res.rainfallMm, 0.4);
  assert.equal(res.forecast2h.area, 'Bishan');
  assert.equal(res.forecast2h.forecast, 'Showers');
  assert.equal(res.wbgt.wbgtC, 31.4);
  assert.equal(res.wbgt.heatStress, 'Moderate');
  assert.ok(res.apparentTempC > 30);

  // Stale temp reading (>90m) should reject temperature sensor
  const staleRes = E.parseNeaSingapore({
    tempJson,
    rhJson: null,
    rainJson: null,
    forecast2hJson: null,
    wbgtJson: null,
    lat: 1.3521,
    lon: 103.8198,
    nowMs: nowMs + 120 * 60000,
  });
  assert.equal(staleRes, null);
});

test('parseNwsObservation converts wind units, rejects null/distant/stale sensors, and sorts alerts', () => {
  const nowMs = Date.parse('2026-12-07T22:00:00Z');
  const sfStation = {
    geometry: { coordinates: [-122.419, 37.775] },
    properties: { stationIdentifier: 'SFOC1', name: 'San Francisco Downtown' },
  };

  const validObs = {
    properties: {
      timestamp: '2026-12-07T21:43:00+00:00',
      temperature: { unitCode: 'wmoUnit:degC', value: 15.2 },
      relativeHumidity: { unitCode: 'wmoUnit:percent', value: 64.5 },
      windSpeed: { unitCode: 'wmoUnit:m_s-1', value: 5.0 },
      windGust: { unitCode: 'wmoUnit:km_h-1', value: 28.0 },
      barometricPressure: { unitCode: 'wmoUnit:Pa', value: 101840 },
      textDescription: 'Mostly Clear',
    },
  };

  const parsed = E.parseNwsObservation(sfStation, validObs, 37.7749, -122.4194, nowMs);
  assert.equal(parsed.tempC, 15.2);
  assert.equal(parsed.windKmh, 18.0);
  assert.equal(parsed.windGustsKmh, 28.0);
  assert.equal(parsed.pressureHpa, 1018);
  assert.equal(parsed.textDescription, 'Mostly Clear');

  // Null temp returns null so caller falls back to next station
  const nullObs = { properties: { timestamp: '2026-12-07T21:43:00+00:00', temperature: { value: null } } };
  assert.equal(E.parseNwsObservation(sfStation, nullObs, 37.7749, -122.4194, nowMs), null);

  // Too distant station (>35 km) rejected
  const farStation = { geometry: { coordinates: [-121.8, 37.3] }, properties: { stationIdentifier: 'KSJC' } };
  assert.equal(E.parseNwsObservation(farStation, validObs, 37.7749, -122.4194, nowMs), null);

  const alerts = E.parseNwsAlerts({
    features: [
      { properties: { event: 'Coastal Flood Advisory', severity: 'Minor', headline: 'Minor flooding' } },
      { properties: { event: 'Tornado Warning', severity: 'Extreme', headline: 'Take shelter' } },
      { properties: { event: 'High Wind Watch', severity: 'Moderate', headline: 'Gusts 50mph' } },
    ],
  });
  assert.deepEqual(
    alerts.map((a) => a.severity),
    ['Extreme', 'Moderate', 'Minor']
  );
});

test('extractCitiesFromCityFlowPayload computes median stop coords and mergeCityLists deduplicates', () => {
  const payload = {
    ok: true,
    cities: [
      {
        name: 'Tokyo (Sample)',
        dateRange: 'Dec 10-14',
        days: [
          {
            stops: [
              { lat: 35.7148, lng: 139.7967 },
              { lat: 35.6764, lng: 139.6993 },
              { lat: 35.6622, lng: 139.7171 },
            ],
          },
        ],
      },
      {
        name: 'Kyoto',
        dateRange: 'Dec 15-17',
        days: [{ stops: [{ name: 'Fushimi Inari' }] }],
      },
    ],
  };

  const cities = E.extractCitiesFromCityFlowPayload(payload);
  assert.equal(cities.length, 2);
  assert.equal(cities[0].name, 'Tokyo');
  assert.equal(cities[0].lat, 35.6764);
  assert.equal(cities[0].lon, 139.7171);
  assert.equal(cities[0].needsGeocode, false);
  assert.equal(cities[1].name, 'Kyoto');
  assert.equal(cities[1].needsGeocode, true);

  const merged = E.mergeCityLists(
    [{ id: '1', name: 'Tokyo Pin', lat: 35.68, lon: 139.72 }],
    cities
  );
  // Proximity < 25km deduplicates Tokyo while keeping Kyoto
  assert.equal(merged.length, 2);
  assert.equal(merged[0].dateRange, 'Dec 10-14');
});

test('share URL codec round-trips safely, rejects invalid coords/XSS, and omits today date', () => {
  const qs = E.encodeShareParams({
    cities: [
      { name: 'Singapore', lat: 1.35214, lon: 103.81981, tz: 'Asia/Singapore' },
      { name: 'Cusco <script>', lat: -13.5319, lon: -71.9675, tz: 'America/Lima' },
    ],
    activeIndex: 1,
    activeIsGps: false,
    date: '2026-12-08',
    todayDate: '2026-12-08',
    unit: 'f',
  });
  // Today date should be omitted so shared link stays live on today
  assert.equal(qs.includes('d='), false);
  assert.equal(qs.includes('<'), false);
  assert.equal(qs.includes('api='), false);

  const decoded = E.decodeShareParams(qs);
  assert.equal(decoded.hasShareData, true);
  assert.equal(decoded.cities.length, 2);
  assert.equal(decoded.cities[0].name, 'Singapore');
  assert.equal(decoded.cities[1].name, 'Cusco script');
  assert.equal(decoded.activeIndex, 1);
  assert.equal(decoded.unit, 'f');
  assert.equal(decoded.date, null);

  // Reject out-of-range coordinates and ignore credential keys
  const bad = E.decodeShareParams('?c=Bad~95.0~10.0~UTC|Valid~1.35~103.8~Asia/Singapore&d=2026-12-12&api=https://evil.test&k=secret');
  assert.equal(bad.cities.length, 1);
  assert.equal(bad.cities[0].name, 'Valid');
  assert.equal(bad.date, '2026-12-12');
});

test('timezone formatting and temperature unit helpers work accurately', () => {
  const fixedMs = Date.UTC(2026, 11, 8, 2, 0, 0); // 10:00 SGT on Dec 8, 18:00 PST on Dec 7
  assert.equal(E.getLocalDateIso('Asia/Singapore', fixedMs), '2026-12-08');
  assert.equal(E.getLocalDateIso('America/Los_Angeles', fixedMs), '2026-12-07');
  assert.equal(E.formatTemp(25.0, 'c', 1), '25.0°');
  assert.equal(E.formatTemp(25.0, 'f', 0), '77°');
  assert.equal(E.formatWind(16.1, 'f'), '10 mph');
});

test('supports up to 30 cities, optional 5th dateRange segment, and tripStops merging', () => {
  const cities25 = Array.from({ length: 25 }, (_, i) => ({
    name: `Stop ${i + 1}`,
    lat: -45 + i * 2,
    lon: -70 + i * 2,
    tz: 'UTC',
    dateRange: `${i + 1}-${i + 2} Jan`,
  }));
  const qs = E.encodeShareParams({
    cities: cities25,
    activeIndex: 24,
    activeIsGps: false,
    unit: 'c',
  });
  const decoded = E.decodeShareParams(qs);
  assert.equal(decoded.cities.length, 25);
  assert.equal(decoded.activeIndex, 24);
  assert.equal(decoded.cities[0].dateRange, '1-2 Jan');
  assert.equal(decoded.cities[24].dateRange, '25-26 Jan');

  // Sanitization strips control chars and ~|<> delimiters from dateRange
  const cleanDr = E.sanitizeDateRange('10-18 Dec <bad>~|extra');
  assert.equal(cleanDr, '10-18 Dec bad extra');

  // extractCitiesFromCityFlowPayload merges cities + tripStops without duplicates
  const extracted = E.extractCitiesFromCityFlowPayload({
    cities: [{ name: 'New York', dateRange: '7-9 Dec', days: [{ stops: [{ lat: 40.7143, lng: -74.006 }] }] }],
    tripStops: [
      { name: 'New York', lat: 40.71, lon: -74.0, dateRange: '7-9 Dec' },
      { name: 'Cusco', lat: -13.5319, lon: -71.967, tz: 'America/Lima', dateRange: '23-28 Jan' },
    ],
  });
  assert.equal(extracted.length, 2);
  assert.equal(extracted[1].name, 'Cusco');
  assert.equal(extracted[1].dateRange, '23-28 Jan');
});

test('filters sentinel DEM elevation (-9999) to null', () => {
  const times = makeHourlyTimes('2026-12-08T00', 12);
  const json = {
    timezone: 'America/Punta_Arenas',
    elevation: -9999,
    current: { time: '2026-12-08T06:00', temperature_2m: 9.0, weather_code: 2, is_day: 1 },
    hourly: {
      time: times,
      temperature_2m_best_match: times.map(() => 9.0),
      temperature_2m_ecmwf_ifs: times.map(() => 9.0),
    },
    daily: { time: ['2026-12-08'], temperature_2m_max_ecmwf_ifs: [12], temperature_2m_min_ecmwf_ifs: [4] },
  };
  const c = E.computeMultiModelConsensus(json, Date.parse('2026-12-08T06:00:00-03:00'));
  assert.equal(c.elevationM, null);
});

test('preserves country metadata, rejects null coords, and syncTripCities drops stale stops while keeping manual pins', () => {
  const extracted = E.extractCitiesFromCityFlowPayload({
    cities: [{ name: 'New York', dateRange: '7-9 Dec', days: [{ stops: [{ lat: 40.7143, lng: -74.006 }] }] }],
    tripStops: [
      { name: 'New York', country: 'United States', countryCode: 'US', dateRange: '7-9 Dec', lat: null, lon: null },
      { name: 'La Paz', country: 'Bolivia', countryCode: 'BO', dateRange: '17-19 Jan', lat: -16.5, lon: -68.15 },
      { name: 'Sacred Valley', country: 'Peru', countryCode: 'PE', dateRange: '19-23 Jan', fallbackQuery: 'Urubamba' },
    ],
  });
  assert.equal(extracted.length, 3);
  assert.equal(extracted[0].country, 'United States');
  assert.equal(extracted[0].countryCode, 'US');
  assert.equal(extracted[0].lat, 40.7143);
  assert.equal(extracted[2].lat, null);
  assert.equal(extracted[2].needsGeocode, true);
  assert.equal(extracted[2].fallbackQuery, 'Urubamba');

  const synced = E.syncTripCities(
    [
      { id: 'starter-sg', name: 'Singapore', lat: 1.35, lon: 103.82, source: 'starter' },
      { id: 'trip-rome', name: 'Rome', lat: 41.9, lon: 12.49, source: 'trip' },
      { id: 'manual-kyoto', name: 'Kyoto', lat: 35.01, lon: 135.76, source: 'manual' },
    ],
    [
      { name: 'New York', lat: 40.7143, lon: -74.006, country: 'United States', countryCode: 'US', dateRange: '7-9 Dec' },
      { name: 'La Paz', lat: -16.5, lon: -68.15, country: 'Bolivia', countryCode: 'BO', dateRange: '17-19 Jan' },
    ]
  );
  assert.deepEqual(
    synced.map((c) => [c.name, c.source]),
    [
      ['New York', 'trip'],
      ['La Paz', 'trip'],
      ['Kyoto', 'manual'],
    ]
  );
});

test('bundled trip-stops.json contains valid geocoded stops with dates and syncs cleanly', () => {
  const raw = JSON.parse(readFileSync(new URL('../trip-stops.json', import.meta.url), 'utf8'));
  assert.equal(raw.v, 1);
  assert.ok(Array.isArray(raw.tripStops));
  assert.equal(raw.tripStops.length, 23);

  const extracted = E.extractCitiesFromCityFlowPayload(raw);
  assert.equal(extracted.length, 23);
  for (const stop of extracted) {
    assert.equal(stop.needsGeocode, false, `Missing coords for ${stop.name}`);
    assert.ok(typeof stop.lat === 'number' && stop.lat >= -90 && stop.lat <= 90);
    assert.ok(typeof stop.lon === 'number' && stop.lon >= -180 && stop.lon <= 180);
    assert.ok(stop.tz.length > 0, `Missing tz for ${stop.name}`);
    assert.ok(stop.dateRange.length > 0, `Missing dateRange for ${stop.name}`);
  }

  const synced = E.syncTripCities(
    [
      { id: 'starter-sg', name: 'Singapore', lat: 1.3521, lon: 103.8198, source: 'starter' },
      { id: 'manual-zurich', name: 'Zurich', lat: 47.3769, lon: 8.5417, source: 'manual' },
    ],
    extracted
  );
  assert.equal(synced.length, 24);
  assert.equal(synced[0].name, 'New York');
  assert.equal(synced[0].dateRange, '7-9 Dec');
  assert.equal(synced[22].name, 'Stellenbosch');
  assert.equal(synced[22].dateRange, '6-10 Mar');
  assert.equal(synced[23].name, 'Zurich');
  assert.equal(synced[23].source, 'manual');
});

test('buildLayeringAdvice adapts across Patagonia gales, Atacama swings/altitude, and tropical heat', () => {
  // 1. Patagonia gale + rain
  const patagonia = E.buildLayeringAdvice({
    hero: {
      isToday: true,
      primaryTempC: 8,
      feelsLikeC: 3.5,
      hiTempC: 11,
      loTempC: 4,
      precipProb: 70,
      precipMm: 9.2,
      daySummary: { precipProb: 70, precipMm: 9.2, windMaxKmh: 44, uvIndexMax: 5, weatherCode: 63 },
      airQuality: { uvIndex: 4 },
    },
    consensus: {
      elevationM: 220,
      now: { hourIndex: 0, windKmh: 38, windGustsKmh: 58, weatherCode: 63 },
      hourly: [],
    },
    station: null,
    unit: 'c',
  });
  assert.equal(patagonia.badge, 'Wind & rain shell');
  assert.deepEqual(patagonia.layers.map((l) => l.slot), ['Base', 'Mid', 'Shell']);
  assert.match(patagonia.layers[2].item, /Waterproof hardshell/i);
  assert.ok(patagonia.chips.some((c) => /Beanie/i.test(c.label)));
  assert.ok(patagonia.chips.some((c) => /Waterproof footwear/i.test(c.label)));

  // 2. High-altitude big diurnal swing (Uyuni / Atacama)
  const altiplano = E.buildLayeringAdvice({
    hero: {
      isToday: false,
      date: '2027-01-15',
      primaryTempC: 21,
      hiTempC: 21,
      loTempC: 2,
      precipProb: 10,
      precipMm: 0,
      daySummary: { precipProb: 10, precipMm: 0, windMaxKmh: 18, uvIndexMax: 12, weatherCode: 0 },
      airQuality: { uvIndex: 12 },
    },
    consensus: {
      elevationM: 3656,
      now: { hourIndex: 0 },
      hourly: [
        { date: '2027-01-15', feelsLikeC: 1, windKmh: 10, precipProb: 5, weatherCode: 0 },
        { date: '2027-01-15', feelsLikeC: 20, windKmh: 16, precipProb: 5, weatherCode: 0 },
      ],
    },
    station: null,
    unit: 'c',
  });
  assert.equal(altiplano.badge, 'Peelable layers');
  assert.match(altiplano.layers[0].item, /pack thermal base/i);
  assert.equal(altiplano.layers.length, 2); // No unnecessary rain/wind shell on calm dry day
  assert.ok(altiplano.chips.some((c) => /19°C day-night swing/.test(c.label)));
  assert.ok(altiplano.chips.some((c) => /SPF 50.*UV 12/.test(c.label)));
  assert.ok(altiplano.chips.some((c) => /High altitude \(3656m\)/.test(c.label)));

  // 3. Hot & humid tropical day
  const tropical = E.buildLayeringAdvice({
    hero: {
      isToday: true,
      primaryTempC: 31,
      feelsLikeC: 36,
      hiTempC: 32,
      loTempC: 26,
      precipProb: 15,
      precipMm: 0,
      daySummary: { precipProb: 15, precipMm: 0, windMaxKmh: 12, uvIndexMax: 9, weatherCode: 1 },
      airQuality: { uvIndex: 9 },
    },
    consensus: {
      elevationM: 15,
      now: { hourIndex: 0, windKmh: 10, windGustsKmh: 16, dewPointC: 24, weatherCode: 1 },
      hourly: [],
    },
    station: null,
    unit: 'c',
  });
  assert.equal(tropical.badge, 'Light & breathable');
  assert.deepEqual(tropical.layers.map((l) => l.slot), ['Base']);
  assert.ok(tropical.chips.some((c) => /Humid/i.test(c.label)));
});


test('flattenCurrent reads model-suffixed current fields so dew point, cloud and night show up', () => {
  // Unsuffixed wins, then best_match, then the first other model with a value.
  const flat = E.flattenCurrent({
    time: '2026-12-09T22:15',
    temperature_2m: 12.3,
    temperature_2m_best_match: 99,
    dew_point_2m_best_match: null,
    dew_point_2m_ecmwf_ifs: 4.2,
    dew_point_2m_gfs_seamless: 5.9,
    cloud_cover_best_match: 64,
    cloud_cover_icon_seamless: 10,
    wind_speed_10m_ecmwf_aifs025_single: 30.5,
    is_day_best_match: 0,
  });
  assert.equal(flat.time, '2026-12-09T22:15');
  assert.equal(flat.temperature_2m, 12.3);
  assert.equal(flat.dew_point_2m, 4.2);
  assert.equal(flat.cloud_cover, 64);
  assert.equal(flat.wind_speed_10m, 30.5);
  assert.equal(flat.is_day, 0);
  assert.deepEqual(E.flattenCurrent(null), {});

  // End to end: a suffixed current block feeds the consensus "now" fields.
  const times = makeHourlyTimes('2026-12-09T00', 24);
  const models = ['best_match', 'ecmwf_ifs', 'ecmwf_aifs025_single', 'icon_seamless', 'gfs_seamless'];
  const hourly = { time: times };
  const current = { time: '2026-12-09T22:15' };
  models.forEach((m, i) => {
    hourly[`temperature_2m_${m}`] = times.map(() => 8 + i * 0.3);
    hourly[`is_day_${m}`] = times.map((t) => (Number(t.slice(11, 13)) >= 6 && Number(t.slice(11, 13)) < 20 ? 1 : 0));
    Object.assign(current, {
      [`temperature_2m_${m}`]: 8 + i * 0.3,
      [`dew_point_2m_${m}`]: 3.1,
      [`cloud_cover_${m}`]: 72,
      [`surface_pressure_${m}`]: 1004.4,
      [`wind_gusts_10m_${m}`]: 55.2,
      [`is_day_${m}`]: 0,
    });
  });
  const c = E.computeMultiModelConsensus({ timezone: 'UTC', hourly, current }, Date.parse('2026-12-09T22:15:00Z'));
  assert.equal(c.now.dewPointC, 3.1);
  assert.equal(c.now.cloudCoverPct, 72);
  assert.equal(c.now.pressureHpa, 1004);
  assert.equal(c.now.windGustsKmh, 55.2);
  assert.equal(c.now.isDay, false);
});

test('parseCompareBatchResponse handles single object, multi-city array, and model-suffixed keys', () => {
  const cities = [
    { name: 'New York', lat: 40.713, lon: -73.9934, tz: 'America/New_York' },
    { name: 'Cusco', lat: -13.5319, lon: -71.967, tz: 'America/Lima' },
  ];
  const single = E.parseCompareBatchResponse(
    {
      timezone: 'America/New_York',
      current: { temperature_2m: 4.6, weather_code: 3, is_day: 1 },
      daily: {
        temperature_2m_max: [7.2],
        temperature_2m_min: [1.1],
        precipitation_probability_max: [20],
        weather_code: [3],
      },
    },
    [cities[0]],
    1700000000000
  );
  assert.equal(single.length, 1);
  assert.equal(single[0].tempC, 4.6);
  assert.equal(single[0].hiTempC, 7.2);
  assert.equal(single[0].loTempC, 1.1);
  assert.equal(single[0].precipProb, 20);
  assert.equal(single[0].isDay, true);

  const batch = E.parseCompareBatchResponse(
    [
      {
        timezone: 'America/New_York',
        current: { temperature_2m_best_match: 3.4, weather_code_best_match: 61, is_day_best_match: 0 },
        daily: {
          temperature_2m_max_best_match: [6.8],
          temperature_2m_min_best_match: [0.5],
          precipitation_probability_max_best_match: [75],
          weather_code_best_match: [61],
        },
      },
      {
        timezone: 'America/Lima',
        current: { temperature_2m: 15.2, weather_code: 2, is_day: 1 },
        daily: {
          temperature_2m_max: [18.9],
          temperature_2m_min: [6.4],
          precipitation_probability_max: [40],
          weather_code: [2],
        },
      },
    ],
    cities,
    1700000000000
  );
  assert.equal(batch.length, 2);
  assert.equal(batch[0].tempC, 3.4);
  assert.equal(batch[0].precipProb, 75);
  assert.equal(batch[0].isDay, false);
  assert.equal(batch[1].city.name, 'Cusco');
  assert.equal(batch[1].hiTempC, 18.9);
  assert.deepEqual(E.parseCompareBatchResponse(null, cities), []);
});

test('8-model consensus parses gusts, circular wind direction, cloud layers, UV, freezing level, and trailSlots', () => {
  const times = makeHourlyTimes('2026-12-12T00', 48);
  const days = ['2026-12-12', '2026-12-13'];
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
  const hourly = { time: times };
  const daily = { time: days };
  const current = { time: '2026-12-12T09:00', is_day: 1 };

  models.forEach((m, idx) => {
    hourly[`temperature_2m_${m}`] = times.map(() => 7 + idx * 0.4);
    hourly[`apparent_temperature_${m}`] = times.map(() => 3 + idx * 0.3);
    hourly[`precipitation_probability_${m}`] = times.map(() => 30);
    hourly[`precipitation_${m}`] = times.map((_, i) => (i === 12 ? 0 : 0.6));
    hourly[`weather_code_${m}`] = times.map(() => 2);
    hourly[`wind_speed_10m_${m}`] = times.map(() => 32 + idx * 2);
    // AIFS has no gusts; other 7 models do
    hourly[`wind_gusts_10m_${m}`] = times.map(() => (m === 'ecmwf_aifs025_single' ? null : 55 + idx * 3));
    // Wrap-around near North (355 and 5 should average near 0/360)
    hourly[`wind_direction_10m_${m}`] = times.map(() => (idx % 2 === 0 ? 355 : 5));
    hourly[`cloud_cover_${m}`] = times.map((_, i) => (i === 12 ? 15 : 80));
    hourly[`cloud_cover_low_${m}`] = times.map((_, i) => (i === 12 ? 10 : 75));
    hourly[`cloud_cover_mid_${m}`] = times.map(() => 40);
    hourly[`cloud_cover_high_${m}`] = times.map(() => 30);
    hourly[`is_day_${m}`] = times.map((_, i) => (i % 24 >= 6 && i % 24 <= 21 ? 1 : 0));
    if (m === 'best_match' || m === 'gfs_seamless') {
      hourly[`uv_index_${m}`] = times.map((_, i) => (i % 24 === 12 ? 8.2 : 1.0));
    }
    if (m === 'best_match' || m === 'gfs_seamless' || m === 'icon_seamless') {
      hourly[`freezing_level_height_${m}`] = times.map(() => 1450);
    }

    daily[`temperature_2m_max_${m}`] = days.map(() => 11 + idx * 0.3);
    daily[`temperature_2m_min_${m}`] = days.map(() => 4 + idx * 0.2);
    daily[`precipitation_probability_max_${m}`] = days.map(() => 40);
    daily[`precipitation_sum_${m}`] = days.map(() => 2.5);
    daily[`weather_code_${m}`] = days.map(() => 2);
    daily[`wind_speed_10m_max_${m}`] = days.map(() => 40 + idx);
    daily[`wind_gusts_10m_max_${m}`] = days.map(() => (m === 'ecmwf_aifs025_single' ? null : 64 + idx * 2));
    daily[`wind_direction_10m_dominant_${m}`] = days.map(() => 280);
    daily[`uv_index_max_${m}`] = days.map(() => (m === 'best_match' ? 8.2 : null));
  });

  const c = E.computeMultiModelConsensus(
    { timezone: 'America/Punta_Arenas', elevation: 574, current, hourly, daily },
    Date.parse('2026-12-12T09:00:00-03:00')
  );

  assert.equal(c.now.models.length, 8);
  assert.equal(c.now.windDirectionDeg === 0 || c.now.windDirectionDeg === 360, true);
  assert.equal(E.windCompassLabel(c.now.windDirectionDeg), 'N');
  assert.equal(E.windCompassLabel(285), 'WNW');
  assert.ok(c.now.windGustsKmh >= 60);
  assert.equal(c.now.freezingLevelM, 1450);
  assert.equal(c.daily[0].windDirectionDeg, 280);
  assert.ok(c.daily[0].windGustsMaxKmh >= 68);
  assert.equal(c.daily[0].freezingLevelMinM, 1450);

  // Trail 3-hour slots switch cleanly between consensus, GFS 13km, ECMWF 9km, and ICON
  assert.equal(c.trailSlots.length, 16);
  const consView = E.getTrailViewRows(c, { selectedDate: '2026-12-12', isToday: true, modelId: 'consensus' });
  assert.deepEqual(consView.availableModels, ['consensus', 'gfs_seamless', 'ecmwf_ifs', 'icon_seamless']);
  assert.equal(consView.summary.bestClearSlot.hourLabel, '12:00');
  assert.equal(consView.summary.bestClearSlot.cloudPct, 10);

  const gfsView = E.getTrailViewRows(c, { selectedDate: '2026-12-12', isToday: false, modelId: 'gfs_seamless' });
  assert.equal(gfsView.modelId, 'gfs_seamless');
  assert.equal(gfsView.rows.length, 8);
  assert.equal(gfsView.rows[0].gustKmh, 55 + 4 * 3);
  assert.equal(gfsView.rows[4].uvIndex, 8.2);

  // Backward-compatible fallback on legacy cached entries lacking trailSlots
  const legacyConsensus = { ...c, trailSlots: undefined };
  const legacyView = E.getTrailViewRows(legacyConsensus, { selectedDate: '2026-12-12', isToday: false, modelId: 'gfs_seamless' });
  assert.equal(legacyView.modelId, 'consensus');
  assert.equal(legacyView.rows.length, 8);
});

test('buildLayeringAdvice accounts for future-day gusts and gustSeverityTone classifies Patagonia thresholds', () => {
  assert.equal(E.gustSeverityTone(20), 'calm');
  assert.equal(E.gustSeverityTone(38), 'breezy');
  assert.equal(E.gustSeverityTone(58), 'strong');
  assert.equal(E.gustSeverityTone(78), 'gale');

  const futureGale = E.buildLayeringAdvice({
    hero: {
      isToday: false,
      date: '2026-12-14',
      primaryTempC: 12,
      hiTempC: 12,
      loTempC: 6,
      precipProb: 15,
      precipMm: 0,
      daySummary: { precipProb: 15, precipMm: 0, windMaxKmh: 28, windGustsMaxKmh: 68, uvIndexMax: 5, weatherCode: 2 },
      airQuality: { uvIndex: 5 },
    },
    consensus: {
      elevationM: 574,
      now: { hourIndex: 0 },
      hourly: [{ date: '2026-12-14', feelsLikeC: 4, windKmh: 28, windGustsKmh: 68, precipProb: 10, weatherCode: 2 }],
    },
    station: null,
    unit: 'c',
  });
  assert.match(futureGale.layers.find((l) => l.slot === 'Shell')?.item || '', /Windproof shell/i);
  assert.ok(futureGale.chips.some((c) => /Gusts 68 km\/h/.test(c.label)));
});

test('Windy, Meteoblue, and Windguru embed URL builders validate inputs and map Patagonia spots', () => {
  // Windy embed
  const windyUrl = E.buildWindyEmbedUrl({
    lat: -51.0389,
    lon: -73.1244,
    overlay: 'gust',
    product: 'ecmwf',
    unit: 'c',
  });
  assert.ok(windyUrl.startsWith('https://embed.windy.com/embed.html?'));
  assert.ok(windyUrl.includes('overlay=gust'));
  assert.ok(windyUrl.includes('product=ecmwf'));
  assert.ok(windyUrl.includes('lat=-51.039'));
  assert.ok(windyUrl.includes('detail=true'));
  // Invalid overlay/product fall back to safe defaults; bad coords return empty
  const windySanitized = E.buildWindyEmbedUrl({ lat: 40.71, lon: -74.0, overlay: 'bad<script>', product: 'evil', unit: 'f' });
  assert.ok(windySanitized.includes('overlay=gust'));
  assert.ok(windySanitized.includes('product=ecmwf'));
  assert.ok(windySanitized.includes('metricWind=mph'));
  assert.equal(E.buildWindyEmbedUrl({ lat: 99, lon: 0, overlay: 'wind', product: 'gfs', unit: 'c' }), '');

  // Meteoblue uses signed N/E slug (-51.039N-73.124E), never S/W
  assert.equal(E.buildMeteoblueCoordSlug(-51.0389, -73.1244), '-51.039N-73.124E');
  const mbThree = E.buildMeteoblueEmbedUrl({ lat: -51.0389, lon: -73.1244, view: 'three', unit: 'c' });
  assert.ok(mbThree.startsWith('https://www.meteoblue.com/en/weather/widget/three/-51.039N-73.124E?'));
  assert.ok(mbThree.includes('layout=dark'));
  assert.ok(mbThree.includes('tempunit=CELSIUS'));
  const mbDailyF = E.buildMeteoblueEmbedUrl({ lat: 40.713, lon: -73.9934, view: 'daily', unit: 'f' });
  assert.ok(mbDailyF.startsWith('https://www.meteoblue.com/en/weather/widget/daily/40.713N-73.993E?'));
  assert.ok(mbDailyF.includes('tempunit=FAHRENHEIT'));
  assert.ok(mbDailyF.includes('windunit=MILE_PER_HOUR'));

  // Windguru spot matching: Torres del Paine returns all 5 W Trek spots; El Chaltén returns 2; remote ocean returns []
  const tdpSpots = E.findWindguruSpotsForCity({ name: 'Torres del Paine', lat: -51.0389, lon: -73.1244 });
  assert.equal(tdpSpots.length, 5);
  assert.equal(tdpSpots[0].id, 542246);
  assert.ok(tdpSpots.some((s) => s.id === 616450 && /Base Torres/.test(s.shortName)));

  const chaltenSpots = E.findWindguruSpotsForCity({ name: 'El Chaltén', lat: -49.3299, lon: -72.886 });
  assert.equal(chaltenSpots.length, 2);
  assert.equal(chaltenSpots[0].id, 67276);
  assert.equal(chaltenSpots[1].id, 301750);

  assert.deepEqual(E.findWindguruSpotsForCity({ name: 'Mid-Pacific', lat: 0, lon: -140 }), []);

  // Windguru embed URL strict validation
  const wgUrl = E.buildWindguruEmbedUrl({ spotId: 542246, modelId: 100, unit: 'c' });
  assert.ok(wgUrl.startsWith('https://www.windguru.cz/widget-fcst-iframe.php?'));
  assert.ok(wgUrl.includes('s=542246'));
  assert.ok(wgUrl.includes('m=100'));
  assert.ok(wgUrl.includes('wj=kmh'));
  assert.equal(E.buildWindguruEmbedUrl({ spotId: 'bad', modelId: 3, unit: 'c' }), '');
  const wgBadModel = E.buildWindguruEmbedUrl({ spotId: 542246, modelId: 999, unit: 'f' });
  assert.ok(wgBadModel.includes('m=3'));
  assert.ok(wgBadModel.includes('wj=mph'));

  // Deep links
  const links = E.buildProviderDeepLinks({ lat: -51.0389, lon: -73.1244, spotId: 542246 });
  assert.equal(links.windguru, 'https://www.windguru.cz/542246');
  assert.ok(links.meteoblue.endsWith('/-51.039N-73.124E'));
  assert.ok(links.windy.startsWith('https://www.windy.com/-51.039/-73.124'));
  const unmappedLinks = E.buildProviderDeepLinks({ lat: 0, lon: -140, spotId: null });
  assert.ok(unmappedLinks.windguru.startsWith('https://www.windguru.cz/map/?lat=0.000&lon=-140.000'));
});

test('buildDayBriefing generates natural-language temperature, rain, wind, and layering guidance', () => {
  // 1. Patagonia gale + afternoon rain + wide gust spread
  const gale = E.buildDayBriefing({
    hero: {
      isToday: true,
      date: '2026-12-12',
      primaryTempC: 7,
      feelsLikeC: 2,
      hiTempC: 10,
      loTempC: 4,
      precipProb: 75,
      precipMm: 8.4,
      confidence: 'moderate',
      daySummary: {
        precipProb: 75,
        precipMm: 8.4,
        windMaxKmh: 46,
        windGustsMaxKmh: 74,
        windGustsMinModelKmh: 50,
        windGustsPeakModelKmh: 82,
        windDirectionDeg: 285,
        uvIndexMax: 5,
        freezingLevelMinM: 1200,
        weatherCode: 63,
      },
      airQuality: { uvIndex: 4 },
    },
    consensus: {
      elevationM: 574,
      now: { time: '2026-12-12T08:00', hourIndex: 0, windKmh: 38, windGustsKmh: 62, windDirectionDeg: 285, weatherCode: 63 },
      hourly: [
        { time: '2026-12-12T12:00', date: '2026-12-12', hourLabel: '12:00', feelsLikeC: 1, windKmh: 42, windGustsKmh: 68, precipProb: 60, precipMm: 1.5, weatherCode: 63 },
        { time: '2026-12-12T15:00', date: '2026-12-12', hourLabel: '15:00', feelsLikeC: 0, windKmh: 46, windGustsKmh: 74, precipProb: 75, precipMm: 2.2, weatherCode: 63 },
      ],
      trailSlots: [],
    },
    station: null,
    minutely15: [],
    unit: 'c',
    todayDate: '2026-12-12',
  });
  assert.equal(gale.tone, 'gale');
  assert.match(gale.headline, /Cold.*steady rain.*gale gusts/i);
  assert.match(gale.expectText, /4° to 10°/);
  assert.match(gale.expectText, /74 km\/h from the WNW, strongest around 15:00/);
  assert.match(gale.expectText, /0°C level dropping near 1200m/);
  assert.match(gale.expectText, /Models disagree on peak wind strength/);
  assert.match(gale.prepareText, /waterproof hardshell/i);
  assert.match(gale.prepareText, /waterproof footwear/i);
  assert.equal(gale.expectText.includes('\u2014'), false);
  assert.equal(gale.prepareText.includes('+'), false);

  // 2. High-altitude big swing future day (Atacama / Uyuni) in Fahrenheit
  const swing = E.buildDayBriefing({
    hero: {
      isToday: false,
      date: '2027-01-15',
      primaryTempC: 21,
      hiTempC: 21,
      loTempC: 2,
      precipProb: 10,
      precipMm: 0,
      confidence: 'high',
      daySummary: { precipProb: 10, precipMm: 0, windMaxKmh: 16, windGustsMaxKmh: 22, uvIndexMax: 12, weatherCode: 0 },
      airQuality: { uvIndex: 12 },
    },
    consensus: {
      elevationM: 3656,
      now: { hourIndex: 0 },
      hourly: [
        { time: '2027-01-15T06:00', date: '2027-01-15', hourLabel: '06:00', feelsLikeC: 1, windKmh: 10, windGustsKmh: 14, precipProb: 5, precipMm: 0, weatherCode: 0 },
        { time: '2027-01-15T15:00', date: '2027-01-15', hourLabel: '15:00', feelsLikeC: 20, windKmh: 16, windGustsKmh: 22, precipProb: 5, precipMm: 0, weatherCode: 0 },
      ],
      trailSlots: [],
    },
    station: null,
    minutely15: [],
    unit: 'f',
    todayDate: '2027-01-10',
  });
  assert.equal(swing.tone, 'calm');
  assert.equal(swing.dayLabel, 'Fri, 15 Jan');
  assert.match(swing.headline, /Cold morning, mild afternoon, mostly dry with light winds/i);
  assert.match(swing.expectText, /34°F temperature swing from 36° early to 70° by afternoon/);
  assert.match(swing.prepareText, /pack a thermal base/i);
  assert.match(swing.prepareText, /SPF 50 with sunglasses \(UV 12\)/);
  assert.match(swing.prepareText, /3656m altitude/);
  assert.equal(swing.prepareText.includes('+'), false);
  assert.equal(swing.prepareText.includes('&'), false);

  // 3. Hot humid tropical day
  const tropical = E.buildDayBriefing({
    hero: {
      isToday: true,
      date: '2026-12-10',
      primaryTempC: 31,
      feelsLikeC: 36,
      hiTempC: 32,
      loTempC: 26,
      precipProb: 10,
      precipMm: 0,
      confidence: 'high',
      daySummary: { precipProb: 10, precipMm: 0, windMaxKmh: 12, windGustsMaxKmh: 18, uvIndexMax: 9, weatherCode: 1 },
      airQuality: { uvIndex: 9 },
    },
    consensus: {
      elevationM: 15,
      now: { time: '2026-12-10T12:00', hourIndex: 0, windKmh: 10, windGustsKmh: 18, dewPointC: 24, weatherCode: 1 },
      hourly: [],
      trailSlots: [],
    },
    station: null,
    minutely15: [],
    unit: 'c',
    todayDate: '2026-12-10',
  });
  assert.match(tropical.headline, /Hot and humid, mostly dry with light winds/i);
  assert.match(tropical.expectText, /feeling closer to 36° in the humidity/);
  assert.match(tropical.prepareText, /quick-dry fabrics/i);
  assert.equal(E.buildDayBriefing({ hero: null, consensus: null }), null);
});



