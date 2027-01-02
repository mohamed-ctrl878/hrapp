# HRMS

نظام إدارة موارد بشرية بالعربية والإنجليزية: الموظفون، الفروع والأقسام، الورديات، الحضور من أجهزة ZKTeco، الإجازات، الجزاءات والسلف، المرتبات، لوحة المتابعة، والتقارير.

An HR management system in Arabic (RTL) and English: employees, branches, shifts, attendance from ZKTeco fingerprint devices, leave, penalties and advances, payroll, a dashboard, and reports.

| Part | What it is |
|---|---|
| `server` | REST API and live notifications: Express, Prisma, PostgreSQL, Redis cache |
| `web` | React single-page app |
| `sync-service` | Reads the fingerprint devices and sends punches to the API |
| `deploy` | nginx with HTTPS, daily backups, restore, smoke test |

## Run it in production

Needs Docker with Compose.

```bash
cp .env.example .env      # fill in the address, two secrets, and the first admin
docker compose up -d
```

Use `HRMS_VERSION` to choose a published version, or `docker compose up -d --build` to build from this folder.

- **HTTPS:** put `fullchain.pem` and `privkey.pem` in `deploy/certs`. Without them a self-signed certificate is made, and browsers warn about it.
- **First sign-in:** use `ADMIN_EMAIL` and `ADMIN_PASSWORD`, create an HR manager under Users, then remove `ADMIN_PASSWORD` from `.env`.
- **Updating:** set the new version and run `docker compose up -d`. The database is updated before the API starts.

### Fingerprint devices

The sync service must run where it can reach the devices on TCP port 4370, often a PC in the branch.

1. Add each device under Fingerprint devices, and create an API key there.
2. Copy `sync-service/devices.example.json` to `sync-service/devices.json`, with each device's id and IP address.
3. Set `SYNC_API_KEY` in `.env`. On another machine, also set `SYNC_API_URL` to the public address.
4. `docker compose --profile sync up -d sync-service` (add `--no-deps` on another machine).

An employee is linked to punches by the device user number on their profile. Punches from numbers nobody has are kept and listed on the Devices page. If the API is unreachable, punches wait on disk. The user photo stored on the device becomes the employee's profile picture, unless HR uploads one or turns this off under Settings.

Set each device to the branch's local time, and check it when daylight saving time changes. The system warns when a device clock is off by more than the limit under Settings, and does not count punches dated in the future.

> Reading records, the clock, and user photos has been tried on one physical device (a ZKTeco MB20). Models differ, so try yours before relying on it for payroll. Devices protected by a Comm Key are not supported.

### Email

To send reports by email, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, and `SMTP_PASSWORD` in `.env` and restart the server. For Gmail use `smtp.gmail.com`, port 587, and an [app password](https://support.google.com/accounts/answer/185833), not the account's own password. HR can send any report and branch managers those of their branch, to any address. Each message is kept in the audit log with its recipients.

### Backups

Every day at `BACKUP_HOUR` (UTC), the database and uploaded files are saved to `./backups`, and each backup is restored into a scratch database to prove that it works. Look for `BACKUP FAILED` in `docker compose logs backup`. Copy the folder to another machine as well: it is on the same disk as the system.

```bash
docker compose exec backup sh /scripts/backup.sh once          # back up now
docker compose stop server sync-service                         # restore
docker compose exec backup sh /scripts/restore.sh /backups/hrms-YYYYMMDD-HHMMSS.dump
docker compose start server
```

Restoring keeps the replaced database as `hrms_before_restore`.

## Roles

| | HR manager | Branch manager | System admin | Employee |
|---|---|---|---|---|
| Employees, attendance, leave | All | Own branch | | Own record |
| Penalties | All | Own branch; approving can be switched off | | Own, once approved |
| Salaries, advances, payroll | All | | | Own payslips, once locked |
| Dashboard | All | Own branch | | |
| Reports | All | Own branch, no payroll | | Own |
| Users, settings, devices | | | All | |

Nobody decides their own requests except HR. The exact rules are in `server/src/lib/rbac.ts`. Every change is kept in the audit log.

## How pay is calculated

`net = base + allowances + incentives + overtime − (absence + unpaid leave + lateness + penalties + fixed deductions + advance installments)`

- A day is base ÷ 30 and an hour is a day ÷ 8. Both, along with the overtime rate and days lost per absence, are under Settings.
- Base and allowances are in proportion to the days employed that month.
- A penalty approved after its month was locked is deducted the next month.
- Lateness and early departure are charged by the minute, times a multiplier under Settings. Zero switches this off.
- HR can set penalty rules (Penalties → Penalty rules) that turn attendance violations into penalties. Each rule says whether its penalty replaces the usual deduction for that time or comes on top of it. Rules run every ten minutes, and once more when an ended month is calculated.
- Attendance rewards (same page) add a bonus for a whole month within limits on lateness, absence, and leave. Only the largest one earned is paid.
- A rule's penalty is withdrawn if attendance is corrected. One that a person rejected or cancelled never comes back, and its day is charged in the usual way.
- An installment that the remaining pay cannot cover waits for a later month. Net pay never goes below zero; what was left over is shown on the payslip.
- Locking a month is final. It freezes the payslips and that month's attendance.
- Insurance and tax are entered as fixed amounts. The system does not calculate them by law.

## Development

Needs Node 20.19 or later and Docker.

```bash
docker run -d --name hrapp-db -p 5440:5432 -e POSTGRES_USER=hrms -e POSTGRES_PASSWORD=hrms -e POSTGRES_DB=hrms postgres:16-alpine
npm ci
cp server/.env.example server/.env      # set JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm run db:generate -w server && npm run db:deploy -w server && npm run db:seed -w server
npm run dev:server                      # http://localhost:4000
npm run dev:web                         # http://localhost:5173
```

For invented sample data, set `DEMO_PASSWORD` in `server/.env` and run `npm run db:demo -w server` on an empty database. Sign in as `hr@demo.local`, `branch@demo.local`, or `employee@demo.local`.

```bash
npm run lint && npm run typecheck && npm test
npm run test:perf -w server             # response time with 3,000 employees
bash deploy/smoke-test.sh               # the whole system in containers, after docker compose build
```

Each feature has its own branch and pull request, and is merged only after every CI check passes. A `v*` tag publishes the images and the release notes. See [CHANGELOG.md](CHANGELOG.md).
