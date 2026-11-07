const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const port = Number(process.env.PORT || 8765);
const pages = new Set(['dashboard.html', 'month-focus-preview.html', 'trend-preview.html']);
const scheduleFile = path.join(root, 'schedule-overrides.json');
const marketEventFile = path.join(root, 'market-events.json');
const productIds = new Set(Array.from({ length: 13 }, (_, i) => String(i + 1)));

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
function validOptions(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
  const keys = ['targetLaunch', 'moldMin', 'moldMax', 'shipWindow', 'arrivalBuffer', 'salesStart', 'salesEnd'];
  const allowed = new Set([...keys, 'supplyRoute']);
  if (keys.some(k => !(k in o)) || Object.keys(o).some(k => !allowed.has(k))) return false;
  if (o.supplyRoute !== undefined && !['stock', 'mold', 'reorder'].includes(o.supplyRoute)) return false;
  if (![o.targetLaunch, o.salesStart, o.salesEnd].every(validDate)) return false;
  if (o.targetLaunch > o.salesStart || o.salesStart > o.salesEnd) return false;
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

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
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
      if (req.method === 'PUT' && !validOptions(payload.options)) return json(res, 400, { error: 'Invalid schedule options' });
      const schedules = { ...scheduleState.schedules };
      if (req.method === 'PUT') schedules[id] = payload.options;
      else delete schedules[id];
      const next = { revision: scheduleState.revision + 1, schedules };
      try { persist(next); } catch (error) { console.error(error); return json(res, 500, { error: 'Unable to save schedule' }); }
      json(res, 200, next);
    });
    return;
  }
  const page = url.pathname === '/' ? 'dashboard.html' : url.pathname.slice(1);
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
}).listen(port, '0.0.0.0', () => {
  console.log(`Dashboard available at http://0.0.0.0:${port}/`);
});
