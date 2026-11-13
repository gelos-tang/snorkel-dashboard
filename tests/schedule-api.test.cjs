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
