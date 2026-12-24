const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = __dirname;
const port = Number(process.env.PORT || 8765);
if (port === 8769) require('./shipping-local-preview.cjs')(root);
const pages = new Set(['dashboard.html', 'shipping-sku.html', 'month-focus-preview.html', 'trend-preview.html', 'focus-expand-preview.html', 'weather-forecast-preview.html']);
const scheduleFile = path.join(root, 'schedule-overrides.json');
const marketEventFile = path.join(root, 'market-events.json');
const trendFile = path.join(root, 'trend-data.json');
const previewCandidateSpecs = require('./preview-candidate-plans.js');
const previewAnchors = new Map(previewCandidateSpecs.map(({ id, anchor }) => [String(id), anchor]));
const productIds = new Set([...Array.from({ length: 13 }, (_, i) => String(i + 1)), ...previewAnchors.keys()]);
const categoryIds = new Set(['snorkel', 'swim', 'heat', 'pumpkin', 'snow', 'ski', 'vacuum']);

function readSchedules() {
  try {
    const saved = JSON.parse(fs.readFileSync(scheduleFile, 'utf8'));
    if (Number.isInteger(saved.revision) && saved.schedules && typeof saved.schedules === 'object') return saved;
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Unable to read schedule overrides:', error);
  }
  return { revision: 0, schedules: {} };
}
let scheduleState = readSchedules();

function readTrends() {
  try {
    const saved = JSON.parse(fs.readFileSync(trendFile, 'utf8'));
    if (Number.isInteger(saved.revision) && saved.records && typeof saved.records === 'object' && !Array.isArray(saved.records)) return saved;
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Unable to read trend data:', error);
  }
  return { revision: 0, updatedAt: '', records: {} };
}
let trendState = readTrends();

function validTrendRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return false;
  if (record.scope === 'cycle') {
    return categoryIds.has(String(record.id)) && record.metric === 'index' &&
      typeof record.source === 'string' && !!record.source.trim() && record.source.length <= 120 && !/[<>&]/.test(record.source) &&
      Array.isArray(record.values) && record.values.length === 12 &&
      record.values.every(value => Number.isFinite(value) && value >= 0 && value <= 100) &&
      record.values.some(value => value > 0);
  }
  if (record.scope !== 'category' || !Number.isInteger(record.year) || record.year < 2024 || record.year > 2035) return false;
  if (!categoryIds.has(String(record.id))) return false;
  if (!['traffic', 'search', 'sales', 'index'].includes(record.metric) || typeof record.source !== 'string' || !record.source.trim() || record.source.length > 120 || /[<>&]/.test(record.source)) return false;
  if (!Array.isArray(record.points) || record.points.length < 1 || record.points.length > 366) return false;
  const dates = new Set();
  for (const point of record.points) {
    if (!point || !validDate(point.date) || Number(point.date.slice(0, 4)) !== record.year || !Number.isFinite(point.value) || point.value < 0 || point.value > (record.metric === 'index' ? 100 : 1e9) || dates.has(point.date)) return false;
    dates.add(point.date);
  }
  return true;
}
function persistTrends(next) {
  const temp = trendFile + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(next, null, 2) + '\n', 'utf8');
    fs.renameSync(temp, trendFile);
    trendState = next;
  } catch (error) {
    try { fs.unlinkSync(temp); } catch (_) {}
    throw error;
  }
}

function readMarketEvents() {
  const data = JSON.parse(fs.readFileSync(marketEventFile, 'utf8'));
  return { revision: Number.isInteger(data.revision) ? data.revision : 0,
    updatedAt: data.updatedAt || '', events: Array.isArray(data.events) ? data.events : [],
    pending: Array.isArray(data.pending) ? data.pending : [] };
}
function validMarketName(name) {
  return typeof name === 'string' && name.trim() === name && name.length > 0 && name.length <= 32 && !/[<>&"']/.test(name);
}
function validMarketEntries(events, pending) {
  if (!Array.isArray(events) || !Array.isArray(pending) || events.length > 80 || pending.length > 80) return false;
  const eventKeys = new Set();
  for (const item of events) {
    if (!item || typeof item !== 'object' || item.status !== 'confirmed' || !validMarketName(item.name) || !['holiday', 'retail', 'platform', 'season'].includes(item.type)) return false;
    if (typeof item.source !== 'string' || item.source.length > 300 || !/^https:\/\/[^\s]+$/.test(item.source)) return false;
    const single = validDate(item.date), range = validDate(item.start) && validDate(item.end) && item.start <= item.end;
    if (single === range || (range && item.start.slice(0, 4) !== item.end.slice(0, 4))) return false;
    const year = (single ? item.date : item.start).slice(0, 4);
    const key = year + '|' + item.type + '|' + item.name;
    if (eventKeys.has(key)) return false;
    eventKeys.add(key);
  }
  const pendingKeys = new Set();
  for (const item of pending) {
    if (!item || typeof item !== 'object' || !Number.isInteger(item.year) || item.year < 2020 || item.year > 2100 || item.type !== 'platform' || !validMarketName(item.name)) return false;
    const key = item.year + '|platform|' + item.name;
    if (pendingKeys.has(key)) return false;
    pendingKeys.add(key);
  }
  return true;
}
function persistMarketEvents(next) {
  const temp = marketEventFile + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(next, null, 2) + '\n', 'utf8');
    fs.renameSync(temp, marketEventFile);
  } catch (error) {
    try { fs.unlinkSync(temp); } catch (_) {}
    throw error;
  }
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}
function validDate(value) {
  if (typeof value !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
function validSeasonalBasis(basis, id, salesStart) {
  if (!basis || typeof basis !== 'object' || Array.isArray(basis)) return false;
  const { anchor, date, source, method, version, from, to, threshold, preheat } = basis;
  const allowed = new Set(['anchor', 'date', 'source', 'method', 'version', 'from', 'to', 'threshold', 'preheat']);
  if (Object.keys(basis).some(key => !allowed.has(key))) return false;
  if (!previewAnchors.has(id) || anchor !== previewAnchors.get(id) || !validDate(date) || date.slice(0, 4) !== salesStart.slice(0, 4)) return false;
  if (!['trend', 'anchor', 'category', 'manual'].includes(method)) return false;
  if (source === 'pending') {
    if (method === 'trend' || version !== undefined || from !== undefined || to !== undefined) return false;
  } else if (typeof source !== 'string' || !/^[a-z0-9-]{1,64}$/.test(source) ||
    typeof version !== 'string' || !/^v[1-9][0-9]{0,8}$/.test(version) || !validDate(from) || !validDate(to) || from > to) return false;
  return method === 'trend'
    ? Number.isInteger(threshold) && threshold >= 15 && threshold <= 40 && [14, 21, 28].includes(preheat)
    : threshold === undefined && preheat === undefined;
}
function validOptions(o, id) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
  const keys = ['targetLaunch', 'moldMin', 'moldMax', 'shipWindow', 'arrivalBuffer', 'salesStart', 'salesEnd'];
  const allowed = new Set([...keys, 'supplyRoute', 'trendVersion', 'seasonalBasis']);
  if (keys.some(k => !(k in o)) || Object.keys(o).some(k => !allowed.has(k))) return false;
  if (o.supplyRoute !== undefined && !['stock', 'mold', 'reorder'].includes(o.supplyRoute)) return false;
  if (o.trendVersion !== undefined && (typeof o.trendVersion !== 'string' || o.trendVersion.length > 512 ||
    !/^(?:v[1-9]\d*|20\d\d-v[1-9]\d*(?:\+20\d\d-v[1-9]\d*)*)$/.test(o.trendVersion))) return false;
  if (![o.targetLaunch, o.salesStart, o.salesEnd].every(validDate)) return false;
  if (o.targetLaunch > o.salesStart || o.salesStart > o.salesEnd) return false;
  if (o.seasonalBasis !== undefined && (o.trendVersion !== undefined || !validSeasonalBasis(o.seasonalBasis, id, o.salesStart))) return false;
  return Number.isInteger(o.moldMin) && o.moldMin >= 30 && o.moldMin <= 120 &&
    Number.isInteger(o.moldMax) && o.moldMax > o.moldMin && o.moldMax <= 150 &&
    Number.isInteger(o.shipWindow) && o.shipWindow >= 0 && o.shipWindow <= 45 &&
    Number.isInteger(o.arrivalBuffer) && o.arrivalBuffer >= 7 && o.arrivalBuffer <= 35;
}
function persist(next) {
  const temp = scheduleFile + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(next, null, 2) + '\n', 'utf8');
    fs.renameSync(temp, scheduleFile);
    scheduleState = next;
  } catch (error) {
    try { fs.unlinkSync(temp); } catch (_) {}
    throw error;
  }
}

const weatherCache = new Map();
const WEATHER_TTL = 10 * 60 * 1000;

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (fs.existsSync(path.join(root, 'shipping-waves.js')) && !['GET','HEAD'].includes(req.method)) return json(res,405,{error:'只读试算'});
  if (url.pathname === '/api/weather' && req.method === 'GET') {
    const lat = url.searchParams.get('lat'), lon = url.searchParams.get('lon');
    const tz = url.searchParams.get('tz') || 'America/New_York';
    if (!lat || !lon || Number.isNaN(Number(lat)) || Number.isNaN(Number(lon))) return json(res, 400, { error: 'Invalid coords' });
    const key = lat + ',' + lon + ',' + tz;
    const hit = weatherCache.get(key);
    if (hit && Date.now() - hit.t < WEATHER_TTL) return json(res, 200, hit.data);
    try {
      const ac = new AbortController();
      const tm = setTimeout(() => ac.abort(), 8000);
      const apiRes = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon + '&current_weather=true&daily=temperature_2m_max,temperature_2m_min,snowfall_sum&forecast_days=16&temperature_unit=celsius&windspeed_unit=kmh&timezone=' + encodeURIComponent(tz), { signal: ac.signal });
      clearTimeout(tm);
      const data = await apiRes.json();
      weatherCache.set(key, { t: Date.now(), data });
      return json(res, 200, data);
    } catch (error) {
      console.error('Weather upstream failed:', error.message);
      return json(res, 502, { error: 'Weather upstream unavailable' });
    }
  }
  if (url.pathname === '/api/trends' && req.method === 'GET') return json(res, 200, trendState);
  if (url.pathname === '/api/trends' && req.method === 'PUT') {
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 524288) req.destroy(); });
    req.on('end', () => {
      let payload;
      try { payload = JSON.parse(body); } catch (_) { return json(res, 400, { error: 'Invalid trend JSON' }); }
      if (!payload || typeof payload !== 'object') return json(res, 400, { error: 'Invalid trend JSON' });
      if (payload.baseRevision !== trendState.revision) return json(res, 409, { error: 'Trend data changed in another browser', ...trendState });
      if (!Array.isArray(payload.records) || !payload.records.length || payload.records.length > 40 || payload.records.some(record => !validTrendRecord(record))) return json(res, 400, { error: 'Invalid trend records' });
      const records = { ...trendState.records };
      const keys = new Set();
      for (const input of payload.records) {
        const key = input.scope === 'cycle' ? 'cycle:' + input.id : input.scope + ':' + input.id + ':' + input.year;
        if (keys.has(key)) return json(res, 400, { error: 'Duplicate trend record' });
        keys.add(key);
        const previous = records[key];
        const current = input.scope === 'cycle'
          ? { scope: 'cycle', id: String(input.id), metric: 'index', source: input.source.trim(), values: input.values.slice(), updatedAt: new Date().toISOString(), version: (previous?.version || 0) + 1 }
          : { scope: input.scope, id: String(input.id), year: input.year, metric: input.metric,
            source: input.source.trim(), points: [...input.points].sort((a, b) => a.date.localeCompare(b.date)), updatedAt: new Date().toISOString(), version: (previous?.version || 0) + 1 };
        current.history = previous ? [{ metric: previous.metric, source: previous.source, points: previous.points, values: previous.values,
          updatedAt: previous.updatedAt, version: previous.version }, ...(previous.history || [])].slice(0, 4) : [];
        records[key] = current;
      }
      const next = { revision: trendState.revision + 1, updatedAt: new Date().toISOString(), records };
      try { persistTrends(next); } catch (error) { console.error(error); return json(res, 500, { error: 'Unable to save trends' }); }
      return json(res, 200, next);
    });
    return;
  }
  if (url.pathname === '/api/market-events' && req.method === 'GET') {
    try { return json(res, 200, readMarketEvents()); }
    catch (error) { console.error('Unable to read market events:', error); return json(res, 500, { error: 'Unable to read market events' }); }
  }
  if (url.pathname === '/api/market-events' && req.method === 'PUT') {
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 32768) req.destroy(); });
    req.on('end', () => {
      let payload, current;
      try { payload = JSON.parse(body); current = readMarketEvents(); }
      catch (_) { return json(res, 400, { error: 'Invalid market events JSON' }); }
      if (payload.baseRevision !== current.revision) return json(res, 409, { error: 'Market events changed in another browser', ...current });
      if (!validMarketEntries(payload.events, payload.pending)) return json(res, 400, { error: 'Invalid market event entries' });
      const confirmed = new Set(payload.events.map(e => (e.date || e.start).slice(0, 4) + '|' + e.type + '|' + e.name));
      const next = { revision: current.revision + 1, updatedAt: new Date().toISOString().slice(0, 10),
        events: payload.events, pending: payload.pending.filter(e => !confirmed.has(e.year + '|platform|' + e.name)) };
      try { persistMarketEvents(next); }
      catch (error) { console.error('Unable to save market events:', error); return json(res, 500, { error: 'Unable to save market events' }); }
      json(res, 200, next);
    });
    return;
  }
  if (url.pathname === '/api/schedules' && req.method === 'GET') {
    json(res, 200, scheduleState);
    return;
  }
  const scheduleMatch = /^\/api\/schedules\/(\d+)$/.exec(url.pathname);
  if (scheduleMatch && (req.method === 'PUT' || req.method === 'DELETE')) {
    const id = scheduleMatch[1];
    if (!productIds.has(id)) return json(res, 404, { error: 'Unknown product' });
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 4096) req.destroy();
    });
    req.on('end', () => {
      let payload;
      try { payload = JSON.parse(body); } catch (_) { return json(res, 400, { error: 'Invalid JSON' }); }
      if (!Number.isInteger(payload.baseRevision) || payload.baseRevision !== scheduleState.revision) return json(res, 409, { error: 'Schedule changed in another browser', ...scheduleState });
      if (req.method === 'PUT' && !validOptions(payload.options, id)) return json(res, 400, { error: 'Invalid schedule options' });
      const schedules = { ...scheduleState.schedules };
      if (req.method === 'PUT') schedules[id] = payload.options;
      else delete schedules[id];
      const next = { revision: scheduleState.revision + 1, schedules };
      try { persist(next); } catch (error) { console.error(error); return json(res, 500, { error: 'Unable to save schedule' }); }
      json(res, 200, next);
    });
    return;
  }
  if (url.pathname === '/dashboard.html' && url.searchParams.get('panel') === 'water-fulfillment') {
    const categoryFile=fs.readFileSync(path.join(root,'category-taxonomy.js'),'utf8');
    const groups=vm.runInNewContext(categoryFile+'\ncategoryTaxonomy');
    const localPanel = path.join(root, 'shipping-local.html');
    const file = fs.existsSync(localPanel) ? localPanel : path.join(root, 'shipping-demo.html');
    fs.readFile(file, 'utf8', (error, html) => {
      if (error) return json(res, 404, { error: '试算预览文件不可用' });
      const panel = html
        .replace(/(const browseCatalog=\{"groups":).*?(,"weeks":)/,(_,before,after)=>before+JSON.stringify(groups)+after)
        .replace('src="/chart.js"', 'src="/chart.umd.js"')
        .replace('</style><main>', 'header{display:none}body{background:transparent}main{padding:0}#sharedRoutes .two-tracks section{padding:0;margin:0;border:0;background:transparent}#sharedRoutes .season-titles{margin:0}</style><link rel="stylesheet" href="/category-filter.css"><main>');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(panel);
    });
    return;
  }
  const page = url.pathname === '/' ? 'dashboard.html' : url.pathname.slice(1);
  if (page === 'category-filter.css') {
    res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(fs.readFileSync(path.join(root, page)));
    return;
  }
  if (['weekly-trends.js','weekly-references.js','shipping-waves.js','shipping-sku-app.js','shipping-sku-demo.js'].includes(page) || page === 'preview-candidate-plans.js' || page === 'category-filter.js' || page === 'category-taxonomy.js' || page === 'trend-manager.js' || page === 'trend-xlsx.js' || page === 'vendor/jszip.min.js' || page === 'chart.umd.js') {
    fs.readFile(path.join(root, page), (error, data) => {
      if (error) return json(res, 500, { error: 'Unable to read script file' });
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(data);
    });
    return;
  }
  if (page === 'favicon.svg') {
    fs.readFile(path.join(root, page), (error, data) => {
      if (error) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
    return;
  }
  if (!pages.has(page)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const file = path.join(root, page);
  fs.readFile(file, (error, data) => {
    if (error) {
      res.writeHead(500);
      res.end('Unable to read page');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(port, '127.0.0.1', () => {
  console.log(`Dashboard available at http://127.0.0.1:${port}/`);
});
