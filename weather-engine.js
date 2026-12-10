(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.WeatherEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MODEL_DEFS = [
    {
      id: 'best_match',
      label: 'Regional High-Res',
      shortLabel: 'Regional',
      providerTag: 'Local high-res blend',
      weight: 0.30,
      role: 'Highest-resolution local/regional blend',
    },
    {
      id: 'ecmwf_aifs025_single',
      label: 'ECMWF AIFS AI',
      shortLabel: 'AIFS AI',
      providerTag: 'ECMWF neural',
      weight: 0.28,
      role: 'ECMWF neural forecast model (0.25°)',
    },
    {
      id: 'ecmwf_ifs',
      label: 'ECMWF IFS 9km',
      shortLabel: 'ECMWF IFS',
      providerTag: 'Windy flagship',
      weight: 0.22,
      role: 'European physics flagship (9km)',
    },
    {
      id: 'icon_seamless',
      label: 'DWD ICON',
      shortLabel: 'ICON',
      providerTag: 'Windy · Meteoblue',
      weight: 0.12,
      role: 'German national weather model',
    },
    {
      id: 'gfs_seamless',
      label: 'NOAA GFS 13km',
      shortLabel: 'GFS 13km',
      providerTag: 'Windguru flagship',
      weight: 0.08,
      role: 'US global numerical model (13km)',
    },
    {
      id: 'ukmo_global_deterministic_10km',
      label: 'UK Met Office 10km',
      shortLabel: 'UKMO 10km',
      providerTag: 'Meteoblue MultiModel',
      weight: 0.07,
      role: 'UK Met Office global model (10km)',
    },
    {
      id: 'gem_global',
      label: 'Canadian GEM 15km',
      shortLabel: 'GEM 15km',
      providerTag: 'Windguru GDPS · Meteoblue',
      weight: 0.06,
      role: 'Environment Canada global model (15km)',
    },
    {
      id: 'meteofrance_arpege_world',
      label: 'Météo-France ARPEGE',
      shortLabel: 'ARPEGE',
      providerTag: 'Meteoblue MultiModel',
      weight: 0.05,
      role: 'French global numerical model',
    },
  ];

  const CORE_MODEL_IDS = new Set([
    'best_match',
    'ecmwf_aifs025_single',
    'ecmwf_ifs',
    'icon_seamless',
    'gfs_seamless',
  ]);

  const TRAIL_MODEL_IDS = ['gfs_seamless', 'ecmwf_ifs', 'icon_seamless'];

  const ALIAS_LABELS = {
    ecmwf_ifs: 'ECMWF IFS (Best Match)',
    gfs_seamless: 'NOAA GFS/HRRR (Best Match)',
    icon_seamless: 'DWD ICON (Best Match)',
    ecmwf_aifs025_single: 'ECMWF AIFS (Best Match)',
    ukmo_global_deterministic_10km: 'UK Met Office (Best Match)',
    gem_global: 'Canadian GEM (Best Match)',
    meteofrance_arpege_world: 'Météo-France ARPEGE (Best Match)',
  };

  const WMO_MAP = {
    0: { label: 'Clear Sky', shortLabel: 'Clear', rain: false, snow: false, storm: false, fog: false, cloud: false },
    1: { label: 'Mainly Clear', shortLabel: 'Mostly Clear', rain: false, snow: false, storm: false, fog: false, cloud: false },
    2: { label: 'Partly Cloudy', shortLabel: 'Partly Cloudy', rain: false, snow: false, storm: false, fog: false, cloud: true },
    3: { label: 'Overcast', shortLabel: 'Overcast', rain: false, snow: false, storm: false, fog: false, cloud: true },
    45: { label: 'Fog', shortLabel: 'Fog', rain: false, snow: false, storm: false, fog: true, cloud: true },
    48: { label: 'Depositing Rime Fog', shortLabel: 'Rime Fog', rain: false, snow: false, storm: false, fog: true, cloud: true },
    51: { label: 'Light Drizzle', shortLabel: 'Drizzle', rain: true, snow: false, storm: false, fog: false, cloud: true },
    53: { label: 'Moderate Drizzle', shortLabel: 'Drizzle', rain: true, snow: false, storm: false, fog: false, cloud: true },
    55: { label: 'Dense Drizzle', shortLabel: 'Heavy Drizzle', rain: true, snow: false, storm: false, fog: false, cloud: true },
    56: { label: 'Freezing Drizzle', shortLabel: 'Freezing Drizzle', rain: true, snow: true, storm: false, fog: false, cloud: true },
    57: { label: 'Dense Freezing Drizzle', shortLabel: 'Freezing Drizzle', rain: true, snow: true, storm: false, fog: false, cloud: true },
    61: { label: 'Light Rain', shortLabel: 'Light Rain', rain: true, snow: false, storm: false, fog: false, cloud: true },
    63: { label: 'Moderate Rain', shortLabel: 'Rain', rain: true, snow: false, storm: false, fog: false, cloud: true },
    65: { label: 'Heavy Rain', shortLabel: 'Heavy Rain', rain: true, snow: false, storm: false, fog: false, cloud: true },
    66: { label: 'Light Freezing Rain', shortLabel: 'Freezing Rain', rain: true, snow: true, storm: false, fog: false, cloud: true },
    67: { label: 'Heavy Freezing Rain', shortLabel: 'Freezing Rain', rain: true, snow: true, storm: false, fog: false, cloud: true },
    71: { label: 'Light Snow', shortLabel: 'Light Snow', rain: false, snow: true, storm: false, fog: false, cloud: true },
    73: { label: 'Moderate Snow', shortLabel: 'Snow', rain: false, snow: true, storm: false, fog: false, cloud: true },
    75: { label: 'Heavy Snow', shortLabel: 'Heavy Snow', rain: false, snow: true, storm: false, fog: false, cloud: true },
    77: { label: 'Snow Grains', shortLabel: 'Snow Grains', rain: false, snow: true, storm: false, fog: false, cloud: true },
    80: { label: 'Light Rain Showers', shortLabel: 'Showers', rain: true, snow: false, storm: false, fog: false, cloud: true },
    81: { label: 'Moderate Rain Showers', shortLabel: 'Showers', rain: true, snow: false, storm: false, fog: false, cloud: true },
    82: { label: 'Violent Rain Showers', shortLabel: 'Heavy Showers', rain: true, snow: false, storm: false, fog: false, cloud: true },
    85: { label: 'Light Snow Showers', shortLabel: 'Snow Showers', rain: false, snow: true, storm: false, fog: false, cloud: true },
    86: { label: 'Heavy Snow Showers', shortLabel: 'Snow Showers', rain: false, snow: true, storm: false, fog: false, cloud: true },
    95: { label: 'Thunderstorm', shortLabel: 'Thunderstorm', rain: true, snow: false, storm: true, fog: false, cloud: true },
    96: { label: 'Thunderstorm & Hail', shortLabel: 'T-Storm + Hail', rain: true, snow: false, storm: true, fog: false, cloud: true },
    99: { label: 'Severe Thunderstorm & Hail', shortLabel: 'Severe Storm', rain: true, snow: false, storm: true, fog: false, cloud: true },
  };

  function isNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function round1(v) {
    return isNum(v) ? Math.round(v * 10) / 10 : null;
  }

  function round2(v) {
    return isNum(v) ? Math.round(v * 100) / 100 : null;
  }

  function median(nums) {
    const clean = nums.filter(isNum).slice().sort((a, b) => a - b);
    if (!clean.length) return null;
    const mid = Math.floor(clean.length / 2);
    return clean.length % 2 === 1 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
  }

  function describeWmoCode(code, isDay) {
    const day = isDay === undefined || isDay === null ? true : Boolean(isDay);
    const num = isNum(Number(code)) ? Number(code) : 0;
    const entry = WMO_MAP[num] || {
      label: 'Variable Conditions',
      shortLabel: 'Variable',
      rain: false,
      snow: false,
      storm: false,
      fog: false,
      cloud: true,
    };

    let iconKey = 'partly-cloudy-day';
    let theme = day ? 'cloudy-day' : 'cloudy-night';

    if (entry.storm) {
      iconKey = 'thunder';
      theme = 'storm';
    } else if (entry.snow) {
      iconKey = 'snow';
      theme = 'snow';
    } else if (entry.rain) {
      iconKey = num === 65 || num === 82 || num === 55 ? 'heavy-rain' : num >= 51 && num <= 55 ? 'drizzle' : 'rain';
      theme = 'rain';
    } else if (entry.fog) {
      iconKey = 'fog';
      theme = 'fog';
    } else if (num === 0 || num === 1) {
      iconKey = day ? 'sun' : 'moon';
      theme = day ? 'clear-day' : 'clear-night';
    } else if (num === 2) {
      iconKey = day ? 'partly-cloudy-day' : 'partly-cloudy-night';
      theme = day ? 'cloudy-day' : 'cloudy-night';
    } else {
      iconKey = 'cloud';
      theme = day ? 'cloudy-day' : 'cloudy-night';
    }

    return {
      code: num,
      label: entry.label,
      shortLabel: entry.shortLabel,
      iconKey,
      theme,
    };
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    if (![lat1, lon1, lat2, lon2].every(isNum)) return Infinity;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function isInSingaporeBox(lat, lon) {
    return isNum(lat) && isNum(lon) && lat >= 1.13 && lat <= 1.49 && lon >= 103.55 && lon <= 104.12;
  }

  function isInUsRoughBox(lat, lon) {
    return isNum(lat) && isNum(lon) && lat >= 17.5 && lat <= 72.0 && lon >= -180.0 && lon <= -64.0;
  }

  function computeApparentTempC(tempC, rhPct, windKmh) {
    if (!isNum(tempC) || !isNum(rhPct)) return null;
    const windMs = isNum(windKmh) ? Math.max(0, windKmh) / 3.6 : 1.0;
    const e = (Math.max(0, Math.min(100, rhPct)) / 100) * 6.105 * Math.exp((17.27 * tempC) / (237.7 + tempC));
    return round1(tempC + 0.33 * e - 0.70 * windMs - 4.0);
  }

  function getLocalParts(timeZone, nowMs) {
    const dt = new Date(isNum(nowMs) ? nowMs : Date.now());
    const tz = timeZone || 'UTC';
    try {
      const fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      });
      const parts = Object.fromEntries(fmt.formatToParts(dt).map((p) => [p.type, p.value]));
      const h = parts.hour === '24' ? '00' : parts.hour;
      return {
        date: `${parts.year}-${parts.month}-${parts.day}`,
        hour: Number(h),
        minute: Number(parts.minute),
        hourIso: `${parts.year}-${parts.month}-${parts.day}T${h}:00`,
      };
    } catch (_err) {
      const iso = dt.toISOString();
      return {
        date: iso.slice(0, 10),
        hour: dt.getUTCHours(),
        minute: dt.getUTCMinutes(),
        hourIso: iso.slice(0, 13) + ':00',
      };
    }
  }

  function getLocalDateIso(timeZone, nowMs) {
    return getLocalParts(timeZone, nowMs).date;
  }

  function formatLocalClock(timeZone, nowMs) {
    const dt = new Date(isNum(nowMs) ? nowMs : Date.now());
    try {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: timeZone || 'UTC',
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZoneName: 'short',
      }).format(dt);
    } catch (_err) {
      return dt.toUTCString();
    }
  }

  function formatLocalTimeOnly(timeZone, nowMs) {
    const dt = new Date(isNum(nowMs) ? nowMs : Date.now());
    try {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: timeZone || 'UTC',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(dt);
    } catch (_err) {
      return dt.toISOString().slice(11, 16);
    }
  }

  function formatDatePillLabel(dateIso, todayIso) {
    if (!dateIso) return '';
    if (dateIso === todayIso) return 'Today';
    const [y, m, d] = dateIso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const wd = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(dt);
    const mo = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(dt);
    if (todayIso) {
      const [ty, tm, td] = todayIso.split('-').map(Number);
      const tMs = Date.UTC(ty, tm - 1, td, 12, 0, 0);
      if (Math.round((dt.getTime() - tMs) / 86400000) === 1) {
        return 'Tomorrow';
      }
    }
    return `${wd}, ${d} ${mo}`;
  }

  function cToF(c) {
    return isNum(c) ? (c * 9) / 5 + 32 : null;
  }

  function convertTemp(c, unit) {
    if (!isNum(c)) return null;
    return unit === 'f' ? cToF(c) : c;
  }

  function formatTemp(c, unit, decimals) {
    const val = convertTemp(c, unit);
    if (!isNum(val)) return '--';
    const d = isNum(decimals) ? decimals : 0;
    const txt = val.toFixed(d);
    // Avoid "-0°" / "-0.0°" when a small negative value rounds to zero
    return `${/^-0(\.0+)?$/.test(txt) ? txt.slice(1) : txt}°`;
  }

  function formatWind(kmh, unit) {
    if (!isNum(kmh)) return '--';
    if (unit === 'f') {
      return `${Math.round(kmh * 0.621371)} mph`;
    }
    return `${Math.round(kmh)} km/h`;
  }

  function formatWindSpeedNum(kmh, unit) {
    if (!isNum(kmh)) return '--';
    return unit === 'f' ? String(Math.round(kmh * 0.621371)) : String(Math.round(kmh));
  }

  const COMPASS_16 = [
    'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
    'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
  ];

  function windCompassLabel(deg) {
    if (!isNum(deg)) return '';
    const norm = ((deg % 360) + 360) % 360;
    return COMPASS_16[Math.round(norm / 22.5) % 16];
  }

  function circularMeanDeg(degs) {
    const valid = degs.filter(isNum);
    if (!valid.length) return null;
    let sinSum = 0;
    let cosSum = 0;
    for (const d of valid) {
      const rad = (d * Math.PI) / 180;
      sinSum += Math.sin(rad);
      cosSum += Math.cos(rad);
    }
    if (Math.hypot(sinSum, cosSum) < 1e-6) {
      return Math.round(((valid[0] % 360) + 360) % 360);
    }
    const angle = (Math.atan2(sinSum, cosSum) * 180) / Math.PI;
    return Math.round(((angle % 360) + 360) % 360);
  }

  function gustSeverityTone(gustKmh) {
    if (!isNum(gustKmh)) return 'calm';
    if (gustKmh >= 70) return 'gale';
    if (gustKmh >= 50) return 'strong';
    if (gustKmh >= 30) return 'breezy';
    return 'calm';
  }

  function formatRelativeAge(isoOrMs, nowMs) {
    const now = isNum(nowMs) ? nowMs : Date.now();
    const ts = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
    if (!isNum(ts)) return 'unknown';
    const diffMin = Math.max(0, Math.round((now - ts) / 60000));
    if (diffMin < 1) return 'just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const hrs = Math.floor(diffMin / 60);
    return hrs < 24 ? `${hrs}h ago` : `${Math.floor(hrs / 24)}d ago`;
  }

  function dewPointComfort(dewC) {
    if (!isNum(dewC)) return 'Normal';
    if (dewC < 10) return 'Crisp / Dry';
    if (dewC < 16) return 'Comfortable';
    if (dewC < 20) return 'Slightly Muggy';
    if (dewC < 24) return 'Humid / Sticky';
    return 'Oppressive Humidity';
  }

  function uvCategory(uv) {
    if (!isNum(uv)) return 'Unknown';
    if (uv < 3) return 'Low';
    if (uv < 6) return 'Moderate';
    if (uv < 8) return 'High';
    if (uv < 11) return 'Very High';
    return 'Extreme';
  }

  function aqiCategory(usAqi) {
    if (!isNum(usAqi)) return 'Unknown';
    if (usAqi <= 50) return 'Good';
    if (usAqi <= 100) return 'Moderate';
    if (usAqi <= 150) return 'Sensitive';
    if (usAqi <= 200) return 'Unhealthy';
    return 'Very Unhealthy';
  }

  function spreadConfidence(spreadC) {
    if (!isNum(spreadC)) return 'moderate';
    if (spreadC <= 0.8) return 'high';
    if (spreadC <= 1.8) return 'moderate';
    return 'low';
  }

  function pickSeries(section, varName, modelId) {
    if (!section) return null;
    const suffixed = `${varName}_${modelId}`;
    if (Array.isArray(section[suffixed])) return section[suffixed];
    if (modelId === 'best_match' && Array.isArray(section[varName])) return section[varName];
    return null;
  }

  // With several models, Open-Meteo can suffix every `current` field with the
  // model id (temperature_2m_best_match). Return plain names, keeping any
  // unsuffixed value, then best_match, then the first other model with a value.
  function flattenCurrent(current) {
    if (!current || typeof current !== 'object') return {};
    const out = { ...current };
    for (const { id } of MODEL_DEFS) {
      const suffix = `_${id}`;
      for (const [key, value] of Object.entries(current)) {
        if (!key.endsWith(suffix) || value === null || value === undefined) continue;
        const base = key.slice(0, -suffix.length);
        if (out[base] === null || out[base] === undefined) out[base] = value;
      }
    }
    return out;
  }

  function detectBestMatchAlias(hourly) {
    const bm = pickSeries(hourly, 'temperature_2m', 'best_match');
    if (!bm || !bm.length) return { aliasedTo: null, label: MODEL_DEFS[0].label };
    const limit = Math.min(24, bm.length);
    const candidates = [
      'ecmwf_ifs',
      'gfs_seamless',
      'icon_seamless',
      'ecmwf_aifs025_single',
      'ukmo_global_deterministic_10km',
      'gem_global',
      'meteofrance_arpege_world',
    ];
    for (const cid of candidates) {
      const other = pickSeries(hourly, 'temperature_2m', cid);
      if (!other || !other.length) continue;
      let count = 0;
      let maxDiff = 0;
      for (let i = 0; i < limit; i++) {
        if (isNum(bm[i]) && isNum(other[i])) {
          count++;
          maxDiff = Math.max(maxDiff, Math.abs(bm[i] - other[i]));
        }
      }
      if (count >= 6 && maxDiff < 0.05) {
        return {
          aliasedTo: cid,
          label: ALIAS_LABELS[cid] || `Mirrors ${cid}`,
        };
      }
    }
    return { aliasedTo: null, label: MODEL_DEFS[0].label };
  }

  function interpValue(arr, idx, frac) {
    if (!arr || idx < 0 || idx >= arr.length) return null;
    const v0 = arr[idx];
    if (!isNum(v0)) return null;
    const v1 = idx + 1 < arr.length ? arr[idx + 1] : null;
    if (isNum(v1) && frac > 0) {
      return v0 + (v1 - v0) * frac;
    }
    return v0;
  }

  function weightedConsensus(items) {
    const valid = items.filter((item) => isNum(item.value) && isNum(item.weight) && item.weight > 0);
    if (!valid.length) return null;
    let wSum = 0;
    let vSum = 0;
    for (const item of valid) {
      wSum += item.weight;
      vSum += item.value * item.weight;
    }
    return wSum > 0 ? vSum / wSum : null;
  }

  function majorityCode(codes, fallbackCode) {
    const counts = new Map();
    let best = isNum(fallbackCode) ? fallbackCode : 0;
    let bestCount = -1;
    for (const c of codes) {
      if (!isNum(c)) continue;
      const n = (counts.get(c) || 0) + 1;
      counts.set(c, n);
      if (n > bestCount) {
        bestCount = n;
        best = c;
      }
    }
    return best;
  }

  function computeMultiModelConsensus(openMeteoJson, nowMs) {
    if (!openMeteoJson || !openMeteoJson.hourly || !Array.isArray(openMeteoJson.hourly.time)) {
      throw new Error('Invalid Open-Meteo response: missing hourly.time');
    }

    const hourly = openMeteoJson.hourly;
    const dailyRaw = openMeteoJson.daily || {};
    const rawCurrentObj = openMeteoJson.current || {};
    const currentRaw = flattenCurrent(rawCurrentObj);
    const tz = openMeteoJson.timezone || 'UTC';
    const times = hourly.time;

    const presentModelDefs = MODEL_DEFS.filter(
      (m) =>
        CORE_MODEL_IDS.has(m.id) ||
        Boolean(pickSeries(hourly, 'temperature_2m', m.id)) ||
        Boolean(pickSeries(dailyRaw, 'temperature_2m_max', m.id))
    );

    const aliasInfo = detectBestMatchAlias(hourly);
    const activeModelDefs = presentModelDefs.map((m) =>
      m.id === 'best_match'
        ? {
            ...m,
            label: aliasInfo.label,
            isAlias: Boolean(aliasInfo.aliasedTo),
            aliasedTo: aliasInfo.aliasedTo,
          }
        : { ...m, isAlias: false, aliasedTo: null }
    );
    const distinctModels = activeModelDefs.filter((m) => !m.isAlias);

    // Locate current local hour + fractional minutes
    let currentTimeStr = typeof currentRaw.time === 'string' ? currentRaw.time : '';
    let hourIso = currentTimeStr ? currentTimeStr.slice(0, 13) + ':00' : getLocalParts(tz, nowMs).hourIso;
    let minutes = currentTimeStr ? Number(currentTimeStr.slice(14, 16)) : getLocalParts(tz, nowMs).minute;
    if (!isNum(minutes)) minutes = 0;
    let curIdx = times.indexOf(hourIso);
    if (curIdx < 0) {
      curIdx = times.findIndex((t) => t >= hourIso);
      if (curIdx < 0) curIdx = 0;
      minutes = 0;
    }
    const frac = Math.max(0, Math.min(1, minutes / 60));

    // Build current per-model readings
    const nowModels = activeModelDefs.map((m) => {
      const tArr = pickSeries(hourly, 'temperature_2m', m.id);
      const flArr = pickSeries(hourly, 'apparent_temperature', m.id);
      const ppArr = pickSeries(hourly, 'precipitation_probability', m.id);
      const prArr = pickSeries(hourly, 'precipitation', m.id);
      const wcArr = pickSeries(hourly, 'weather_code', m.id);
      const wsArr = pickSeries(hourly, 'wind_speed_10m', m.id);
      const wgArr = pickSeries(hourly, 'wind_gusts_10m', m.id);
      const wdArr = pickSeries(hourly, 'wind_direction_10m', m.id);
      const rhArr = pickSeries(hourly, 'relative_humidity_2m', m.id);
      const ccArr = pickSeries(hourly, 'cloud_cover', m.id);

      const tempC = round1(interpValue(tArr, curIdx, frac));
      const feelsLikeC = round1(interpValue(flArr, curIdx, frac));
      const precipProb = ppArr && isNum(ppArr[curIdx]) ? Math.round(ppArr[curIdx]) : null;
      const precipMm = prArr && isNum(prArr[curIdx]) ? round2(prArr[curIdx]) : null;
      const weatherCode = wcArr && isNum(wcArr[curIdx]) ? wcArr[curIdx] : null;
      const windKmh = round1(interpValue(wsArr, curIdx, frac));
      const curModelGust = rawCurrentObj[`wind_gusts_10m_${m.id}`];
      const windGustsKmh = round1(
        interpValue(wgArr, curIdx, frac) ?? (isNum(curModelGust) ? curModelGust : null)
      );
      const windDirectionDeg = wdArr && isNum(wdArr[curIdx]) ? Math.round(wdArr[curIdx]) : null;
      const humidity = rhArr && isNum(rhArr[curIdx]) ? Math.round(interpValue(rhArr, curIdx, frac)) : null;
      const cloudCoverPct = ccArr && isNum(ccArr[curIdx]) ? Math.round(ccArr[curIdx]) : null;

      return {
        id: m.id,
        label: m.label,
        shortLabel: m.shortLabel,
        providerTag: m.providerTag || '',
        weight: m.weight,
        isAlias: m.isAlias,
        aliasedTo: m.aliasedTo,
        tempC,
        feelsLikeC,
        precipProb,
        precipMm,
        weatherCode,
        windKmh,
        windGustsKmh,
        windDirectionDeg,
        humidity,
        cloudCoverPct,
      };
    });

    const distinctNow = nowModels.filter((m) => !m.isAlias && isNum(m.tempC));
    const consensusTempC = round1(
      weightedConsensus(distinctNow.map((m) => ({ value: m.tempC, weight: m.weight }))) ??
        (isNum(currentRaw.temperature_2m) ? currentRaw.temperature_2m : null)
    );
    const consensusFeelsC = round1(
      weightedConsensus(distinctNow.map((m) => ({ value: m.feelsLikeC, weight: m.weight }))) ??
        (isNum(currentRaw.apparent_temperature) ? currentRaw.apparent_temperature : null)
    );

    const temps = distinctNow.map((m) => m.tempC);
    const minTempC = temps.length ? Math.min(...temps) : consensusTempC;
    const maxTempC = temps.length ? Math.max(...temps) : consensusTempC;
    const spreadC = isNum(minTempC) && isNum(maxTempC) ? round1((maxTempC - minTempC) / 2) : 0;
    const confidence = spreadConfidence(spreadC);

    const distinctProbs = nowModels.filter((m) => !m.isAlias && isNum(m.precipProb)).map((m) => m.precipProb);
    const precipProb = distinctProbs.length ? Math.round(median(distinctProbs)) : 0;
    const precipChecked = nowModels.filter((m) => !m.isAlias && (isNum(m.precipProb) || isNum(m.precipMm)));
    const modelsWithRain = precipChecked.filter(
      (m) => (isNum(m.precipMm) && m.precipMm >= 0.1) || (isNum(m.precipProb) && m.precipProb >= 40)
    ).length;

    const distinctGusts = nowModels.filter((m) => !m.isAlias && isNum(m.windGustsKmh)).map((m) => m.windGustsKmh);
    const minGustKmh = distinctGusts.length ? round1(Math.min(...distinctGusts)) : null;
    const maxGustKmh = distinctGusts.length ? round1(Math.max(...distinctGusts)) : null;
    const consensusGustKmh = distinctGusts.length ? round1(median(distinctGusts)) : null;
    const distinctWindDirs = nowModels
      .filter((m) => !m.isAlias && isNum(m.windDirectionDeg))
      .map((m) => m.windDirectionDeg);

    const bmNow = nowModels[0];
    const nowWmoCode = isNum(currentRaw.weather_code)
      ? currentRaw.weather_code
      : isNum(bmNow?.weatherCode)
        ? bmNow.weatherCode
        : majorityCode(distinctNow.map((m) => m.weatherCode), 0);
    const nowIsDay = currentRaw.is_day !== undefined ? Boolean(currentRaw.is_day) : true;

    // Build hourly consensus series + compact 3-hour per-model trailSlots
    const trailSlots = [];
    const hourlySeries = times.map((t, i) => {
      const mTemps = [];
      const mFeels = [];
      const mProbs = [];
      const mPrecip = [];
      const mWinds = [];
      const mGusts = [];
      const mWindDirs = [];
      const mHum = [];
      const mClouds = [];
      const mCloudLow = [];
      const mCloudMid = [];
      const mCloudHigh = [];
      const mUv = [];
      const mFreeze = [];
      const mCodes = [];

      for (const m of distinctModels) {
        const tv = pickSeries(hourly, 'temperature_2m', m.id)?.[i];
        const fv = pickSeries(hourly, 'apparent_temperature', m.id)?.[i];
        const pv = pickSeries(hourly, 'precipitation_probability', m.id)?.[i];
        const rv = pickSeries(hourly, 'precipitation', m.id)?.[i];
        const wv = pickSeries(hourly, 'wind_speed_10m', m.id)?.[i];
        const gv = pickSeries(hourly, 'wind_gusts_10m', m.id)?.[i];
        const dv = pickSeries(hourly, 'wind_direction_10m', m.id)?.[i];
        const hv = pickSeries(hourly, 'relative_humidity_2m', m.id)?.[i];
        const clv = pickSeries(hourly, 'cloud_cover', m.id)?.[i];
        const clLow = pickSeries(hourly, 'cloud_cover_low', m.id)?.[i];
        const clMid = pickSeries(hourly, 'cloud_cover_mid', m.id)?.[i];
        const clHigh = pickSeries(hourly, 'cloud_cover_high', m.id)?.[i];
        const uvv = pickSeries(hourly, 'uv_index', m.id)?.[i];
        const fzv = pickSeries(hourly, 'freezing_level_height', m.id)?.[i];
        const cv = pickSeries(hourly, 'weather_code', m.id)?.[i];

        if (isNum(tv)) mTemps.push({ value: tv, weight: m.weight });
        if (isNum(fv)) mFeels.push({ value: fv, weight: m.weight });
        if (isNum(pv)) mProbs.push(pv);
        if (isNum(rv)) mPrecip.push(rv);
        if (isNum(wv)) mWinds.push(wv);
        if (isNum(gv)) mGusts.push(gv);
        if (isNum(dv)) mWindDirs.push(dv);
        if (isNum(hv)) mHum.push(hv);
        if (isNum(clv)) mClouds.push(clv);
        if (isNum(clLow)) mCloudLow.push(clLow);
        if (isNum(clMid)) mCloudMid.push(clMid);
        if (isNum(clHigh)) mCloudHigh.push(clHigh);
        if (isNum(uvv)) mUv.push(uvv);
        if (isNum(fzv)) mFreeze.push(fzv);
        if (isNum(cv)) mCodes.push(cv);
      }

      // UV and freezing level may exist on best_match even when aliased to ECMWF
      if (!mUv.length) {
        const bmUv = pickSeries(hourly, 'uv_index', 'best_match')?.[i];
        if (isNum(bmUv)) mUv.push(bmUv);
      }
      if (!mFreeze.length) {
        const bmFz = pickSeries(hourly, 'freezing_level_height', 'best_match')?.[i];
        if (isNum(bmFz)) mFreeze.push(bmFz);
      }

      const rawVals = mTemps.map((x) => x.value);
      const tMean = round1(weightedConsensus(mTemps));
      const hMin = rawVals.length ? round1(Math.min(...rawVals)) : tMean;
      const hMax = rawVals.length ? round1(Math.max(...rawVals)) : tMean;
      const hSpread = isNum(hMin) && isNum(hMax) ? round1((hMax - hMin) / 2) : 0;

      const bmCode = pickSeries(hourly, 'weather_code', 'best_match')?.[i];
      const isDayArr = pickSeries(hourly, 'is_day', 'best_match') || pickSeries(hourly, 'is_day', 'gfs_seamless');
      const isDay = isDayArr && isDayArr[i] !== undefined && isDayArr[i] !== null ? Boolean(isDayArr[i]) : true;

      const row = {
        time: t,
        date: t.slice(0, 10),
        hourLabel: t.slice(11, 16),
        tempC: tMean,
        feelsLikeC: round1(weightedConsensus(mFeels)),
        minTempC: hMin,
        maxTempC: hMax,
        spreadC: hSpread,
        precipProb: mProbs.length ? Math.round(median(mProbs)) : 0,
        precipMm: mPrecip.length ? round2(median(mPrecip)) : 0,
        windKmh: mWinds.length ? round1(median(mWinds)) : null,
        windGustsKmh: mGusts.length ? round1(median(mGusts)) : null,
        windGustsMaxModelKmh: mGusts.length ? round1(Math.max(...mGusts)) : null,
        windDirectionDeg: circularMeanDeg(mWindDirs),
        humidity: mHum.length ? Math.round(median(mHum)) : null,
        cloudCoverPct: mClouds.length ? Math.round(median(mClouds)) : null,
        cloudLowPct: mCloudLow.length ? Math.round(median(mCloudLow)) : null,
        cloudMidPct: mCloudMid.length ? Math.round(median(mCloudMid)) : null,
        cloudHighPct: mCloudHigh.length ? Math.round(median(mCloudHigh)) : null,
        uvIndex: mUv.length ? round1(median(mUv)) : null,
        freezingLevelM: mFreeze.length ? Math.round(median(mFreeze)) : null,
        weatherCode: isNum(bmCode) ? bmCode : majorityCode(mCodes, 0),
        isDay,
      };

      const hrNum = Number(t.slice(11, 13));
      if (Number.isInteger(hrNum) && hrNum % 3 === 0) {
        const byModel = {};
        for (const mid of TRAIL_MODEL_IDS) {
          const mt = pickSeries(hourly, 'temperature_2m', mid)?.[i];
          const mw = pickSeries(hourly, 'wind_speed_10m', mid)?.[i];
          const mg = pickSeries(hourly, 'wind_gusts_10m', mid)?.[i];
          const md = pickSeries(hourly, 'wind_direction_10m', mid)?.[i];
          const mr = pickSeries(hourly, 'precipitation', mid)?.[i];
          const mc = pickSeries(hourly, 'cloud_cover', mid)?.[i];
          const mcl = pickSeries(hourly, 'cloud_cover_low', mid)?.[i];
          const mcm = pickSeries(hourly, 'cloud_cover_mid', mid)?.[i];
          const mch = pickSeries(hourly, 'cloud_cover_high', mid)?.[i];
          const muv = pickSeries(hourly, 'uv_index', mid)?.[i];
          const mfz = pickSeries(hourly, 'freezing_level_height', mid)?.[i];
          if (isNum(mt) || isNum(mw) || isNum(mg)) {
            byModel[mid] = {
              t: isNum(mt) ? round1(mt) : null,
              w: isNum(mw) ? round1(mw) : null,
              g: isNum(mg) ? round1(mg) : null,
              d: isNum(md) ? Math.round(md) : null,
              r: isNum(mr) ? round2(mr) : null,
              c: isNum(mc) ? Math.round(mc) : null,
              cl: isNum(mcl) ? Math.round(mcl) : null,
              cm: isNum(mcm) ? Math.round(mcm) : null,
              ch: isNum(mch) ? Math.round(mch) : null,
              uv: isNum(muv) ? round1(muv) : null,
              fz: isNum(mfz) ? Math.round(mfz) : null,
            };
          }
        }
        trailSlots.push({
          time: row.time,
          date: row.date,
          hourLabel: row.hourLabel,
          isDay: row.isDay,
          tempC: row.tempC,
          windKmh: row.windKmh,
          gustKmh: row.windGustsKmh,
          windDirDeg: row.windDirectionDeg,
          precipMm: row.precipMm,
          precipProb: row.precipProb,
          cloudPct: row.cloudCoverPct,
          cloudLowPct: row.cloudLowPct,
          cloudMidPct: row.cloudMidPct,
          cloudHighPct: row.cloudHighPct,
          uvIndex: row.uvIndex,
          freezingLevelM: row.freezingLevelM,
          byModel,
        });
      }

      return row;
    });

    // Build daily consensus series
    const dailyTimes = Array.isArray(dailyRaw.time) ? dailyRaw.time : [];
    const dailySeries = dailyTimes.map((dateStr, dIdx) => {
      const dayHours = hourlySeries.filter((h) => h.date === dateStr);
      const perModel = activeModelDefs.map((m) => {
        const dMax = pickSeries(dailyRaw, 'temperature_2m_max', m.id)?.[dIdx];
        const dMin = pickSeries(dailyRaw, 'temperature_2m_min', m.id)?.[dIdx];
        const dProb = pickSeries(dailyRaw, 'precipitation_probability_max', m.id)?.[dIdx];
        const dSum = pickSeries(dailyRaw, 'precipitation_sum', m.id)?.[dIdx];
        const dCode = pickSeries(dailyRaw, 'weather_code', m.id)?.[dIdx];
        const dWind = pickSeries(dailyRaw, 'wind_speed_10m_max', m.id)?.[dIdx];
        const dGust = pickSeries(dailyRaw, 'wind_gusts_10m_max', m.id)?.[dIdx];
        const dDir = pickSeries(dailyRaw, 'wind_direction_10m_dominant', m.id)?.[dIdx];
        return {
          id: m.id,
          label: m.label,
          shortLabel: m.shortLabel,
          providerTag: m.providerTag || '',
          weight: m.weight,
          isAlias: m.isAlias,
          aliasedTo: m.aliasedTo,
          maxTempC: isNum(dMax) ? round1(dMax) : null,
          minTempC: isNum(dMin) ? round1(dMin) : null,
          precipProb: isNum(dProb) ? Math.round(dProb) : null,
          precipMm: isNum(dSum) ? round1(dSum) : null,
          weatherCode: isNum(dCode) ? dCode : null,
          windMaxKmh: isNum(dWind) ? round1(dWind) : null,
          windGustsMaxKmh: isNum(dGust) ? round1(dGust) : null,
          windDirectionDeg: isNum(dDir) ? Math.round(dDir) : null,
        };
      });

      const dDistinct = perModel.filter((m) => !m.isAlias);
      const maxTemp = round1(
        weightedConsensus(dDistinct.map((m) => ({ value: m.maxTempC, weight: m.weight })))
      );
      const minTemp = round1(
        weightedConsensus(dDistinct.map((m) => ({ value: m.minTempC, weight: m.weight })))
      );

      const maxVals = dDistinct.map((m) => m.maxTempC).filter(isNum);
      const minVals = dDistinct.map((m) => m.minTempC).filter(isNum);
      const maxSpread = maxVals.length >= 2 ? round1((Math.max(...maxVals) - Math.min(...maxVals)) / 2) : 0;
      const minSpread = minVals.length >= 2 ? round1((Math.max(...minVals) - Math.min(...minVals)) / 2) : 0;
      const daySpread = round1(Math.max(maxSpread, minSpread));

      const probs = dDistinct.map((m) => m.precipProb).filter(isNum);
      const sums = dDistinct.map((m) => m.precipMm).filter(isNum);
      const rainChecked = dDistinct.filter((m) => isNum(m.precipProb) || isNum(m.precipMm));
      const rainAgree = rainChecked.filter(
        (m) => (isNum(m.precipMm) && m.precipMm >= 0.5) || (isNum(m.precipProb) && m.precipProb >= 40)
      ).length;

      const winds = dDistinct.map((m) => m.windMaxKmh).filter(isNum);
      const gusts = dDistinct.map((m) => m.windGustsMaxKmh).filter(isNum);
      const dirs = dDistinct.map((m) => m.windDirectionDeg).filter(isNum);
      const dayFreeze = dayHours.map((h) => h.freezingLevelM).filter(isNum);

      const pickFirstDaily = (varName) => {
        for (const m of activeModelDefs) {
          const val = pickSeries(dailyRaw, varName, m.id)?.[dIdx];
          if (val !== undefined && val !== null) return val;
        }
        return null;
      };

      const bmCode = perModel[0]?.weatherCode;
      const dayCode = isNum(bmCode)
        ? bmCode
        : majorityCode(dDistinct.map((m) => m.weatherCode), 0);

      const fallbackWind = pickFirstDaily('wind_speed_10m_max');
      const fallbackGust = pickFirstDaily('wind_gusts_10m_max');
      const fallbackDir = pickFirstDaily('wind_direction_10m_dominant');

      return {
        date: dateStr,
        maxTempC: maxTemp,
        minTempC: minTemp,
        maxSpreadC: maxSpread,
        minSpreadC: minSpread,
        spreadC: daySpread,
        confidence: spreadConfidence(daySpread),
        precipProb: probs.length ? Math.round(median(probs)) : 0,
        precipMm: sums.length ? round1(median(sums)) : 0,
        modelsWithRain: rainAgree,
        totalRainModels: rainChecked.length,
        weatherCode: dayCode,
        sunrise: pickFirstDaily('sunrise'),
        sunset: pickFirstDaily('sunset'),
        uvIndexMax: round1(pickFirstDaily('uv_index_max')),
        windMaxKmh: winds.length ? round1(median(winds)) : round1(fallbackWind),
        windGustsMaxKmh: gusts.length ? round1(median(gusts)) : round1(fallbackGust),
        windGustsMinModelKmh: gusts.length ? round1(Math.min(...gusts)) : null,
        windGustsPeakModelKmh: gusts.length ? round1(Math.max(...gusts)) : null,
        windDirectionDeg: dirs.length
          ? circularMeanDeg(dirs)
          : isNum(fallbackDir)
            ? Math.round(fallbackDir)
            : null,
        freezingLevelMinM: dayFreeze.length ? Math.min(...dayFreeze) : null,
        freezingLevelMaxM: dayFreeze.length ? Math.max(...dayFreeze) : null,
        models: perModel,
      };
    });

    const rawElev = openMeteoJson.elevation;
    const elevationM =
      isNum(rawElev) && rawElev > -500 && rawElev < 9000 ? Math.round(rawElev) : null;
    const curHourRow = hourlySeries[curIdx] || null;

    return {
      timezone: tz,
      timezoneAbbreviation: openMeteoJson.timezone_abbreviation || '',
      elevationM,
      bestMatchAlias: aliasInfo.aliasedTo,
      bestMatchLabel: aliasInfo.label,
      now: {
        time: currentRaw.time || hourIso,
        hourIndex: curIdx,
        tempC: consensusTempC,
        feelsLikeC: consensusFeelsC,
        minModelTempC: minTempC,
        maxModelTempC: maxTempC,
        spreadC,
        confidence,
        precipProb,
        modelsWithRain,
        totalPrecipModels: precipChecked.length,
        weatherCode: nowWmoCode,
        isDay: nowIsDay,
        humidity: isNum(currentRaw.relative_humidity_2m)
          ? Math.round(currentRaw.relative_humidity_2m)
          : bmNow?.humidity ?? null,
        dewPointC: isNum(currentRaw.dew_point_2m) ? round1(currentRaw.dew_point_2m) : null,
        windKmh: isNum(currentRaw.wind_speed_10m) ? round1(currentRaw.wind_speed_10m) : bmNow?.windKmh ?? null,
        windDirectionDeg: isNum(currentRaw.wind_direction_10m)
          ? Math.round(currentRaw.wind_direction_10m)
          : circularMeanDeg(distinctWindDirs),
        windGustsKmh: isNum(currentRaw.wind_gusts_10m)
          ? round1(currentRaw.wind_gusts_10m)
          : consensusGustKmh,
        minGustKmh,
        maxGustKmh,
        consensusGustKmh,
        pressureHpa: isNum(currentRaw.surface_pressure) ? Math.round(currentRaw.surface_pressure) : null,
        cloudCoverPct: isNum(currentRaw.cloud_cover)
          ? Math.round(currentRaw.cloud_cover)
          : curHourRow?.cloudCoverPct ?? null,
        cloudLowPct: curHourRow?.cloudLowPct ?? null,
        cloudMidPct: curHourRow?.cloudMidPct ?? null,
        cloudHighPct: curHourRow?.cloudHighPct ?? null,
        freezingLevelM: curHourRow?.freezingLevelM ?? null,
        models: nowModels,
      },
      hourly: hourlySeries,
      trailSlots,
      daily: dailySeries,
    };
  }

  // Returns normalized 3-hour rows + mountain/wind summary for the Windguru-style
  // offline table. Works with 'consensus', 'gfs_seamless', 'ecmwf_ifs', or 'icon_seamless',
  // and falls back cleanly on older cached entries without trailSlots.
  function getTrailViewRows(consensus, { selectedDate, isToday, modelId }) {
    if (!consensus) {
      return { rows: [], availableModels: ['consensus'], summary: null };
    }
    const mode = modelId && modelId !== 'consensus' ? modelId : 'consensus';
    let sourceSlots = Array.isArray(consensus.trailSlots) && consensus.trailSlots.length
      ? consensus.trailSlots
      : (Array.isArray(consensus.hourly) ? consensus.hourly : [])
          .filter((h) => Number(String(h.time || '').slice(11, 13)) % 3 === 0)
          .map((h) => ({
            time: h.time,
            date: h.date,
            hourLabel: h.hourLabel,
            isDay: h.isDay,
            tempC: h.tempC,
            windKmh: h.windKmh,
            gustKmh: h.windGustsKmh ?? null,
            windDirDeg: h.windDirectionDeg ?? null,
            precipMm: h.precipMm ?? 0,
            precipProb: h.precipProb ?? 0,
            cloudPct: h.cloudCoverPct ?? null,
            cloudLowPct: h.cloudLowPct ?? null,
            cloudMidPct: h.cloudMidPct ?? null,
            cloudHighPct: h.cloudHighPct ?? null,
            uvIndex: h.uvIndex ?? null,
            freezingLevelM: h.freezingLevelM ?? null,
            byModel: {},
          }));

    if (!sourceSlots.length) {
      return { rows: [], availableModels: ['consensus'], summary: null };
    }

    let sliced;
    if (isToday) {
      const nowTime = String(consensus.now?.time || '');
      const nowDate = nowTime.slice(0, 10);
      const nowHr = Number(nowTime.slice(11, 13));
      const floorHr = Number.isFinite(nowHr) ? Math.floor(nowHr / 3) * 3 : 0;
      const floorIso = nowDate ? `${nowDate}T${String(floorHr).padStart(2, '0')}:00` : '';
      let startIdx = floorIso ? sourceSlots.findIndex((s) => s.time >= floorIso) : 0;
      if (startIdx < 0) startIdx = 0;
      sliced = sourceSlots.slice(startIdx, startIdx + 16); // Next 48 hours in 3-hour steps
    } else if (selectedDate) {
      sliced = sourceSlots.filter((s) => s.date === selectedDate);
    } else {
      sliced = sourceSlots.slice(0, 8);
    }

    const availableModels = ['consensus'];
    for (const mid of TRAIL_MODEL_IDS) {
      if (sliced.some((s) => s.byModel && s.byModel[mid])) {
        availableModels.push(mid);
      }
    }

    const effectiveMode = availableModels.includes(mode) ? mode : 'consensus';
    const rows = sliced.map((s) => {
      if (effectiveMode === 'consensus') {
        return {
          time: s.time,
          date: s.date,
          hourLabel: s.hourLabel,
          isDay: s.isDay,
          tempC: s.tempC,
          windKmh: s.windKmh,
          gustKmh: s.gustKmh,
          windDirDeg: s.windDirDeg,
          precipMm: s.precipMm,
          cloudPct: s.cloudPct,
          cloudLowPct: s.cloudLowPct,
          cloudMidPct: s.cloudMidPct,
          cloudHighPct: s.cloudHighPct,
          uvIndex: s.uvIndex,
          freezingLevelM: s.freezingLevelM,
        };
      }
      const m = s.byModel?.[effectiveMode] || null;
      return {
        time: s.time,
        date: s.date,
        hourLabel: s.hourLabel,
        isDay: s.isDay,
        tempC: m ? m.t : null,
        windKmh: m ? m.w : null,
        gustKmh: m ? m.g : null,
        windDirDeg: m ? m.d : null,
        precipMm: m ? m.r : null,
        cloudPct: m ? m.c : null,
        cloudLowPct: m ? m.cl : null,
        cloudMidPct: m ? m.cm : null,
        cloudHighPct: m ? m.ch : null,
        uvIndex: m && isNum(m.uv) ? m.uv : s.uvIndex,
        freezingLevelM: m && isNum(m.fz) ? m.fz : null,
      };
    });

    const gusts = rows.map((r) => r.gustKmh).filter(isNum);
    const winds = rows.map((r) => r.windKmh).filter(isNum);
    const dirs = rows.map((r) => r.windDirDeg).filter(isNum);
    const freezes = rows.map((r) => r.freezingLevelM).filter(isNum);

    // Best daylight clearing window: lowest low-cloud (or total cloud) among dry daylight slots
    const dayDry = rows.filter(
      (r) =>
        r.isDay &&
        (!isNum(r.precipMm) || r.precipMm < 0.3) &&
        (isNum(r.cloudLowPct) || isNum(r.cloudPct))
    );
    let bestClearSlot = null;
    for (const r of dayDry) {
      const score = isNum(r.cloudLowPct) ? r.cloudLowPct * 0.7 + (r.cloudMidPct ?? r.cloudPct ?? 50) * 0.3 : r.cloudPct;
      if (!bestClearSlot || score < bestClearSlot.score) {
        bestClearSlot = {
          hourLabel: r.hourLabel,
          date: r.date,
          cloudPct: isNum(r.cloudLowPct) ? r.cloudLowPct : r.cloudPct,
          score,
        };
      }
    }

    return {
      modelId: effectiveMode,
      availableModels,
      rows,
      summary: {
        peakWindKmh: winds.length ? Math.max(...winds) : null,
        peakGustKmh: gusts.length ? Math.max(...gusts) : null,
        dominantDirDeg: circularMeanDeg(dirs),
        freezingMinM: freezes.length ? Math.min(...freezes) : null,
        freezingMaxM: freezes.length ? Math.max(...freezes) : null,
        bestClearSlot: bestClearSlot && bestClearSlot.score <= 65 ? bestClearSlot : null,
        hasGusts: gusts.length > 0,
        hasClouds: rows.some((r) => isNum(r.cloudLowPct) || isNum(r.cloudPct)),
        hasUv: rows.some((r) => isNum(r.uvIndex) && r.uvIndex > 0),
        hasFreezingLevel: freezes.length > 0,
      },
    };
  }

  function parseMinutely15(openMeteoJson) {
    const m15 = openMeteoJson?.minutely_15;
    if (!m15 || !Array.isArray(m15.time) || !m15.time.length) return [];
    const precipArr =
      pickSeries(m15, 'precipitation', 'best_match') ||
      (Array.isArray(m15.precipitation) ? m15.precipitation : []);
    const tempArr =
      pickSeries(m15, 'temperature_2m', 'best_match') ||
      (Array.isArray(m15.temperature_2m) ? m15.temperature_2m : []);
    const codeArr =
      pickSeries(m15, 'weather_code', 'best_match') ||
      (Array.isArray(m15.weather_code) ? m15.weather_code : []);

    const curTime = typeof openMeteoJson.current?.time === 'string' ? openMeteoJson.current.time : '';
    let startIdx = 0;
    if (curTime) {
      const found = m15.time.findIndex((t) => t >= curTime);
      if (found >= 0) startIdx = found;
    }

    const out = [];
    for (let i = startIdx; i < Math.min(m15.time.length, startIdx + 8); i++) {
      out.push({
        time: m15.time[i],
        label: m15.time[i].slice(11, 16),
        precipMm: isNum(precipArr[i]) ? round2(precipArr[i]) : 0,
        tempC: isNum(tempArr[i]) ? round1(tempArr[i]) : null,
        weatherCode: isNum(codeArr[i]) ? codeArr[i] : null,
      });
    }
    return out;
  }

  function findNearestNeaReading(json, lat, lon, maxKm, maxAgeMin, nowMs) {
    const data = json?.data;
    if (!data || !Array.isArray(data.stations) || !Array.isArray(data.readings) || !data.readings.length) {
      return null;
    }
    const latest = data.readings[0];
    const ts = Date.parse(latest.timestamp || '');
    const now = isNum(nowMs) ? nowMs : Date.now();
    if (!isNum(ts)) return null;
    const ageMin = Math.round((now - ts) / 60000);
    if (ageMin > maxAgeMin || ageMin < -15) return null;

    const valueById = new Map();
    for (const item of latest.data || []) {
      if (item && item.stationId && isNum(Number(item.value))) {
        valueById.set(item.stationId, Number(item.value));
      }
    }

    let best = null;
    for (const st of data.stations) {
      const val = valueById.get(st.id);
      const sLat = Number(st.location?.latitude);
      const sLon = Number(st.location?.longitude);
      if (!isNum(val) || !isNum(sLat) || !isNum(sLon)) continue;
      const distKm = haversineKm(lat, lon, sLat, sLon);
      if (distKm <= maxKm && (!best || distKm < best.distanceKm)) {
        best = {
          stationId: st.id,
          stationName: st.name || st.id,
          value: val,
          distanceKm: round1(distKm),
          timestamp: latest.timestamp,
          ageMin: Math.max(0, ageMin),
        };
      }
    }
    return best;
  }

  function parseNeaSingapore({ tempJson, rhJson, rainJson, forecast2hJson, wbgtJson, lat, lon, nowMs }) {
    const now = isNum(nowMs) ? nowMs : Date.now();
    const tempHit = findNearestNeaReading(tempJson, lat, lon, 30, 90, now);
    const rhHit = findNearestNeaReading(rhJson, lat, lon, 30, 90, now);
    const rainHit = findNearestNeaReading(rainJson, lat, lon, 30, 90, now);

    // 2-hour area forecast
    let forecast2h = null;
    const f2Data = forecast2hJson?.data;
    if (f2Data && Array.isArray(f2Data.area_metadata) && Array.isArray(f2Data.items) && f2Data.items.length) {
      const item = f2Data.items[0];
      const byArea = new Map((item.forecasts || []).map((f) => [f.area, f.forecast]));
      let bestArea = null;
      for (const area of f2Data.area_metadata) {
        const aLat = Number(area.label_location?.latitude);
        const aLon = Number(area.label_location?.longitude);
        const fc = byArea.get(area.name);
        if (!fc || !isNum(aLat) || !isNum(aLon)) continue;
        const dKm = haversineKm(lat, lon, aLat, aLon);
        if (!bestArea || dKm < bestArea.distanceKm) {
          bestArea = {
            area: area.name,
            forecast: fc,
            validText: item.valid_period?.text || '',
            distanceKm: round1(dKm),
          };
        }
      }
      forecast2h = bestArea;
    }

    // WBGT Heat Stress
    let wbgt = null;
    const rec = wbgtJson?.data?.records?.[0];
    const readings = rec?.item?.readings;
    const wbgtTs = Date.parse(rec?.datetime || '');
    if (Array.isArray(readings) && isNum(wbgtTs) && Math.round((now - wbgtTs) / 60000) <= 90) {
      for (const r of readings) {
        const wLat = Number(r.location?.latitude);
        const wLon = Number(r.location?.longitude);
        const wVal = Number(r.wbgt);
        if (!isNum(wLat) || !isNum(wLon) || !isNum(wVal)) continue;
        const dKm = haversineKm(lat, lon, wLat, wLon);
        if (dKm <= 30 && (!wbgt || dKm < wbgt.distanceKm)) {
          wbgt = {
            wbgtC: round1(wVal),
            heatStress: r.heatStress || 'Low',
            stationName: r.station?.townCenter || r.station?.name || r.station?.id || 'NEA WBGT',
            distanceKm: round1(dKm),
            timestamp: rec.datetime,
          };
        }
      }
    }

    if (!tempHit && !forecast2h && !wbgt && !rainHit) {
      return null;
    }

    const tempC = tempHit ? round1(tempHit.value) : null;
    const rhPct = rhHit ? Math.round(rhHit.value) : null;
    const apparentTempC = isNum(tempC) && isNum(rhPct) ? computeApparentTempC(tempC, rhPct, null) : null;

    return {
      provider: 'NEA Singapore',
      hasLiveTemp: isNum(tempC),
      tempC,
      stationId: tempHit?.stationId || null,
      stationName: tempHit?.stationName || null,
      distanceKm: tempHit?.distanceKm ?? null,
      timestamp: tempHit?.timestamp || null,
      ageMin: tempHit?.ageMin ?? null,
      rhPct,
      rhStationName: rhHit?.stationName || null,
      rainfallMm: rainHit ? round1(rainHit.value) : null,
      rainfallStationName: rainHit?.stationName || null,
      apparentTempC,
      forecast2h,
      wbgt,
    };
  }

  function convertNwsSpeedToKmh(qv) {
    if (!qv || !isNum(qv.value)) return null;
    const unit = String(qv.unitCode || '');
    if (unit.includes('m_s-1') || unit.includes('m/s')) {
      return round1(qv.value * 3.6);
    }
    if (unit.includes('kt')) {
      return round1(qv.value * 1.852);
    }
    return round1(qv.value);
  }

  function parseNwsObservation(stationFeature, obsJson, lat, lon, nowMs) {
    const props = obsJson?.properties;
    if (!props || !isNum(props.temperature?.value)) return null;
    const now = isNum(nowMs) ? nowMs : Date.now();
    const ts = Date.parse(props.timestamp || '');
    if (!isNum(ts)) return null;
    const ageMin = Math.round((now - ts) / 60000);
    if (ageMin > 120 || ageMin < -15) return null;

    const coords = stationFeature?.geometry?.coordinates;
    const stLon = Array.isArray(coords) ? Number(coords[0]) : NaN;
    const stLat = Array.isArray(coords) ? Number(coords[1]) : NaN;
    const distKm = isNum(stLat) && isNum(stLon) ? haversineKm(lat, lon, stLat, stLon) : null;
    if (isNum(distKm) && distKm > 35) return null;

    const stProps = stationFeature?.properties || {};
    const tempC = round1(props.temperature.value);
    const rhPct = isNum(props.relativeHumidity?.value) ? Math.round(props.relativeHumidity.value) : null;
    const dewPointC = isNum(props.dewpoint?.value) ? round1(props.dewpoint.value) : null;
    const windKmh = convertNwsSpeedToKmh(props.windSpeed);
    const windGustsKmh = convertNwsSpeedToKmh(props.windGust);
    const pressureHpa = isNum(props.barometricPressure?.value)
      ? Math.round(props.barometricPressure.value / 100)
      : null;

    let apparentTempC = null;
    if (isNum(props.heatIndex?.value)) {
      apparentTempC = round1(props.heatIndex.value);
    } else if (isNum(props.windChill?.value)) {
      apparentTempC = round1(props.windChill.value);
    } else if (isNum(tempC) && isNum(rhPct)) {
      apparentTempC = computeApparentTempC(tempC, rhPct, windKmh);
    }

    return {
      provider: 'US NWS',
      hasLiveTemp: true,
      tempC,
      stationId: stProps.stationIdentifier || '',
      stationName: stProps.name || stProps.stationIdentifier || 'NWS Station',
      distanceKm: isNum(distKm) ? round1(distKm) : null,
      timestamp: props.timestamp,
      ageMin: Math.max(0, ageMin),
      rhPct,
      dewPointC,
      windKmh,
      windGustsKmh,
      pressureHpa,
      apparentTempC,
      textDescription: String(props.textDescription || '').trim() || null,
    };
  }

  function parseNwsAlerts(alertsJson) {
    const features = alertsJson?.features;
    if (!Array.isArray(features)) return [];
    const rank = { Extreme: 0, Severe: 1, Moderate: 2, Minor: 3, Unknown: 4 };
    return features
      .map((f) => {
        const p = f?.properties || {};
        return {
          id: f?.id || p.id || p.event || '',
          event: String(p.event || 'Weather Alert').trim(),
          severity: String(p.severity || 'Unknown'),
          urgency: String(p.urgency || ''),
          headline: String(p.headline || p.event || '').trim(),
          description: String(p.description || '').trim(),
          expires: p.expires || null,
        };
      })
      .filter((a) => a.event)
      .sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9));
  }

  function buildHeroView({ consensus, station, airQuality, selectedDate, todayDate }) {
    const todayDay = consensus.daily.find((d) => d.date === todayDate) || consensus.daily[0] || null;
    const focusedDay = consensus.daily.find((d) => d.date === selectedDate) || todayDay;
    const isToday = !selectedDate || selectedDate === todayDate;

    const aqCurrent = airQuality?.current || {};
    const uvIndex = isToday
      ? isNum(aqCurrent.uv_index)
        ? round1(aqCurrent.uv_index)
        : todayDay?.uvIndexMax ?? null
      : focusedDay?.uvIndexMax ?? null;
    const usAqi = isToday && isNum(aqCurrent.us_aqi) ? Math.round(aqCurrent.us_aqi) : null;
    const pm25 = isToday && isNum(aqCurrent.pm2_5) ? round1(aqCurrent.pm2_5) : null;

    if (!isToday && focusedDay) {
      const cond = describeWmoCode(focusedDay.weatherCode, true);
      return {
        sourceMode: 'forecast-date',
        isToday: false,
        date: focusedDay.date,
        primaryTempC: focusedDay.maxTempC,
        secondaryTempC: focusedDay.minTempC,
        feelsLikeC: null,
        hiTempC: focusedDay.maxTempC,
        loTempC: focusedDay.minTempC,
        condition: cond,
        stationBadge: null,
        modelDeltaC: null,
        consensusTempC: focusedDay.maxTempC,
        spreadC: focusedDay.spreadC,
        confidence: focusedDay.confidence,
        precipProb: focusedDay.precipProb,
        precipMm: focusedDay.precipMm,
        modelsWithRain: focusedDay.modelsWithRain,
        totalRainModels: focusedDay.totalRainModels,
        daySummary: focusedDay,
        airQuality: { uvIndex, usAqi: null, pm25: null },
      };
    }

    const hasStationTemp = Boolean(station && station.hasLiveTemp && isNum(station.tempC));
    const consensusTempC = consensus.now.tempC;
    const modelDeltaC =
      hasStationTemp && isNum(consensusTempC) ? round1(station.tempC - consensusTempC) : null;
    const feelsLikeC =
      hasStationTemp && isNum(station.apparentTempC)
        ? station.apparentTempC
        : consensus.now.feelsLikeC;

    const cond = describeWmoCode(consensus.now.weatherCode, consensus.now.isDay);
    if (hasStationTemp && station.textDescription) {
      cond.stationText = station.textDescription;
    } else if (hasStationTemp && station.forecast2h?.forecast) {
      cond.stationText = station.forecast2h.forecast;
    }

    const stationBadge = hasStationTemp
      ? `${station.provider} · ${station.stationName}${isNum(station.distanceKm) ? ` (${station.distanceKm} km)` : ''} · ${station.ageMin === 0 ? 'just now' : `${station.ageMin}m ago`}`
      : null;

    return {
      sourceMode: hasStationTemp ? 'station' : 'consensus',
      isToday: true,
      date: todayDate || focusedDay?.date || '',
      primaryTempC: hasStationTemp ? station.tempC : consensusTempC,
      secondaryTempC: consensusTempC,
      feelsLikeC,
      hiTempC: todayDay?.maxTempC ?? consensus.now.maxModelTempC,
      loTempC: todayDay?.minTempC ?? consensus.now.minModelTempC,
      condition: cond,
      stationBadge,
      modelDeltaC,
      consensusTempC,
      spreadC: consensus.now.spreadC,
      confidence: consensus.now.confidence,
      precipProb: consensus.now.precipProb,
      precipMm: todayDay?.precipMm ?? 0,
      modelsWithRain: consensus.now.modelsWithRain,
      totalRainModels: consensus.now.totalPrecipModels,
      daySummary: todayDay,
      airQuality: { uvIndex, usAqi, pm25 },
    };
  }

  const MAX_CITIES = 30;

  function sanitizeCityName(raw) {
    return String(raw || '')
      .replace(/[\u0000-\u001F\u007F<>~|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
  }

  function sanitizeDateRange(raw) {
    return String(raw || '')
      .replace(/[\u0000-\u001F\u007F<>~|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 28);
  }

  function toFiniteCoord(val) {
    if (val === null || val === undefined || val === '' || typeof val === 'boolean') return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }

  function sanitizeCountryCode(raw) {
    const s = String(raw || '').trim().toUpperCase();
    return /^[A-Z]{2}$/.test(s) ? s : '';
  }

  function extractCitiesFromCityFlowPayload(payload) {
    if (!payload || typeof payload !== 'object') return [];
    const out = [];

    if (Array.isArray(payload.cities)) {
      for (const c of payload.cities) {
        const cleanName = sanitizeCityName(String(c?.name || '').replace(/\s*\(Sample\)\s*$/i, ''));
        if (!cleanName) continue;
        const lats = [];
        const lngs = [];
        for (const day of c.days || []) {
          for (const stop of day.stops || []) {
            const lat = toFiniteCoord(stop?.lat);
            const lng = toFiniteCoord(stop?.lng);
            if (isNum(lat) && isNum(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
              lats.push(lat);
              lngs.push(lng);
            }
          }
        }
        const hasCoords = lats.length > 0 && lngs.length > 0;
        out.push({
          id: `cf-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          name: cleanName,
          lat: hasCoords ? Number(median(lats).toFixed(4)) : null,
          lon: hasCoords ? Number(median(lngs).toFixed(4)) : null,
          tz: '',
          country: sanitizeCityName(c?.country || ''),
          countryCode: sanitizeCountryCode(c?.countryCode || ''),
          source: 'cityflow',
          dateRange: sanitizeDateRange(c.dateRange || ''),
          needsGeocode: !hasCoords,
        });
      }
    }

    if (Array.isArray(payload.tripStops)) {
      const stopEntries = [];
      for (const s of payload.tripStops) {
        const cleanName = sanitizeCityName(s?.name || s?.city || '');
        if (!cleanName) continue;
        const lat = toFiniteCoord(s?.lat);
        const lon = toFiniteCoord(s?.lon ?? s?.lng);
        const hasCoords =
          isNum(lat) && isNum(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
        const entry = {
          id: `trip-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          name: cleanName,
          lat: hasCoords ? Number(lat.toFixed(4)) : null,
          lon: hasCoords ? Number(lon.toFixed(4)) : null,
          tz: s?.tz ? String(s.tz).replace(/[^A-Za-z0-9_/+.-]/g, '').slice(0, 48) : '',
          country: sanitizeCityName(s?.country || ''),
          countryCode: sanitizeCountryCode(s?.countryCode || ''),
          source: 'trip',
          dateRange: sanitizeDateRange(s?.dateRange || s?.dates || ''),
          needsGeocode: !hasCoords,
        };
        const fb = sanitizeCityName(s?.fallbackQuery || '');
        if (fb) entry.fallbackQuery = fb;
        stopEntries.push(entry);
      }
      return mergeCityLists(out, stopEntries);
    }

    return out.slice(0, MAX_CITIES);
  }

  function mergeCityLists(existingCities, importedCities) {
    const merged = Array.isArray(existingCities) ? existingCities.map((c) => ({ ...c })) : [];
    for (const imp of importedCities || []) {
      const clean = sanitizeCityName(imp.name);
      if (!clean) continue;
      const low = clean.toLowerCase();
      const idx = merged.findIndex((e) => {
        if (sanitizeCityName(e.name).toLowerCase() === low) return true;
        if (isNum(e.lat) && isNum(e.lon) && isNum(imp.lat) && isNum(imp.lon)) {
          return haversineKm(e.lat, e.lon, imp.lat, imp.lon) < 25;
        }
        return false;
      });
      if (idx >= 0) {
        const impRange = sanitizeDateRange(imp.dateRange || '');
        if (impRange && !merged[idx].dateRange) {
          merged[idx].dateRange = impRange;
        }
        if (imp.country && !merged[idx].country) {
          merged[idx].country = sanitizeCityName(imp.country);
        }
        if (imp.countryCode && !merged[idx].countryCode) {
          merged[idx].countryCode = sanitizeCountryCode(imp.countryCode);
        }
        if (imp.tz && !merged[idx].tz) {
          merged[idx].tz = imp.tz;
        }
        if (imp.fallbackQuery && !merged[idx].fallbackQuery) {
          merged[idx].fallbackQuery = sanitizeCityName(imp.fallbackQuery);
        }
        if ((!isNum(merged[idx].lat) || !isNum(merged[idx].lon)) && isNum(imp.lat) && isNum(imp.lon)) {
          merged[idx].lat = imp.lat;
          merged[idx].lon = imp.lon;
          merged[idx].needsGeocode = false;
        }
      } else {
        merged.push({ ...imp, name: clean, dateRange: sanitizeDateRange(imp.dateRange || '') });
      }
    }
    return merged.slice(0, MAX_CITIES);
  }

  function syncTripCities(existingCities, incomingTripCities) {
    const manualCities = Array.isArray(existingCities)
      ? existingCities.filter((c) => c && c.source === 'manual').map((c) => ({ ...c }))
      : [];
    const normalizedTrip = Array.isArray(incomingTripCities)
      ? incomingTripCities
          .filter((c) => c && sanitizeCityName(c.name))
          .map((c) => ({
            ...c,
            name: sanitizeCityName(c.name),
            dateRange: sanitizeDateRange(c.dateRange || ''),
            country: sanitizeCityName(c.country || ''),
            countryCode: sanitizeCountryCode(c.countryCode || ''),
            source: 'trip',
          }))
      : [];
    return mergeCityLists(normalizedTrip, manualCities).slice(0, MAX_CITIES);
  }

  function encodeShareParams({ cities, activeIndex, activeIsGps, date, todayDate, unit }) {
    const params = new URLSearchParams();
    const list = (cities || [])
      .filter((c) => isNum(c.lat) && isNum(c.lon))
      .slice(0, MAX_CITIES)
      .map((c) => {
        const name = sanitizeCityName(c.name) || 'City';
        const lat = Number(c.lat).toFixed(4);
        const lon = Number(c.lon).toFixed(4);
        const tz = String(c.tz || '').replace(/[^A-Za-z0-9_/+.-]/g, '').slice(0, 48);
        const dr = sanitizeDateRange(c.dateRange || '');
        return dr ? `${name}~${lat}~${lon}~${tz}~${dr}` : `${name}~${lat}~${lon}~${tz}`;
      });
    if (list.length) {
      params.set('c', list.join('|'));
    }
    if (activeIsGps) {
      params.set('a', 'gps');
    } else if (isNum(activeIndex) && activeIndex >= 0) {
      params.set('a', String(Math.floor(activeIndex)));
    }
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date !== todayDate) {
      params.set('d', date);
    }
    if (unit === 'f' || unit === 'c') {
      params.set('u', unit);
    }
    return params.toString();
  }

  function decodeShareParams(search) {
    const raw = String(search || '').replace(/^\?/, '');
    const params = new URLSearchParams(raw);
    const cRaw = params.get('c');
    const cities = [];
    if (cRaw) {
      for (const token of cRaw.split('|').slice(0, MAX_CITIES)) {
        const parts = token.split('~');
        if (parts.length < 3) continue;
        const name = sanitizeCityName(parts[0]);
        const lat = Number(parts[1]);
        const lon = Number(parts[2]);
        const tz = parts[3] ? String(parts[3]).replace(/[^A-Za-z0-9_/+.-]/g, '').slice(0, 48) : '';
        const dateRange = parts[4] ? sanitizeDateRange(parts[4]) : '';
        if (!name || !isNum(lat) || !isNum(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
          continue;
        }
        cities.push({
          id: `shared-${cities.length}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          name,
          lat: Number(lat.toFixed(4)),
          lon: Number(lon.toFixed(4)),
          tz,
          dateRange,
          source: 'shared',
          needsGeocode: false,
        });
      }
    }

    const aRaw = params.get('a');
    let activeIsGps = false;
    let activeIndex = 0;
    if (aRaw === 'gps') {
      activeIsGps = true;
    } else if (aRaw !== null && /^\d+$/.test(aRaw)) {
      const idx = Number(aRaw);
      if (idx >= 0 && idx < Math.max(1, cities.length)) {
        activeIndex = idx;
      }
    }

    const dRaw = params.get('d');
    const date = dRaw && /^\d{4}-\d{2}-\d{2}$/.test(dRaw) ? dRaw : null;
    const uRaw = params.get('u');
    const unit = uRaw === 'f' ? 'f' : uRaw === 'c' ? 'c' : null;

    return {
      hasShareData: cities.length > 0 || activeIsGps || Boolean(date),
      cities,
      activeIndex,
      activeIsGps,
      date,
      unit,
    };
  }

  const SNOW_CODES = new Set([56, 57, 66, 67, 71, 73, 75, 77, 85, 86]);

  function buildLayeringAdvice({ hero, consensus, station, unit }) {
    if (!hero || !consensus) {
      return { badge: '', layers: [], chips: [] };
    }

    const u = unit === 'f' ? 'f' : 'c';
    const day = hero.daySummary || null;
    const cNow = consensus.now || {};
    const hourly = Array.isArray(consensus.hourly) ? consensus.hourly : [];

    let dayHours = [];
    if (hero.isToday) {
      const start = Math.max(0, cNow.hourIndex || 0);
      dayHours = hourly.slice(start, start + 18);
    } else if (hero.date) {
      dayHours = hourly.filter((h) => h.date === hero.date);
    }

    const hourlyFeels = dayHours.map((h) => h.feelsLikeC).filter(isNum);
    const hourlyWinds = dayHours.map((h) => h.windKmh).filter(isNum);
    const hourlyProbs = dayHours.map((h) => h.precipProb).filter(isNum);

    const coldCandidates = [hero.loTempC, ...hourlyFeels];
    const warmCandidates = [hero.hiTempC, ...hourlyFeels];
    if (hero.isToday) {
      if (isNum(hero.feelsLikeC)) {
        coldCandidates.push(hero.feelsLikeC);
        warmCandidates.push(hero.feelsLikeC);
      } else if (isNum(hero.primaryTempC)) {
        coldCandidates.push(hero.primaryTempC);
        warmCandidates.push(hero.primaryTempC);
      }
    }
    const validCold = coldCandidates.filter(isNum);
    const validWarm = warmCandidates.filter(isNum);

    const effectiveColdC = validCold.length
      ? Math.min(...validCold)
      : isNum(hero.primaryTempC)
        ? hero.primaryTempC
        : 15;
    const effectiveWarmC = validWarm.length
      ? Math.max(...validWarm)
      : isNum(hero.primaryTempC)
        ? hero.primaryTempC
        : effectiveColdC;

    const swingC =
      isNum(hero.hiTempC) && isNum(hero.loTempC) ? Math.max(0, round1(hero.hiTempC - hero.loTempC)) : 0;

    const windCandidates = [
      day?.windMaxKmh,
      ...hourlyWinds,
      hero.isToday ? station?.windKmh : null,
      hero.isToday ? cNow.windKmh : null,
    ].filter(isNum);
    const peakWindKmh = windCandidates.length ? Math.max(...windCandidates) : 0;

    const hourlyGusts = dayHours.map((h) => h.windGustsKmh).filter(isNum);
    const gustCandidates = [
      day?.windGustsMaxKmh,
      ...hourlyGusts,
      hero.isToday ? station?.windGustsKmh : null,
      hero.isToday ? cNow.windGustsKmh : null,
    ].filter(isNum);
    const peakGustKmh = gustCandidates.length ? Math.max(...gustCandidates) : 0;

    const probCandidates = [
      hero.precipProb,
      day?.precipProb,
      ...hourlyProbs,
    ].filter(isNum);
    const precipProb = probCandidates.length ? Math.max(...probCandidates) : 0;
    const precipMm = isNum(day?.precipMm) ? day.precipMm : isNum(hero.precipMm) ? hero.precipMm : 0;

    const codes = [
      day?.weatherCode,
      hero.isToday ? cNow.weatherCode : null,
      ...dayHours.map((h) => h.weatherCode),
    ].filter(isNum);
    const airColdC = isNum(hero.loTempC) ? hero.loTempC : effectiveColdC;
    const isSnow =
      codes.some((code) => SNOW_CODES.has(code)) || (precipProb >= 40 && airColdC <= 1);

    const uvCandidates = [
      hero.airQuality?.uvIndex,
      day?.uvIndexMax,
    ].filter(isNum);
    const uvMax = uvCandidates.length ? Math.max(...uvCandidates) : 0;

    const dewPointC = hero.isToday ? (station?.dewPointC ?? cNow.dewPointC ?? null) : null;
    const elevationM = isNum(consensus.elevationM) ? consensus.elevationM : null;

    const wet = precipProb >= 45 || precipMm >= 1.5;
    const lightRainRisk = !wet && (precipProb >= 25 || precipMm >= 0.4);
    const veryWindy = peakWindKmh >= 35 || peakGustKmh >= 50;
    const breezy = !veryWindy && (peakWindKmh >= 22 || peakGustKmh >= 35);

    const layers = [];

    // 1. Base layer
    let baseItem = 'Long-sleeve tee or breathable shirt';
    if (effectiveColdC <= 2) {
      baseItem =
        effectiveWarmC >= 16
          ? 'Breathable tee + pack thermal base'
          : 'Merino thermal top & warm bottoms';
    } else if (effectiveColdC <= 9) {
      baseItem =
        effectiveWarmC >= 19
          ? 'Breathable tee or light long-sleeve'
          : 'Merino or long-sleeve base';
    } else if (effectiveWarmC >= 27 || (isNum(dewPointC) && dewPointC >= 21)) {
      baseItem = 'Light breathable tee & shorts';
    } else if (effectiveWarmC >= 21) {
      baseItem = 'Breathable tee & light pants';
    }
    layers.push({ slot: 'Base', item: baseItem });

    // 2. Mid layer (only when cool enough to need insulation)
    if (effectiveColdC <= -2) {
      layers.push({ slot: 'Mid', item: 'Warm fleece + heavy down parka' });
    } else if (effectiveColdC <= 5) {
      layers.push({ slot: 'Mid', item: 'Fleece + insulated down jacket' });
    } else if (effectiveColdC <= 11) {
      layers.push({ slot: 'Mid', item: 'Packable down or warm fleece' });
    } else if (effectiveColdC <= 16) {
      layers.push({ slot: 'Mid', item: 'Light fleece or sweater' });
    } else if (effectiveColdC <= 19) {
      layers.push({ slot: 'Mid', item: 'Light overshirt for evening' });
    }

    // 3. Outer / Shell (only when wet, snowy, or windy)
    if (isSnow) {
      layers.push({ slot: 'Shell', item: 'Waterproof insulated shell' });
    } else if (wet && veryWindy) {
      layers.push({ slot: 'Shell', item: 'Waterproof hardshell (gale gusts)' });
    } else if (wet) {
      layers.push({ slot: 'Shell', item: 'Waterproof rain shell' });
    } else if (veryWindy) {
      layers.push({ slot: 'Shell', item: 'Windproof shell (strong gusts)' });
    } else if (lightRainRisk) {
      layers.push({ slot: 'Shell', item: 'Packable rain shell or umbrella' });
    } else if (breezy && effectiveColdC <= 15) {
      layers.push({ slot: 'Shell', item: 'Light windbreaker' });
    }

    // 4. Practical chips (capped at 4 to keep layout uncluttered)
    const chips = [];
    if (effectiveColdC <= 5) {
      chips.push({
        label: effectiveColdC <= 0 ? 'Beanie, gloves & warm socks' : 'Beanie & light gloves',
        tone: 'cold',
      });
    }
    if (swingC >= 12) {
      const swingVal = u === 'f' ? Math.round(swingC * 1.8) : Math.round(swingC);
      chips.push({
        label: `${swingVal}°${u === 'f' ? 'F' : 'C'} day-night swing`,
        tone: 'swing',
      });
    }
    if (uvMax >= 8) {
      chips.push({ label: `SPF 50 + sunglasses (UV ${Math.round(uvMax)})`, tone: 'sun' });
    } else if (uvMax >= 6) {
      chips.push({ label: `Sunglasses & SPF (UV ${Math.round(uvMax)})`, tone: 'sun' });
    }
    if (isNum(elevationM) && elevationM >= 2500) {
      chips.push({ label: `High altitude (${elevationM}m)`, tone: 'alt' });
    }
    if (wet && precipMm >= 5) {
      chips.push({ label: 'Waterproof footwear', tone: 'rain' });
    }
    if (peakGustKmh >= 45) {
      chips.push({ label: `Gusts ${formatWind(peakGustKmh, u)}`, tone: 'wind' });
    }
    if (isNum(dewPointC) && dewPointC >= 22 && effectiveWarmC >= 26) {
      chips.push({ label: 'Humid: quick-dry fabrics', tone: 'heat' });
    }

    // 5. Short summary badge
    let badge = 'Light layers';
    if (isSnow || effectiveColdC <= -2) {
      badge = 'Winter kit';
    } else if (wet && veryWindy) {
      badge = 'Wind & rain shell';
    } else if (swingC >= 12 && effectiveColdC <= 10) {
      badge = 'Peelable layers';
    } else if (effectiveColdC <= 6) {
      badge = wet ? 'Warm + rain shell' : 'Cold-weather layers';
    } else if (wet) {
      badge = 'Rain-ready';
    } else if (veryWindy) {
      badge = 'Windproof shell';
    } else if (effectiveColdC <= 15) {
      badge = 'Layered & packable';
    } else if (effectiveWarmC >= 27) {
      badge = 'Light & breathable';
    }

    return {
      badge,
      layers,
      chips: chips.slice(0, 4),
    };
  }

  function joinNaturalList(items) {
    const clean = (items || []).filter(Boolean);
    if (!clean.length) return '';
    if (clean.length === 1) return clean[0];
    if (clean.length === 2) return `${clean[0]} and ${clean[1]}`;
    return `${clean.slice(0, -1).join(', ')}, and ${clean[clean.length - 1]}`;
  }

  function withArticle(rawPhrase) {
    const s = String(rawPhrase || '').trim();
    if (!s) return '';
    let lower = s.charAt(0).toLowerCase() + s.slice(1);
    if (lower === 'breathable tee + pack thermal base') {
      return 'a breathable tee (pack a thermal base)';
    }
    lower = lower.replace(/\s*\+\s*/g, ' and ').replace(/\s*&\s*/g, ' and ');
    if (/^(a |an |some )/i.test(lower)) return lower;
    if (/^[aeiou]/i.test(lower)) return `an ${lower}`;
    return `a ${lower}`;
  }

  function describeWetWindow(dayHours) {
    const wetHours = (dayHours || []).filter(
      (h) => (isNum(h.precipMm) && h.precipMm >= 0.2) || (isNum(h.precipProb) && h.precipProb >= 45)
    );
    if (!wetHours.length) return '';
    const buckets = new Set();
    for (const h of wetHours) {
      const hr = Number(String(h.hourLabel || '').slice(0, 2));
      if (!Number.isFinite(hr)) continue;
      if (hr >= 6 && hr < 12) buckets.add('morning');
      else if (hr >= 12 && hr < 18) buckets.add('afternoon');
      else if (hr >= 18) buckets.add('evening');
      else buckets.add('early morning');
    }
    if (buckets.size === 0 || buckets.size >= 3) return 'on and off through the day';
    const order = ['early morning', 'morning', 'afternoon', 'evening'];
    const ordered = order.filter((b) => buckets.has(b));
    if (ordered.length === 1) {
      return ordered[0] === 'early morning' ? 'early in the morning' : `in the ${ordered[0]}`;
    }
    return `in the ${ordered[0]} and ${ordered[1]}`;
  }

  function buildDayBriefing({ hero, consensus, station, minutely15, unit, todayDate }) {
    if (!hero || !consensus) return null;

    const u = unit === 'f' ? 'f' : 'c';
    const day = hero.daySummary || null;
    const cNow = consensus.now || {};
    const hourly = Array.isArray(consensus.hourly) ? consensus.hourly : [];

    let dayHours = [];
    if (hero.isToday) {
      const curTime = String(cNow.time || '');
      const curFloor = curTime ? `${curTime.slice(0, 13)}:00` : '';
      dayHours = hourly.filter((h) => h.date === hero.date && (!curFloor || h.time >= curFloor));
      if (!dayHours.length) {
        const start = Math.max(0, cNow.hourIndex || 0);
        dayHours = hourly.slice(start, start + 18);
      }
    } else if (hero.date) {
      dayHours = hourly.filter((h) => h.date === hero.date);
    }

    const advice = buildLayeringAdvice({ hero, consensus, station, unit: u });
    const trail = getTrailViewRows(consensus, {
      selectedDate: hero.date,
      isToday: hero.isToday,
      modelId: 'consensus',
    });

    const loC = isNum(hero.loTempC) ? hero.loTempC : null;
    const hiC = isNum(hero.hiTempC) ? hero.hiTempC : null;
    const swingC = isNum(hiC) && isNum(loC) ? Math.max(0, round1(hiC - loC)) : 0;

    const feelsVals = [
      hero.isToday ? hero.feelsLikeC : null,
      ...dayHours.map((h) => h.feelsLikeC),
    ].filter(isNum);
    const minFeelsC = feelsVals.length ? Math.min(...feelsVals) : loC;
    const maxFeelsC = feelsVals.length ? Math.max(...feelsVals) : hiC;
    const effectiveColdC = [loC, minFeelsC].filter(isNum).length
      ? Math.min(...[loC, minFeelsC].filter(isNum))
      : 15;
    const dewC = hero.isToday ? (station?.dewPointC ?? cNow.dewPointC ?? null) : null;

    const probCandidates = [hero.precipProb, day?.precipProb, ...dayHours.map((h) => h.precipProb)].filter(isNum);
    const precipProb = probCandidates.length ? Math.max(...probCandidates) : 0;
    const precipMm = isNum(day?.precipMm) ? day.precipMm : isNum(hero.precipMm) ? hero.precipMm : 0;

    const codes = [
      day?.weatherCode,
      hero.isToday ? cNow.weatherCode : null,
      ...dayHours.map((h) => h.weatherCode),
    ].filter(isNum);
    const isSnow = codes.some((c) => SNOW_CODES.has(c)) || (precipProb >= 40 && isNum(loC) && loC <= 1);
    const isStorm = codes.some((c) => c === 95 || c === 96 || c === 99);

    const soonWet = hero.isToday && Array.isArray(minutely15)
      ? minutely15.find((s) => isNum(s.precipMm) && s.precipMm >= 0.05)
      : null;
    const wetWindow = describeWetWindow(dayHours);

    const windCandidates = [
      day?.windMaxKmh,
      hero.isToday ? station?.windKmh : null,
      hero.isToday ? cNow.windKmh : null,
      ...dayHours.map((h) => h.windKmh),
    ].filter(isNum);
    const peakWindKmh = windCandidates.length ? Math.max(...windCandidates) : 0;

    const gustCandidates = [
      day?.windGustsMaxKmh,
      hero.isToday ? station?.windGustsKmh : null,
      hero.isToday ? cNow.windGustsKmh : null,
      ...dayHours.map((h) => h.windGustsKmh),
    ].filter(isNum);
    const peakGustKmh = gustCandidates.length ? Math.max(...gustCandidates) : 0;

    let peakGustHour = '';
    let bestHourGust = 0;
    for (const h of dayHours) {
      const g = isNum(h.windGustsKmh) ? h.windGustsKmh : isNum(h.windKmh) ? h.windKmh : 0;
      if (g > bestHourGust) {
        bestHourGust = g;
        peakGustHour = h.hourLabel || '';
      }
    }

    const windDirDeg =
      day?.windDirectionDeg ??
      (hero.isToday ? cNow.windDirectionDeg : null) ??
      trail.summary?.dominantDirDeg ??
      null;
    const windDir = windCompassLabel(windDirDeg);
    const dirPhrase = windDir ? ` from the ${windDir}` : '';
    const peakTimePhrase = peakGustHour && bestHourGust >= 35 ? `, strongest around ${peakGustHour}` : '';

    const uvMax = Math.max(hero.airQuality?.uvIndex || 0, day?.uvIndexMax || 0);
    const elevM = isNum(consensus.elevationM) ? consensus.elevationM : null;
    const fzMin = isNum(day?.freezingLevelMinM)
      ? day.freezingLevelMinM
      : isNum(trail.summary?.freezingMinM)
        ? trail.summary.freezingMinM
        : null;
    const bestClear =
      trail.summary?.bestClearSlot && trail.summary.bestClearSlot.date === hero.date
        ? trail.summary.bestClearSlot
        : null;
    const wideGustSpread =
      isNum(day?.windGustsPeakModelKmh) &&
      isNum(day?.windGustsMinModelKmh) &&
      day.windGustsPeakModelKmh - day.windGustsMinModelKmh >= 25;

    // 1. Concise headline
    const wet = precipProb >= 45 || precipMm >= 1.5;
    const lightRain = !wet && (precipProb >= 25 || precipMm >= 0.4);
    const gale = peakGustKmh >= 65 || peakWindKmh >= 45;
    const gusty = !gale && (peakGustKmh >= 45 || peakWindKmh >= 32);
    const breezy = !gale && !gusty && (peakGustKmh >= 28 || peakWindKmh >= 22);
    const humid = isNum(dewC) && dewC >= 21 && isNum(hiC) && hiC >= 26;

    let tempWord = 'Mild';
    if (swingC >= 12 && isNum(loC) && loC <= 6 && isNum(hiC) && hiC >= 17) {
      tempWord = 'Cold morning, mild afternoon';
    } else if (isNum(hiC) && hiC <= 3) {
      tempWord = 'Freezing';
    } else if (isNum(hiC) && hiC <= 10) {
      tempWord = 'Cold';
    } else if (isNum(hiC) && hiC <= 16) {
      tempWord = 'Cool';
    } else if (isNum(hiC) && hiC <= 23) {
      tempWord = 'Mild';
    } else if (isNum(hiC) && hiC <= 29) {
      tempWord = humid ? 'Warm and humid' : 'Warm';
    } else if (isNum(hiC)) {
      tempWord = humid ? 'Hot and humid' : 'Hot';
    }

    let skyWindSummary = '';
    if (isStorm) {
      skyWindSummary = gale ? 'with storms and gale gusts' : 'with thunderstorm risk';
    } else if (isSnow) {
      skyWindSummary = gale ? 'with snow and gale gusts' : gusty ? 'with snow and strong gusts' : 'with snow showers';
    } else if (wet) {
      const rainLabel = precipMm >= 5 ? 'steady rain' : 'showers';
      if (gale) skyWindSummary = `with ${rainLabel} and gale gusts`;
      else if (gusty) skyWindSummary = `with ${rainLabel} and strong gusts`;
      else if (breezy) skyWindSummary = `with ${rainLabel} and breezy winds`;
      else skyWindSummary = `with ${rainLabel} and light winds`;
    } else if (lightRain) {
      if (gale) skyWindSummary = 'with gale gusts and a shower risk';
      else if (gusty) skyWindSummary = 'with strong gusts and passing showers';
      else skyWindSummary = 'with a slight shower risk';
    } else if (gale) {
      skyWindSummary = 'and dry, with gale-force gusts';
    } else if (gusty) {
      skyWindSummary = 'and dry, with strong gusts';
    } else if (breezy) {
      skyWindSummary = 'and mostly dry, with a steady breeze';
    } else {
      skyWindSummary = 'and mostly dry with light winds';
    }
    const headline =
      (tempWord.includes(',') || tempWord.includes(' and ')) && skyWindSummary.startsWith('and ')
        ? `${tempWord}, ${skyWindSummary.slice(4)}`
        : `${tempWord} ${skyWindSummary}`;

    // 2. What to expect (Temperature + Rain + Wind + key trail cue)
    const expectSentences = [];
    const dayLead = hero.isToday ? 'Today' : formatDatePillLabel(hero.date, todayDate);

    if (isNum(loC) && isNum(hiC)) {
      let tempSentence = '';
      if (swingC >= 12) {
        const swingDisp = u === 'f' ? `${Math.round(swingC * 1.8)}°F` : `${Math.round(swingC)}°C`;
        tempSentence = `${dayLead} brings a ${swingDisp} temperature swing from ${formatTemp(loC, u, 0)} early to ${formatTemp(hiC, u, 0)} by afternoon`;
      } else {
        tempSentence = `${dayLead} ranges from ${formatTemp(loC, u, 0)} to ${formatTemp(hiC, u, 0)}`;
      }
      if (isNum(minFeelsC) && minFeelsC <= loC - 3) {
        tempSentence += `, feeling closer to ${formatTemp(minFeelsC, u, 0)} in the wind`;
      } else if (humid && isNum(maxFeelsC) && maxFeelsC >= hiC + 2) {
        tempSentence += `, feeling closer to ${formatTemp(maxFeelsC, u, 0)} in the humidity`;
      }
      if (isNum(fzMin) && fzMin <= 1500 && (!isNum(elevM) || fzMin <= elevM + 1000)) {
        tempSentence += `, with the 0°C level dropping near ${Math.round(fzMin / 50) * 50}m`;
      }
      expectSentences.push(`${tempSentence}.`);
    }

    let rainClause = '';
    if (isStorm) {
      rainClause = `Thunderstorms are possible${wetWindow ? ` ${wetWindow}` : ''} (${precipProb}%${precipMm >= 0.5 ? `, around ${precipMm} mm` : ''})`;
    } else if (isSnow) {
      rainClause = `Snow or sleet is possible${wetWindow ? ` ${wetWindow}` : ''} (${precipProb}%${precipMm >= 0.5 ? `, around ${precipMm} mm` : ''})`;
    } else if (soonWet) {
      rainClause = `Rain looks set to start around ${soonWet.label} (${precipProb}% chance, ~${precipMm} mm today)`;
    } else if (wet) {
      const typeWord = precipMm >= 5 ? 'Steady rain is likely' : 'Showers are likely';
      const mmPart = precipMm >= 0.3 ? `, around ${precipMm} mm` : '';
      rainClause = `${typeWord}${wetWindow ? ` ${wetWindow}` : ' on and off'} (${precipProb}%${mmPart})`;
    } else if (lightRain) {
      const mmPart = precipMm >= 0.3 ? `, around ${precipMm} mm` : '';
      rainClause = `Mostly dry with a chance of light showers${wetWindow ? ` ${wetWindow}` : ''} (${precipProb}%${mmPart})`;
    } else {
      rainClause = 'Expect mostly dry conditions';
    }

    let windClause = '';
    if (peakGustKmh >= 70) {
      windClause = `, with gale-force gusts up to ${formatWind(peakGustKmh, u)}${dirPhrase}${peakTimePhrase} that can make exposed trails tough`;
    } else if (peakGustKmh >= 50) {
      windClause = `, with strong gusts up to ${formatWind(peakGustKmh, u)}${dirPhrase}${peakTimePhrase}`;
    } else if (peakGustKmh >= 30 || peakWindKmh >= 24) {
      const spd = Math.max(peakGustKmh, peakWindKmh);
      windClause = `, with breezy gusts up to ${formatWind(spd, u)}${dirPhrase}${peakTimePhrase}`;
    } else if (peakGustKmh > 0) {
      windClause = `, while winds stay light (gusts up to ${formatWind(peakGustKmh, u)}${dirPhrase})`;
    } else {
      windClause = ', with light winds';
    }
    expectSentences.push(`${rainClause}${windClause}.`);

    if (wideGustSpread) {
      expectSentences.push(
        `Models disagree on peak wind strength (some show up to ${formatWind(day.windGustsPeakModelKmh, u)}), so leave a margin on exposed ridges.`
      );
    } else if (hero.confidence === 'low') {
      expectSentences.push('Weather models are split on the timing and temperatures, so recheck before heading out.');
    } else if (bestClear && (wet || lightRain || (cNow.cloudCoverPct ?? 0) >= 60)) {
      expectSentences.push(`Low clouds look clearest around ${bestClear.hourLabel} (${bestClear.cloudPct}% low cloud).`);
    }

    // 3. How to prepare (Layers + practical gear in natural English)
    const prepareSentences = [];
    const baseLayer = advice.layers.find((l) => l.slot === 'Base');
    const midLayer = advice.layers.find((l) => l.slot === 'Mid');
    const shellLayer = advice.layers.find((l) => l.slot === 'Shell');

    if (baseLayer && midLayer && shellLayer) {
      prepareSentences.push(
        `Wear ${withArticle(baseLayer.item)}, layer ${withArticle(midLayer.item)}, and keep ${withArticle(shellLayer.item)} ready.`
      );
    } else if (baseLayer && midLayer) {
      prepareSentences.push(
        `Go with ${withArticle(baseLayer.item)} and ${withArticle(midLayer.item)}.`
      );
    } else if (baseLayer && shellLayer) {
      prepareSentences.push(
        `Go with ${withArticle(baseLayer.item)} and pack ${withArticle(shellLayer.item)}.`
      );
    } else if (baseLayer) {
      prepareSentences.push(`Keep it comfortable in ${withArticle(baseLayer.item)}.`);
    }

    const extras = [];
    if (effectiveColdC <= 0) {
      extras.push('a beanie', 'warm gloves', 'thermal socks');
    } else if (effectiveColdC <= 5) {
      extras.push('a beanie', 'light gloves');
    }
    if (wet && precipMm >= 5) extras.push('waterproof footwear');
    const uvRounded = Math.round(uvMax);
    if (uvRounded >= 8) extras.push(`SPF 50 with sunglasses (UV ${uvRounded})`);
    else if (uvRounded >= 6) extras.push(`sunglasses with sunscreen (UV ${uvRounded})`);
    if (humid) extras.push('quick-dry fabrics');
    if (isNum(elevM) && elevM >= 2500) extras.push(`extra water for ${elevM}m altitude`);

    if (extras.length) {
      prepareSentences.push(`Bring ${joinNaturalList(extras)}.`);
    }

    return {
      dayLabel: hero.isToday ? 'Today' : formatDatePillLabel(hero.date, todayDate),
      badge: advice.badge || 'Daily summary',
      headline,
      expectText: expectSentences.join(' '),
      prepareText: prepareSentences.join(' '),
      tone: gale ? 'gale' : wet || isSnow || isStorm ? 'wet' : gusty ? 'wind' : 'calm',
    };
  }

  // Open-Meteo returns a single object for 1 coordinate pair and an array for
  // 2+ comma-separated coordinates. Normalize both into compact compare rows.
  function parseCompareBatchResponse(rawJson, cities, nowMs) {
    if (!rawJson || !Array.isArray(cities) || !cities.length) return [];
    const items = Array.isArray(rawJson) ? rawJson : [rawJson];
    const fetchedAt = isNum(nowMs) ? nowMs : Date.now();
    const out = [];
    const count = Math.min(items.length, cities.length);
    for (let i = 0; i < count; i++) {
      const item = items[i];
      const city = cities[i];
      if (!item || typeof item !== 'object' || !city) continue;
      const cur = flattenCurrent(item.current);
      const daily = item.daily || {};
      const hiArr = pickSeries(daily, 'temperature_2m_max', 'best_match');
      const loArr = pickSeries(daily, 'temperature_2m_min', 'best_match');
      const probArr = pickSeries(daily, 'precipitation_probability_max', 'best_match');
      const codeArr = pickSeries(daily, 'weather_code', 'best_match');

      const hiTempC = hiArr && isNum(hiArr[0]) ? round1(hiArr[0]) : null;
      const loTempC = loArr && isNum(loArr[0]) ? round1(loArr[0]) : null;
      const tempC = isNum(cur.temperature_2m) ? round1(cur.temperature_2m) : hiTempC;
      const precipProb = probArr && isNum(probArr[0]) ? Math.round(probArr[0]) : 0;
      const weatherCode = isNum(cur.weather_code)
        ? cur.weather_code
        : codeArr && isNum(codeArr[0])
          ? codeArr[0]
          : 0;
      const isDay = cur.is_day !== undefined && cur.is_day !== null ? Boolean(cur.is_day) : true;
      if (!isNum(tempC) && !isNum(hiTempC) && !isNum(loTempC)) continue;

      out.push({
        city,
        fetchedAt,
        timezone: item.timezone || city.tz || 'UTC',
        tempC,
        hiTempC,
        loTempC,
        precipProb,
        weatherCode,
        isDay,
      });
    }
    return out;
  }

  // Verified public Windguru spot IDs (widget-fcst-iframe.php returns live GFS/ICON/WG tables).
  // Multi-spot groups (Torres del Paine W Trek, El Chaltén / Fitz Roy) expose trailhead pills.
  const WINDGURU_SPOTS = [
    { id: 542246, name: 'Torres del Paine Park', shortName: 'Park HQ', lat: -51.0389, lon: -73.1244, group: 'torres-del-paine' },
    { id: 616450, name: 'Base Torres (864m)', shortName: 'Base Torres', lat: -50.9428, lon: -72.949, group: 'torres-del-paine' },
    { id: 580148, name: 'Paine Grande', shortName: 'Paine Grande', lat: -51.0736, lon: -73.0919, group: 'torres-del-paine' },
    { id: 439182, name: 'Grey Glacier', shortName: 'Grey Glacier', lat: -51.0033, lon: -73.2378, group: 'torres-del-paine' },
    { id: 367458, name: 'Las Torres Sector', shortName: 'Las Torres', lat: -50.9659, lon: -72.8496, group: 'torres-del-paine' },
    { id: 67276, name: 'El Chaltén', shortName: 'El Chaltén', lat: -49.3299, lon: -72.886, group: 'el-chalten' },
    { id: 301750, name: 'Cerro Fitz Roy', shortName: 'Fitz Roy', lat: -49.2713, lon: -73.0432, group: 'el-chalten' },
    { id: 41544, name: 'Puerto Natales', shortName: 'Puerto Natales', lat: -51.7299, lon: -72.506, group: null },
    { id: 46051, name: 'Punta Arenas', shortName: 'Punta Arenas', lat: -53.1628, lon: -70.9092, group: null },
    { id: 95347, name: 'El Calafate', shortName: 'El Calafate', lat: -50.3407, lon: -72.2768, group: null },
    { id: 26950, name: 'Ushuaia', shortName: 'Ushuaia', lat: -54.8108, lon: -68.3159, group: null },
    { id: 101628, name: 'Buenos Aires', shortName: 'Buenos Aires', lat: -34.6131, lon: -58.3772, group: null },
    { id: 1586, name: 'Santiago', shortName: 'Santiago', lat: -33.4569, lon: -70.6483, group: null },
    { id: 243840, name: 'San Pedro de Atacama', shortName: 'Atacama', lat: -22.9111, lon: -68.2011, group: null },
    { id: 65733, name: 'Salar de Uyuni', shortName: 'Uyuni', lat: -20.4597, lon: -66.825, group: null },
    { id: 206795, name: 'Cusco', shortName: 'Cusco', lat: -13.5319, lon: -71.967, group: null },
    { id: 386589, name: 'Lima', shortName: 'Lima', lat: -12.0432, lon: -77.0282, group: null },
    { id: 209660, name: 'Mexico City', shortName: 'Mexico City', lat: 19.4285, lon: -99.1277, group: null },
    { id: 91, name: 'Cape Town', shortName: 'Cape Town', lat: -33.9258, lon: 18.4232, group: null },
    { id: 77408, name: 'New York', shortName: 'New York', lat: 40.713, lon: -73.9934, group: null },
    { id: 312, name: 'Singapore', shortName: 'Singapore', lat: 1.3521, lon: 103.8198, group: null },
  ];

  const WINDY_OVERLAYS = new Set(['gust', 'wind', 'rain', 'clouds', 'temp']);
  const WINDY_PRODUCTS = new Set(['ecmwf', 'gfs', 'icon']);
  const WINDGURU_MODELS = new Set([3, 100, 43, 59]);

  function isValidLatLon(lat, lon) {
    return isNum(lat) && isNum(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
  }

  function findWindguruSpotsForCity(city) {
    if (!city || !isValidLatLon(city.lat, city.lon)) return [];
    let nearest = null;
    let bestKm = Infinity;
    for (const spot of WINDGURU_SPOTS) {
      const km = haversineKm(city.lat, city.lon, spot.lat, spot.lon);
      if (km < bestKm) {
        bestKm = km;
        nearest = spot;
      }
    }
    if (!nearest || bestKm > 65) return [];
    if (nearest.group) {
      const grouped = WINDGURU_SPOTS.filter((s) => s.group === nearest.group);
      return [nearest, ...grouped.filter((s) => s.id !== nearest.id)];
    }
    return [nearest];
  }

  function buildWindyEmbedUrl({ lat, lon, overlay, product, unit }) {
    if (!isValidLatLon(lat, lon)) return '';
    const ov = WINDY_OVERLAYS.has(overlay) ? overlay : 'gust';
    const prod = WINDY_PRODUCTS.has(product) ? product : 'ecmwf';
    const isF = unit === 'f';
    const latStr = Number(lat).toFixed(3);
    const lonStr = Number(lon).toFixed(3);
    const params = new URLSearchParams({
      type: 'map',
      location: 'coordinates',
      metricRain: isF ? 'in' : 'mm',
      metricTemp: isF ? '°F' : '°C',
      metricWind: isF ? 'mph' : 'km/h',
      zoom: '9',
      overlay: ov,
      product: prod,
      level: 'surface',
      lat: latStr,
      lon: lonStr,
      detailLat: latStr,
      detailLon: lonStr,
      marker: 'true',
      detail: 'true',
    });
    return `https://embed.windy.com/embed.html?${params.toString()}`;
  }

  // Meteoblue coordinate widgets require signed N/E format (e.g. -51.039N-73.124E).
  function buildMeteoblueCoordSlug(lat, lon) {
    if (!isValidLatLon(lat, lon)) return '';
    return `${Number(lat).toFixed(3)}N${Number(lon).toFixed(3)}E`;
  }

  function buildMeteoblueEmbedUrl({ lat, lon, view, unit }) {
    const slug = buildMeteoblueCoordSlug(lat, lon);
    if (!slug) return '';
    const mode = view === 'daily' ? 'daily' : 'three';
    const isF = unit === 'f';
    if (mode === 'daily') {
      const params = new URLSearchParams({
        geoloc: 'fixed',
        days: '7',
        tempunit: isF ? 'FAHRENHEIT' : 'CELSIUS',
        windunit: isF ? 'MILE_PER_HOUR' : 'KILOMETER_PER_HOUR',
        precipunit: isF ? 'INCH' : 'MILLIMETER',
        coloured: 'coloured',
        pictoicon: '1',
        maxtemperature: '1',
        mintemperature: '1',
        windspeed: '1',
        windgust: '1',
        winddirection: '1',
        uv: '1',
        humidity: '0',
        precipitation: '1',
        precipitationprobability: '1',
        spot: '1',
        pressure: '0',
        layout: 'dark',
      });
      return `https://www.meteoblue.com/en/weather/widget/daily/${slug}?${params.toString()}`;
    }
    const params = new URLSearchParams({
      geoloc: 'fixed',
      nocurrent: '0',
      noforecast: '0',
      days: '4',
      tempunit: isF ? 'FAHRENHEIT' : 'CELSIUS',
      windunit: isF ? 'MILE_PER_HOUR' : 'KILOMETER_PER_HOUR',
      layout: 'dark',
    });
    return `https://www.meteoblue.com/en/weather/widget/three/${slug}?${params.toString()}`;
  }

  function buildWindguruEmbedUrl({ spotId, modelId, unit }) {
    const sid = Number(spotId);
    if (!Number.isInteger(sid) || sid <= 0) return '';
    const mid = WINDGURU_MODELS.has(Number(modelId)) ? Number(modelId) : 3;
    const isF = unit === 'f';
    const params = new URLSearchParams({
      s: String(sid),
      m: String(mid),
      uid: `wg_${sid}_${mid}`,
      wj: isF ? 'mph' : 'kmh',
      tj: isF ? 'f' : 'c',
      p: 'WINDSPD,GUST,SMER,TMPE,FLHGT,CDC,APCP1s',
    });
    return `https://www.windguru.cz/widget-fcst-iframe.php?${params.toString()}`;
  }

  function buildProviderDeepLinks({ lat, lon, spotId }) {
    if (!isValidLatLon(lat, lon)) {
      return { windy: '', meteoblue: '', windguru: '' };
    }
    const latStr = Number(lat).toFixed(3);
    const lonStr = Number(lon).toFixed(3);
    const slug = buildMeteoblueCoordSlug(lat, lon);
    const sid = Number(spotId);
    const windguru =
      Number.isInteger(sid) && sid > 0
        ? `https://www.windguru.cz/${sid}`
        : `https://www.windguru.cz/map/?lat=${latStr}&lon=${lonStr}&zoom=9`;
    return {
      windy: `https://www.windy.com/${latStr}/${lonStr}?gust,${latStr},${lonStr},9`,
      meteoblue: `https://www.meteoblue.com/en/weather/week/${slug}`,
      windguru,
    };
  }

  return {
    MAX_CITIES,
    MODEL_DEFS,
    TRAIL_MODEL_IDS,
    WINDGURU_SPOTS,
    describeWmoCode,
    haversineKm,
    isInSingaporeBox,
    isInUsRoughBox,
    computeApparentTempC,
    getLocalParts,
    getLocalDateIso,
    formatLocalClock,
    formatLocalTimeOnly,
    formatDatePillLabel,
    cToF,
    convertTemp,
    formatTemp,
    formatWind,
    formatWindSpeedNum,
    windCompassLabel,
    circularMeanDeg,
    gustSeverityTone,
    formatRelativeAge,
    dewPointComfort,
    uvCategory,
    aqiCategory,
    detectBestMatchAlias,
    flattenCurrent,
    computeMultiModelConsensus,
    getTrailViewRows,
    parseMinutely15,
    parseCompareBatchResponse,
    parseNeaSingapore,
    parseNwsObservation,
    parseNwsAlerts,
    buildHeroView,
    buildLayeringAdvice,
    buildDayBriefing,
    findWindguruSpotsForCity,
    buildWindyEmbedUrl,
    buildMeteoblueCoordSlug,
    buildMeteoblueEmbedUrl,
    buildWindguruEmbedUrl,
    buildProviderDeepLinks,
    sanitizeCityName,
    sanitizeDateRange,
    extractCitiesFromCityFlowPayload,
    mergeCityLists,
    syncTripCities,
    encodeShareParams,
    decodeShareParams,
  };
});
