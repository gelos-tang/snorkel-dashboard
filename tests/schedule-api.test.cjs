const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

async function freePort() {
  const server = net.createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  server.close();
  await once(server, 'close');
  return port;
}

test('schedule PUT stays available and persists a valid draft', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'snorkel-schedule-api-'));
  let child;
  try {
    fs.copyFileSync(path.join(__dirname, '..', 'lan-server.cjs'), path.join(tempRoot, 'lan-server.cjs'));
    fs.copyFileSync(path.join(__dirname, '..', 'market-events.json'), path.join(tempRoot, 'market-events.json'));
    fs.copyFileSync(path.join(__dirname, '..', 'preview-candidate-plans.js'), path.join(tempRoot, 'preview-candidate-plans.js'));
    fs.writeFileSync(path.join(tempRoot, 'schedule-overrides.json'), JSON.stringify({ revision: 0, schedules: {} }));
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    child = spawn(process.execPath, ['lan-server.cjs'], {
      cwd: tempRoot,
      env: { ...process.env, PORT: String(port) },
      stdio: 'ignore',
      windowsHide: true,
    });

    let ready = false;
    for (let i = 0; i < 30; i++) {
      if (child.exitCode !== null) break;
      try {
        ready = (await fetch(`${base}/api/schedules`)).ok;
        if (ready) break;
      } catch (_) {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(ready, true, 'isolated dashboard server should start');

    const options = {
      targetLaunch: '2027-02-15', supplyRoute: 'stock', moldMin: 60,
      moldMax: 90, shipWindow: 20, arrivalBuffer: 15,
      salesStart: '2027-05-31', salesEnd: '2027-09-05',
    };
    const response = await fetch(`${base}/api/schedules/1`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseRevision: 0, options }),
    });
    assert.equal(response.status, 200);
    const saved = await response.json();
    assert.equal(saved.revision, 1);
    assert.deepEqual(saved.schedules['1'], options);
    assert.equal((await fetch(`${base}/api/schedules`)).status, 200);
    assert.equal(JSON.parse(fs.readFileSync(path.join(tempRoot, 'schedule-overrides.json'), 'utf8')).revision, 1);

    const put = (baseRevision, next) => fetch(`${base}/api/schedules/1`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseRevision, options: next }),
    });
    assert.equal((await put(1, { ...options, trendVersion: 'invalid' })).status, 400);
    const imported = { ...options, trendVersion: 'v1' };
    assert.equal((await put(1, imported)).status, 200);
    const disk = JSON.parse(fs.readFileSync(path.join(tempRoot, 'schedule-overrides.json'), 'utf8'));
    assert.deepEqual(disk.schedules['1'], imported);
    assert.equal((await put(2, options)).status, 200);
    const reread = await (await fetch(`${base}/api/schedules`)).json();
    assert.deepEqual(reread.schedules['1'], options);
    const candidate = await fetch(`${base}/api/schedules/101`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseRevision: reread.revision, options }),
    });
    assert.equal(candidate.status, 200);
    assert.deepEqual((await candidate.json()).schedules['101'], options);

    const seasonalBasis = {
      anchor: '万圣节', date: '2027-10-31', source: 'spider-web-market', version: 'v1',
      from: '2024-07-28', to: '2025-11-16', method: 'trend', threshold: 25, preheat: 14,
    };
    const seasonalOptions = { ...options, seasonalBasis };
    const putHalloween = next => fetch(`${base}/api/schedules/110`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseRevision: reread.revision + 1, options: next }),
    });
    assert.equal((await putHalloween({ ...options, seasonalBasis: { ...seasonalBasis, anchor: '返校季' } })).status, 400);
    assert.equal((await putHalloween({ ...options, seasonalBasis: { ...seasonalBasis, preheat: 99 } })).status, 400);
    assert.equal((await putHalloween(seasonalOptions)).status, 200);
    const schedules = await (await fetch(`${base}/api/schedules`)).json();
    assert.deepEqual(schedules.schedules['110'], seasonalOptions);

  } finally {
    if (child && child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    const baseTemp = fs.realpathSync(os.tmpdir()) + path.sep;
    const target = fs.realpathSync(tempRoot);
    assert.ok(target.startsWith(baseTemp), 'cleanup target must stay under the temp directory');
    fs.rmSync(target, { recursive: true, force: true });
  }
});
