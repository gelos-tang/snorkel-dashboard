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

test('annual category trend persists without replacing legacy years and keeps revisions', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'snorkel-trend-cycle-'));
  let child;
  try {
    fs.copyFileSync(path.join(__dirname, '..', 'lan-server.cjs'), path.join(tempRoot, 'lan-server.cjs'));
    fs.copyFileSync(path.join(__dirname, '..', 'market-events.json'), path.join(tempRoot, 'market-events.json'));
    fs.copyFileSync(path.join(__dirname, '..', 'preview-candidate-plans.js'), path.join(tempRoot, 'preview-candidate-plans.js'));
    const legacy = { scope: 'category', id: 'snorkel', year: 2026, metric: 'index', source: '历史', points: [{ date: '2026-03-01', value: 40 }], updatedAt: '2026-01-01T00:00:00.000Z', version: 1, history: [] };
    fs.writeFileSync(path.join(tempRoot, 'trend-data.json'), JSON.stringify({ revision: 0, records: { 'category:snorkel:2026': legacy } }));
    const port = await freePort(), base = `http://127.0.0.1:${port}`;
    child = spawn(process.execPath, ['lan-server.cjs'], { cwd: tempRoot, env: { ...process.env, PORT: String(port) }, stdio: 'ignore', windowsHide: true });
    let ready = false;
    for (let i = 0; i < 30; i++) {
      try { ready = (await fetch(`${base}/api/trends`)).ok; if (ready) break; } catch (_) {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(ready, true);
    const values = [60, 50, 55, 50, 70, 85, 95, 80, 40, 45, 55, 50];
    const put = (baseRevision, nextValues) => fetch(`${base}/api/trends`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseRevision, records: [{ scope: 'cycle', id: 'snorkel', metric: 'index', source: '测试导入', values: nextValues }] }) });
    assert.equal((await put(0, values)).status, 200);
    assert.equal((await put(0, values)).status, 409);
    const second = await put(1, values.map((v, i) => i === 2 ? 65 : v));
    assert.equal(second.status, 200);
    const saved = await second.json();
    assert.equal(saved.records['cycle:snorkel'].version, 2);
    assert.equal(saved.records['cycle:snorkel'].history[0].values[2], 55);
    assert.deepEqual(saved.records['category:snorkel:2026'], legacy);
    assert.equal(JSON.parse(fs.readFileSync(path.join(tempRoot, 'trend-data.json'), 'utf8')).records['cycle:snorkel'].values[2], 65);
  } finally {
    if (child && child.exitCode === null) { child.kill(); await once(child, 'exit'); }
    const baseTemp = fs.realpathSync(os.tmpdir()) + path.sep;
    assert.ok(fs.realpathSync(tempRoot).startsWith(baseTemp));
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});
