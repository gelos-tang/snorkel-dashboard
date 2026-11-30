const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dashboard = fs.readFileSync(path.join(__dirname, '..', 'dashboard.html'), 'utf8');
const start = dashboard.indexOf('function schedAnalyzeDual(');
const end = dashboard.indexOf('function schedCompute(', start);
assert.ok(start >= 0 && end > start, 'main peak analysis is present');
const analyze = new Function(`${dashboard.slice(start, end)}; return schedAnalyzeDual;`)();

test('the actual snorkel preset crosses in March without an independent early wave', () => {
  const preset = dashboard.match(/id:'snorkel',.*?trend:\[([\d,]+)\]/)[1].split(',').map(Number);
  for (const n of [20, 25]) {
    const result = analyze(preset, n);
    assert.equal(result.inf, 2);
    assert.equal(result.pk, 6);
    assert.equal(result.early, null);
  }
  assert.equal(analyze(preset, 37).inf, 3);
});

test('snorkel dual window follows the main peak instead of the November bump', () => {
  const shape = [25, 35, 45, 30, 40, 80, 95, 75, 20, 15, 30, 45];
  const result = analyze(shape, 24);
  assert.equal(result.pk, 6);       // July main peak
  assert.equal(result.inf, 4);      // May main rise
  assert.equal(result.early.inf, 1); // February trial rise
  assert.equal(result.th, 22.8);
  assert.equal(result.early.gate, 27);
});

test('raising N withholds the weak early window while keeping the main peak', () => {
  const shape = [25, 35, 45, 30, 40, 80, 95, 75, 20, 15, 30, 45];
  assert.equal(analyze(shape, 36).early.inf, 1);
  const high = analyze(shape, 37);
  assert.equal(high.early.inf, null);
  assert.equal(high.inf, 4);
});
