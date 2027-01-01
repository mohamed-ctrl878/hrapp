import { type Prisma, RequestStatus } from '@prisma/client';
import { type Request, type Response, Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { audit } from '../../lib/audit.js';
import { cached } from '../../lib/cache.js';
import { assertRange, isoDate } from '../../lib/dates.js';
import { badRequest, forbidden, notFound } from '../../lib/errors.js';
import { idParam } from '../../lib/http.js';
import { assertMailReady, sendMail } from '../../lib/mail.js';
import { prisma } from '../../lib/prisma.js';
import { type Permission, scopeFor } from '../../lib/rbac.js';
import { dateSchema, monthSchema, optionalText } from '../../lib/schemas.js';
import { employeeScope } from '../../lib/scope.js';
import { authorize } from '../../middleware/auth.js';
import { attendanceByBranch, attendanceByDay, attendanceByEmployee, type Filters, lateness, leaves, payrollSheet, payslipDocument, payslipInclude, penalties } from './build.js';
import { toExcel } from './excel.js';
import { labels, nameIn } from './labels.js';
import { payslipPdf, toPdf } from './pdf.js';
import { type Lang, type Report, totalsOf } from './types.js';

const PREVIEW_ROWS = 200;
const MAX_PDF_ROWS = 3000;
const CACHE_SECONDS = 30;

type Format = 'json' | 'xlsx' | 'pdf';
const outputSchema = z.object({ format: z.enum(['json', 'xlsx', 'pdf']).default('json'), lang: z.enum(['ar', 'en']).default('ar') });
const filterSchema = outputSchema.extend({ from: dateSchema, to: dateSchema, branchId: z.uuid().optional(), employeeId: z.uuid().optional() });
const statusSchema = filterSchema.extend({ status: z.enum(RequestStatus).optional() });

const sendFile = (res: Response, body: Buffer, name: string, type: 'xlsx' | 'pdf') =>
  res
    .set({ 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename="${name}.${type}"` })
    .type(type === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .send(body);

const render = async (report: Report, format: 'xlsx' | 'pdf', lang: Lang) => {
  if (format === 'xlsx') return toExcel(report, lang);
  if (report.rows.length > MAX_PDF_ROWS) throw badRequest('PDF_TOO_LARGE', `A PDF holds up to ${MAX_PDF_ROWS} rows. Use Excel, or choose a shorter period.`);
  return toPdf(report, lang);
};

/** One report in the format asked for. The screen gets the first rows and the totals of all of them. */
const send = async (res: Response, name: string, { format, lang }: { format: Format; lang: Lang }, build: () => Promise<Report>, cacheKey?: string) => {
  if (format === 'json') {
    const preview = async () => {
      const report = await build();
      return { ...report, rows: report.rows.slice(0, PREVIEW_ROWS), totals: totalsOf(report), total: report.rows.length };
    };
    return void res.json({ data: cacheKey ? await cached(cacheKey, CACHE_SECONDS, preview) : await preview() });
  }
  const report = await build();
  sendFile(res, await render(report, format, lang), name, format);
};

const periodOf = (q: { from: Date; to: Date }) => `${isoDate(q.from)}-${isoDate(q.to)}`;
const subtitleFor = async (q: { branchId?: string; employeeId?: string; lang: Lang }, period: string) => {
  const t = labels(q.lang), n = nameIn(q.lang);
  const [branch, employee] = await Promise.all([
    q.branchId ? prisma.branch.findUnique({ where: { id: q.branchId } }) : null,
    q.employeeId ? prisma.employee.findUnique({ where: { id: q.employeeId } }) : null,
  ]);
  return [period, branch && `${t.branch}: ${n(branch)}`, employee && `${t.employee}: ${n(employee)}`].filter(Boolean).join(' · ');
};

const filtersOf = async (req: Request, q: z.infer<typeof filterSchema>): Promise<Filters> => {
  assertRange(q.from, q.to);
  const t = labels(q.lang);
  const employee = { AND: [employeeScope(req), { branchId: q.branchId, id: q.employeeId }] };
  // Names in the heading must not reveal a branch or person outside the reader's reach.
  const visible = !(q.branchId || q.employeeId) || (await prisma.employee.count({ where: employee })) > 0 || req.scope === 'all';
  return { from: q.from, to: q.to, lang: q.lang, employee, subtitle: await subtitleFor(visible ? q : { lang: q.lang }, `${t.from} ${isoDate(q.from)} ${t.to} ${isoDate(q.to)}`) };
};
/** Scope is part of the key, so a cached report never reaches someone who may not see it. */
const keyOf = (req: Request, name: string, q: object) => {
  const reach = req.scope === 'all' ? 'all' : req.scope === 'branch' ? `b:${req.user.branchId}` : `e:${req.user.employeeId}`;
  return `report:${name}:${reach}:${JSON.stringify(q)}`;
};

type Query = Record<string, unknown>;
interface Definition {
  permission: Permission;
  /** Checks the filters this report uses and ignores the rest, so one set can serve several reports. */
  prepare: (req: Request, query: Query) => Promise<{ name: string; lang: Lang; format: Format; build: () => Promise<Report>; cacheKey?: string }>;
}

const REPORTS = {
  attendance: {
    permission: 'reports.read',
    prepare: async (req, query) => {
      const q = filterSchema.extend({ groupBy: z.enum(['day', 'employee', 'branch']).default('day') }).parse(query);
      const f = await filtersOf(req, q);
      const build = { day: attendanceByDay, employee: attendanceByEmployee, branch: attendanceByBranch }[q.groupBy];
      return { ...q, name: `attendance-${periodOf(q)}`, build: () => build(f), cacheKey: keyOf(req, 'attendance', q) };
    },
  },
  lateness: {
    permission: 'reports.read',
    prepare: async (req, query) => {
      const q = filterSchema.parse(query);
      const f = await filtersOf(req, q);
      return { ...q, name: `lateness-${periodOf(q)}`, build: () => lateness(f), cacheKey: keyOf(req, 'lateness', q) };
    },
  },
  penalties: {
    permission: 'reports.read',
    prepare: async (req, query) => {
      const q = statusSchema.parse(query);
      const f = await filtersOf(req, q);
      // As everywhere else, employees learn of a penalty once it is approved.
      const status = req.scope === 'self' ? 'APPROVED' : q.status;
      return { ...q, name: `penalties-${periodOf(q)}`, build: () => penalties({ ...f, status }) };
    },
  },
  leaves: {
    permission: 'reports.read',
    prepare: async (req, query) => {
      const q = statusSchema.parse(query);
      const f = await filtersOf(req, q);
      return { ...q, name: `leaves-${periodOf(q)}`, build: () => leaves({ ...f, status: q.status }) };
    },
  },
  /** Salaries are for HR only, and are never cached. */
  payroll: {
    permission: 'payroll.manage',
    prepare: async (req, query) => {
      const q = outputSchema.extend({ month: monthSchema, branchId: z.uuid().optional() }).parse(query);
      const month = isoDate(q.month).slice(0, 7);
      const subtitle = await subtitleFor(q, `${labels(q.lang).month} ${month}`);
      const build = async () => {
        const report = await payrollSheet(q.month, q.branchId, q.lang, subtitle);
        // Recorded before the file leaves, so no export goes unrecorded.
        if (q.format !== 'json') await audit(prisma, req, { action: 'EXPORT', entity: 'PayrollRun', after: { month, format: q.format } });
        return report;
      };
      return { ...q, name: `payroll-${month}`, build };
    },
  },
} satisfies Record<string, Definition>;
type ReportName = keyof typeof REPORTS;
const REPORT_NAMES = Object.keys(REPORTS) as ReportName[];

const emailSchema = z.object({
  to: z.array(z.email().max(254)).min(1).max(10),
  reports: z.array(z.enum(REPORT_NAMES)).min(1),
  format: z.enum(['xlsx', 'pdf']),
  lang: z.enum(['ar', 'en']).default('ar'),
  note: optionalText,
  filters: z.record(z.string(), z.unknown()).default({}),
});
/** What most mail servers still accept once the files are encoded. */
const MAX_MAIL_BYTES = 15 * 1024 * 1024;

export const reportRoutes = () => {
  const router = Router();

  for (const name of REPORT_NAMES) {
    const { permission, prepare }: Definition = REPORTS[name];
    router.get(`/${name}`, authorize(permission), async (req, res) => {
      const r = await prepare(req, req.query);
      await send(res, r.name, r, r.build, r.cacheKey);
    });
  }

  const mailLimiter = rateLimit({
    windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: (req) => (req as Request).user.id,
    handler: (_req, res) => void res.status(429).json({ error: { code: 'TOO_MANY_ATTEMPTS', message: 'Too many attempts. Try again later.' } }),
  });

  /** Sends one or more reports, all with the same filters, to the addresses given. */
  router.post('/email', authorize('reports.email'), mailLimiter, async (req, res) => {
    const { to, filters, note, format, lang, ...body } = emailSchema.parse(req.body);
    const names = [...new Set(body.reports)];
    if (names.some((n) => !scopeFor(req.user.role, REPORTS[n].permission))) throw forbidden();
    assertMailReady();

    // All filters are checked before anything is built.
    const prepared = await Promise.all(names.map((n) => REPORTS[n].prepare(req, { ...filters, format, lang })));
    const files: { filename: string; content: Buffer }[] = [];
    const lines: string[] = [];
    for (const p of prepared) {
      const report = await p.build();
      files.push({ filename: `${p.name}.${format}`, content: await render(report, format, lang) });
      lines.push(`- ${report.title} (${report.subtitle})`);
    }
    if (files.reduce((n, f) => n + f.content.length, 0) > MAX_MAIL_BYTES) throw badRequest('MAIL_TOO_LARGE', 'The files are too large to send. Choose a shorter period or fewer reports.');

    const t = labels(lang);
    const record = { to, reports: names, format, filters } as Prisma.InputJsonObject;
    await audit(prisma, req, { action: 'EMAIL', entity: 'Report', after: record });
    try {
      await sendMail({ to, subject: `${t.company}: ${lines.length === 1 ? lines[0]!.slice(2) : t.reports}`, text: [note, t.attached, lines.join('\n'), `${t.sentBy}: ${req.user.name}`].filter(Boolean).join('\n\n'), attachments: files });
    } catch (err) {
      await audit(prisma, req, { action: 'EMAIL_FAILED', entity: 'Report', after: record });
      throw err;
    }
    res.json({ data: { sent: to.length, reports: names.length } });
  });

  router.get('/payslip/:id', authorize('payslips.read'), async (req, res) => {
    const { lang } = outputSchema.parse(req.query);
    const slip = await prisma.payslip.findFirst({
      where: { id: idParam(req.params), employee: employeeScope(req), ...(req.scope === 'self' && { run: { status: 'LOCKED' } }) }, include: payslipInclude,
    });
    if (!slip) throw notFound('Payslip');
    sendFile(res, await payslipPdf(payslipDocument(slip, lang), lang), `payslip-${isoDate(slip.run.month).slice(0, 7)}`, 'pdf');
  });
  return router;
};
