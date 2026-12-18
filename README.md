# CronPulse

**100% Offline Cron Expression Explainer, Multi-Timezone Simulator & Cloud Schedule Generator** (Web + Zero-Dependency Node.js CLI).

🔗 **Live Web App:** https://ranxiang116-cmyk.github.io/cronpulse/

## Features

- Standard 5-field POSIX cron parser + `@hourly` / `@daily` / `@weekly` / `@monthly` / `@yearly` presets + named months/weekdays (`MON-FRI`, `JAN,JUL`)
- Plain-English human explanation
- Timezone-aware next-10 execution preview (`UTC`, `America/New_York`, `America/Los_Angeles`, `Europe/London`, `Europe/Berlin`, `Asia/Tokyo`, `Asia/Shanghai`, `Asia/Singapore`)
- One-click production exports:
  - **Kubernetes `CronJob` YAML** (with `timeZone`, `concurrencyPolicy: Forbid`)
  - **GitHub Actions `on.schedule`** workflow YAML
  - **AWS EventBridge** 6-field `cron(...)` expression + Terraform snippet
  - **Linux `systemd` `.timer`** unit file
- Zero external dependencies & zero network requests

## CLI Usage

```bash
node cli.mjs "0 9 * * 1-5" --tz America/New_York --runs 5
node cli.mjs "*/15 * * * *" --format k8s --name invoice-sync
node cli.mjs "0 2 * * *" --format aws
```

## Run Tests

```bash
node test.mjs
```

## Related Offline Developer Tools

- [SpecForge](https://ranxiang116-cmyk.github.io/specforge/) — JSON / cURL to TypeScript, Zod, Pydantic v2, Go, PostgreSQL DDL & Mock Data
- [EnvForge](https://ranxiang116-cmyk.github.io/envforge/) — `.env` to Kubernetes Secret/ConfigMap, Docker Compose, GitHub Actions, Terraform & Secret Leak Auditor

## License

MIT
