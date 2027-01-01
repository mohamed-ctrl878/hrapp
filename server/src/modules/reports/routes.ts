import { RequestStatus } from '@prisma/client';
import { type Request, type Response, Router } from 'express';
import { z } from 'zod';
import { audit } from '../../lib/audit.js';
import { cached } from '../../lib/cache.js';
import { assertRange, isoDate } from '../../lib/dates.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { idParam } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { dateSchema, monthSchema } from '../../lib/schemas.js';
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

const outputSchema = z.object({ format: z.enum(['json', 'xlsx', 'pdf']).default('json'), lang: z.enum(['ar', 'en']).default('ar') });
const filterSchema = outputSchema.extend({ from: dateSchema, to: dateSchema, branchId: z.uuid().optional(), employeeId: z.uuid().optional() });
const statusSchema = filterSchema.extend({ status: z.enum(RequestStatus).optional() });

const sendFile = (res: Response, body: Buffer, name: string, type: 'xlsx' | 'pdf') =>
  res
    .set({ 'Cache-Control': 'no-store', 'Content-Disposition': `attachment; filename="${name}.${type}"` })
    .type(type === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .send(body);

/** One report in the format asked for. The screen gets the first rows and the totals of all of them. */
const send = async (res: Response, name: string, { format, lang }: { format: 'json' | 'xlsx' | 'pdf'; lang: Lang }, build: () => Promise<Report>, cacheKey?: string) => {
  if (format === 'json') {
    const preview = async () => {
      const report = await build();
      return { ...report, rows: report.rows.slice(0, PREVIEW_ROWS), totals: totalsOf(report), total: report.rows.length };
    };
    return void res.json({ data: cacheKey ? await cached(cacheKey, CACHE_SECONDS, preview) : await preview() });
  }
  const report = await build();
  if (format === 'pdf' && report.rows.length > MAX_PDF_ROWS) throw badRequest('PDF_TOO_LARGE', `A PDF holds up to ${MAX_PDF_ROWS} rows. Use Excel, or choose a shorter period.`);
  sendFile(res, format === 'pdf' ? await toPdf(report, lang) : await toExcel(report, lang), name, format);
};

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

export const reportRoutes = () => {
  const router = Router();

  router.get('/attendance', authorize('reports.read'), async (req, res) => {
    const q = filterSchema.extend({ groupBy: z.enum(['day', 'employee', 'branch']).default('day') }).parse(req.query);
    const f = await filtersOf(req, q);
    const build = { day: attendanceByDay, employee: attendanceByEmployee, branch: attendanceByBranch }[q.groupBy];
    await send(res, `attendance-${isoDate(q.from)}-${isoDate(q.to)}`, q, () => build(f), keyOf(req, 'attendance', q));
  });

  router.get('/lateness', authorize('reports.read'), async (req, res) => {
    const q = filterSchema.parse(req.query);
    const f = await filtersOf(req, q);
    await send(res, `lateness-${isoDate(q.from)}-${isoDate(q.to)}`, q, () => lateness(f), keyOf(req, 'lateness', q));
  });

  router.get('/penalties', authorize('reports.read'), async (req, res) => {
    const q = statusSchema.parse(req.query);
    const f = await filtersOf(req, q);
    // As everywhere else, employees learn of a penalty once it is approved.
    const status = req.scope === 'self' ? 'APPROVED' : q.status;
    await send(res, `penalties-${isoDate(q.from)}-${isoDate(q.to)}`, q, () => penalties({ ...f, status }));
  });

  router.get('/leaves', authorize('reports.read'), async (req, res) => {
    const q = statusSchema.parse(req.query);
    const f = await filtersOf(req, q);
    await send(res, `leaves-${isoDate(q.from)}-${isoDate(q.to)}`, q, () => leaves({ ...f, status: q.status }));
  });

  /** Salaries are for HR only, and are never cached. */
  router.get('/payroll', authorize('payroll.manage'), async (req, res) => {
    const q = outputSchema.extend({ month: monthSchema, branchId: z.uuid().optional() }).parse(req.query);
    const month = isoDate(q.month).slice(0, 7);
    const subtitle = await subtitleFor(q, `${labels(q.lang).month} ${month}`);
    await send(res, `payroll-${month}`, q, async () => {
      const report = await payrollSheet(q.month, q.branchId, q.lang, subtitle);
      // Recorded before the file leaves, so no export goes unrecorded.
      if (q.format !== 'json') await audit(prisma, req, { action: 'EXPORT', entity: 'PayrollRun', after: { month, format: q.format } });
      return report;
    });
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
