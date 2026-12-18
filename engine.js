// CronPulse Core Engine — 100% client-side, zero dependencies
// Parses standard 5-field POSIX cron & @presets, translates to plain English,
// computes next N execution timestamps in any IANA timezone, and generates
// Kubernetes CronJob, GitHub Actions schedule, AWS EventBridge, and systemd timer configs.

export const PRESETS = {
  '@yearly': '0 0 1 1 *',
  '@annually': '0 0 1 1 *',
  '@monthly': '0 0 1 * *',
  '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *',
  '@midnight': '0 0 * * *',
  '@hourly': '0 * * * *',
};

const MONTH_NAMES = ['', 'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DOW_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const DOW_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_FULL = ['', 'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function replaceNames(str, names, offset = 0) {
  let out = str.toUpperCase();
  names.forEach((n, idx) => {
    if (!n) return;
    out = out.replace(new RegExp(`\\b${n}\\b`, 'g'), String(idx + offset));
  });
  return out;
}

function parseField(raw, min, max, isDow = false) {
  let token = raw.trim();
  if (isDow) token = replaceNames(token, DOW_NAMES, 0);
  else if (max === 12) token = replaceNames(token, MONTH_NAMES, 0);

  const values = new Set();
  const parts = token.split(',');
  for (const part of parts) {
    if (!part) throw new Error(`Empty segment in field "${raw}"`);
    const [rangePart, stepPart] = part.split('/');
    if (part.split('/').length > 2) throw new Error(`Invalid step syntax "${part}"`);
    const step = stepPart === undefined ? 1 : Number(stepPart);
    if (!Number.isInteger(step) || step <= 0) throw new Error(`Invalid step "${stepPart}" in "${part}"`);

    let start, end;
    if (rangePart === '*') {
      start = min;
      end = max;
    } else if (rangePart.includes('-')) {
      const [a, b] = rangePart.split('-').map(Number);
      if (!Number.isInteger(a) || !Number.isInteger(b)) throw new Error(`Invalid range "${rangePart}"`);
      start = a;
      end = b;
    } else {
      const n = Number(rangePart);
      if (!Number.isInteger(n)) throw new Error(`Invalid value "${rangePart}"`);
      start = n;
      end = stepPart !== undefined ? max : n;
    }

    if (isDow) {
      if (start === 7) start = 0;
      if (end === 7 && rangePart.includes('-')) {
        // e.g. 5-7 means Fri, Sat, Sun (5,6,0)
        for (let v = start; v <= 6; v += step) values.add(v);
        if ((7 - start) % step === 0) values.add(0);
        continue;
      }
      if (end === 7) end = 0;
    }

    if (start < min || end > max || start > end) {
      throw new Error(`Value out of range [${min}-${max}] in "${part}"`);
    }
    for (let v = start; v <= end; v += step) values.add(v);
  }
  return { raw, values: [...values].sort((a, b) => a - b), isWild: token === '*' };
}

export function parseCron(expr) {
  let clean = String(expr || '').trim().replace(/\s+/g, ' ');
  if (!clean) throw new Error('Cron expression is empty');
  const lower = clean.toLowerCase();
  if (PRESETS[lower]) clean = PRESETS[lower];

  const fields = clean.split(' ');
  if (fields.length !== 5) {
    throw new Error(`Expected 5 space-separated fields (min hour dom month dow), got ${fields.length}`);
  }
  const [minF, hourF, domF, monF, dowF] = fields;
  const minute = parseField(minF, 0, 59);
  const hour = parseField(hourF, 0, 23);
  const dom = parseField(domF, 1, 31);
  const month = parseField(monF, 1, 12);
  const dow = parseField(dowF, 0, 6, true);

  return {
    expression: clean,
    fields: { minute, hour, dom, month, dow },
    description: describeCron({ minute, hour, dom, month, dow }),
  };
}

function pad2(n) { return String(n).padStart(2, '0'); }

function describeCron({ minute, hour, dom, month, dow }) {
  const parts = [];
  if (minute.isWild && hour.isWild) {
    parts.push('Every minute');
  } else if (minute.raw.startsWith('*/') && hour.isWild) {
    parts.push(`Every ${minute.raw.slice(2)} minutes`);
  } else if (hour.isWild) {
    parts.push(`At minute ${minute.values.join(', ')} of every hour`);
  } else if (hour.raw.startsWith('*/')) {
    parts.push(`At minute ${minute.values.map(pad2).join(', ')} past every ${hour.raw.slice(2)} hours`);
  } else if (minute.values.length === 1 && hour.values.length <= 4) {
    const times = hour.values.map((h) => `${pad2(h)}:${pad2(minute.values[0])}`).join(', ');
    parts.push(`At ${times}`);
  } else {
    parts.push(`At minute ${minute.values.join(', ')} past hour ${hour.values.join(', ')}`);
  }

  if (!dom.isWild && !dow.isWild) {
    parts.push(`on day-of-month ${dom.values.join(', ')} and on ${dow.values.map((d) => DOW_FULL[d]).join(', ')}`);
  } else if (!dom.isWild) {
    parts.push(`on day ${dom.values.join(', ')} of the month`);
  } else if (!dow.isWild) {
    if (dow.values.join(',') === '1,2,3,4,5') parts.push('Monday through Friday');
    else if (dow.values.join(',') === '0,6') parts.push('on weekends (Saturday and Sunday)');
    else parts.push(`on ${dow.values.map((d) => DOW_FULL[d]).join(', ')}`);
  }

  if (!month.isWild) {
    parts.push(`in ${month.values.map((m) => MONTH_FULL[m]).join(', ')}`);
  }
  return parts.join(', ') + '.';
}

function getTzParts(date, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', weekday: 'short',
    hourCycle: 'h23',
  });
  const map = {};
  for (const p of fmt.formatToParts(date)) map[p.type] = p.value;
  const dowMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
    dow: dowMap[map.weekday],
  };
}

export function getNextRuns(expr, count = 10, timeZone = 'UTC', startDate = new Date()) {
  const parsed = typeof expr === 'string' ? parseCron(expr) : expr;
  const { minute, hour, dom, month, dow } = parsed.fields;
  const minSet = new Set(minute.values);
  const hourSet = new Set(hour.values);
  const domSet = new Set(dom.values);
  const monSet = new Set(month.values);
  const dowSet = new Set(dow.values);

  // Start from next whole minute
  let cursorMs = Math.floor(startDate.getTime() / 60000) * 60000 + 60000;
  const results = [];
  const maxSteps = 525600 * 2; // up to 2 years of minutes

  for (let step = 0; step < maxSteps && results.length < count; step++) {
    const d = new Date(cursorMs);
    const p = getTzParts(d, timeZone);

    if (!monSet.has(p.month)) {
      cursorMs += 24 * 60 * 60000;
      continue;
    }
    const domMatch = domSet.has(p.day);
    const dowMatch = dowSet.has(p.dow);
    const dayOk = (!dom.isWild && !dow.isWild) ? (domMatch || dowMatch) : (domMatch && dowMatch);
    if (!dayOk) {
      cursorMs += 60 * 60000;
      continue;
    }
    if (!hourSet.has(p.hour)) {
      cursorMs += 60 * 60000 - p.minute * 60000;
      continue;
    }
    if (minSet.has(p.minute)) {
      results.push({
        iso: d.toISOString(),
        local: new Intl.DateTimeFormat('en-CA', {
          timeZone,
          year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', weekday: 'short',
          hourCycle: 'h23', timeZoneName: 'short',
        }).format(d),
      });
    }
    cursorMs += 60000;
  }
  return results;
}

export function toK8sCronJob(expr, opts = {}) {
  const parsed = parseCron(expr);
  const name = opts.name || 'scheduled-worker';
  const namespace = opts.namespace || 'default';
  const image = opts.image || 'node:22-alpine';
  const timeZone = opts.timeZone || 'UTC';
  return `apiVersion: batch/v1
kind: CronJob
metadata:
  name: ${name}
  namespace: ${namespace}
spec:
  schedule: "${parsed.expression}"
  timeZone: "${timeZone}"
  concurrencyPolicy: Forbid
  successfulJobsHistoryLimit: 3
  failedJobsHistoryLimit: 3
  jobTemplate:
    spec:
      template:
        spec:
          restartPolicy: OnFailure
          containers:
            - name: ${name}
              image: ${image}
              command: ["sh", "-c", "echo 'Running scheduled job'"]
`;
}

export function toGithubActions(expr, opts = {}) {
  const parsed = parseCron(expr);
  const name = opts.name || 'Scheduled Job';
  return `name: ${name}
on:
  schedule:
    # Note: GitHub Actions always evaluates cron schedules in UTC
    # ${parsed.description}
    - cron: '${parsed.expression}'
  workflow_dispatch:

jobs:
  run:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Execute scheduled task
        run: echo "Running ${name}"
`;
}

export function toAwsEventBridge(expr) {
  const parsed = parseCron(expr);
  const [min, hour, dom, mon, dow] = parsed.expression.split(' ');
  // AWS EventBridge requires 6 fields and '?' in either dom or dow
  let awsDom = dom;
  let awsDow = dow;
  if (dom === '*' && dow === '*') {
    awsDow = '?';
  } else if (dom !== '*' && dow === '*') {
    awsDow = '?';
  } else if (dom === '*' && dow !== '*') {
    awsDom = '?';
    // POSIX 0=Sun..6=Sat -> AWS 1=Sun..7=Sat (or SUN..SAT)
    awsDow = dow.replace(/\b([0-7])\b/g, (_, d) => String((Number(d) % 7) + 1));
  } else {
    awsDow = '?';
  }
  const awsExpr = `cron(${min} ${hour} ${awsDom} ${mon} ${awsDow} *)`;
  return `# AWS EventBridge Schedule Expression (UTC)
# Note: AWS uses 1=SUN..7=SAT and requires '?' in either day-of-month or day-of-week
ScheduleExpression: "${awsExpr}"

# Terraform aws_cloudwatch_event_rule snippet:
resource "aws_cloudwatch_event_rule" "scheduled_rule" {
  name                = "scheduled-task"
  description         = "${parsed.description.replace(/"/g, '\\"')}"
  schedule_expression = "${awsExpr}"
}
`;
}

export function toSystemdTimer(expr, opts = {}) {
  const parsed = parseCron(expr);
  const name = opts.name || 'scheduled-worker';
  const [min, hour, dom, mon, dow] = parsed.expression.split(' ');
  const dowPart = dow === '*' ? '' : `${dow.replace(/\b0\b/g, 'Sun').replace(/\b1\b/g, 'Mon').replace(/\b2\b/g, 'Tue').replace(/\b3\b/g, 'Wed').replace(/\b4\b/g, 'Thu').replace(/\b5\b/g, 'Fri').replace(/\b6\b/g, 'Sat')} `;
  const onCal = `${dowPart}*-${mon}-${dom} ${hour}:${min}:00`;
  return `# /etc/systemd/system/${name}.timer
[Unit]
Description=${parsed.description}

[Timer]
OnCalendar=${onCal}
Persistent=true

[Install]
WantedBy=timers.target
`;
}

export function generateAll(expr, opts = {}) {
  const parsed = parseCron(expr);
  const tz = opts.timeZone || 'UTC';
  const count = opts.count || 10;
  return {
    expression: parsed.expression,
    description: parsed.description,
    runs: getNextRuns(parsed, count, tz, opts.startDate || new Date()),
    outputs: {
      k8s: toK8sCronJob(parsed.expression, opts),
      githubActions: toGithubActions(parsed.expression, opts),
      awsEventBridge: toAwsEventBridge(parsed.expression),
      systemd: toSystemdTimer(parsed.expression, opts),
    },
  };
}
