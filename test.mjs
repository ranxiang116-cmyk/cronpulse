import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { parseCron, getNextRuns, generateAll } from './engine.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

console.log('Running CronPulse test suite...');

test('parses weekday 9am schedule into human-readable English', () => {
  const p = parseCron('0 9 * * 1-5');
  assert.equal(p.expression, '0 9 * * 1-5');
  assert.ok(p.description.includes('09:00'));
  assert.ok(p.description.includes('Monday through Friday'));
});

test('supports @daily and @hourly presets', () => {
  assert.equal(parseCron('@daily').expression, '0 0 * * *');
  assert.equal(parseCron('@hourly').expression, '0 * * * *');
});

test('supports named months and weekdays', () => {
  const p = parseCron('30 8 * JAN,JUL MON-FRI');
  assert.deepEqual(p.fields.month.values, [1, 7]);
  assert.deepEqual(p.fields.dow.values, [1, 2, 3, 4, 5]);
});

test('computes deterministic next runs in UTC', () => {
  const base = new Date('2026-12-18T00:00:00Z'); // Friday
  const runs = getNextRuns('0 9 * * 1-5', 3, 'UTC', base);
  assert.equal(runs.length, 3);
  assert.equal(runs[0].iso, '2026-12-18T09:00:00.000Z'); // Fri
  assert.equal(runs[1].iso, '2026-12-21T09:00:00.000Z'); // Mon
  assert.equal(runs[2].iso, '2026-12-22T09:00:00.000Z'); // Tue
});

test('computes timezone-aware runs in Asia/Shanghai', () => {
  const base = new Date('2026-12-18T00:00:00Z'); // 08:00 CST
  const runs = getNextRuns('0 9 * * *', 2, 'Asia/Shanghai', base);
  assert.equal(runs[0].iso, '2026-12-18T01:00:00.000Z'); // 09:00 CST
  assert.equal(runs[1].iso, '2026-12-19T01:00:00.000Z');
});

test('generates Kubernetes CronJob with timeZone', () => {
  const r = generateAll('*/15 * * * *', { name: 'sync-job', namespace: 'ops', timeZone: 'America/New_York' });
  assert.ok(r.outputs.k8s.includes('kind: CronJob'));
  assert.ok(r.outputs.k8s.includes('schedule: "*/15 * * * *"'));
  assert.ok(r.outputs.k8s.includes('timeZone: "America/New_York"'));
});

test('generates GitHub Actions schedule workflow', () => {
  const r = generateAll('0 2 * * *', { name: 'Nightly Backup' });
  assert.ok(r.outputs.githubActions.includes("- cron: '0 2 * * *'"));
  assert.ok(r.outputs.githubActions.includes('workflow_dispatch:'));
});

test('generates valid AWS EventBridge 6-field cron expression', () => {
  const r = generateAll('0 9 * * 1-5');
  assert.ok(r.outputs.awsEventBridge.includes('cron(0 9 ? * 2-6 *)'));
});

test('generates systemd timer unit', () => {
  const r = generateAll('0 4 * * 0', { name: 'db-vacuum' });
  assert.ok(r.outputs.systemd.includes('[Timer]'));
  assert.ok(r.outputs.systemd.includes('OnCalendar=Sun *-*-* 4:0:00'));
});

test('rejects invalid cron expressions cleanly', () => {
  assert.throws(() => parseCron('99 * * * *'));
  assert.throws(() => parseCron('* * *'));
  assert.throws(() => parseCron('*/0 * * * *'));
});

test('CLI executes end-to-end for explain and k8s', () => {
  const out = execFileSync(process.execPath, [path.resolve('cli.mjs'), '0 9 * * 1-5', '--runs', '2'], { encoding: 'utf8' });
  assert.ok(out.includes('Monday through Friday'));
  const k8s = execFileSync(process.execPath, [path.resolve('cli.mjs'), '0 9 * * 1-5', '--format', 'k8s'], { encoding: 'utf8' });
  assert.ok(k8s.includes('kind: CronJob'));
});

console.log(`ALL ${passed} TESTS PASSED!`);
