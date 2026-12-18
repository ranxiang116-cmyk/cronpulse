#!/usr/bin/env node
// CronPulse CLI — Offline Cron explainer, multi-timezone simulator & K8s/GHA/AWS/systemd generator
// Usage:
//   node cli.mjs "0 9 * * 1-5" [--tz America/New_York] [--runs 5] [--format explain|k8s|gha|aws|systemd] [--name my-job]

import { generateAll } from './engine.js';

const args = process.argv.slice(2);
if (args.length === 0 || args.includes('-h') || args.includes('--help')) {
  console.log(`CronPulse CLI — Offline Cron Explainer, Simulator & Config Generator

Usage:
  node cli.mjs "<cron>" [--tz UTC] [--runs 5] [--format explain|k8s|gha|aws|systemd] [--name my-job]
`);
  process.exit(0);
}

const expr = args[0];
const getOpt = (flag, def) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

const timeZone = getOpt('--tz', 'UTC');
const count = Number(getOpt('--runs', '5')) || 5;
const fmt = getOpt('--format', 'explain');
const name = getOpt('--name', 'scheduled-worker');

const res = generateAll(expr, { timeZone, count, name });
if (fmt === 'explain') {
  console.log(`Expression : ${res.expression}`);
  console.log(`Meaning    : ${res.description}`);
  console.log(`Timezone   : ${timeZone}`);
  console.log(`Next ${res.runs.length} runs:`);
  res.runs.forEach((r, i) => console.log(`  ${i + 1}. ${r.local}  (${r.iso})`));
} else if (fmt === 'k8s') {
  process.stdout.write(res.outputs.k8s);
} else if (fmt === 'gha') {
  process.stdout.write(res.outputs.githubActions);
} else if (fmt === 'aws') {
  process.stdout.write(res.outputs.awsEventBridge);
} else if (fmt === 'systemd') {
  process.stdout.write(res.outputs.systemd);
} else {
  console.error(`Unknown format "${fmt}". Valid: explain, k8s, gha, aws, systemd`);
  process.exit(1);
}
