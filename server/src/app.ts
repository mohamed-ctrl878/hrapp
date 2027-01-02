import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { config } from './config.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { authenticate } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { attendanceRoutes, employeeAttendanceRoute } from './modules/attendance/routes.js';
import { auditRoutes } from './modules/audit/routes.js';
import { authRoutes } from './modules/auth/routes.js';
import { dashboardRoutes } from './modules/dashboard/routes.js';
import { apiKeyRoutes, deviceRoutes, punchRoute } from './modules/devices/routes.js';
import { documentTypeRoutes } from './modules/employees/papers.js';
import { employeeRoutes } from './modules/employees/routes.js';
import { leaveBalanceRoutes, leaveRoutes, leaveTypeRoutes, permissionRoutes } from './modules/leaves/routes.js';
import { notificationRoutes } from './modules/notifications/routes.js';
import { branchLookup, branchRoutes, departmentRoutes, gradeRoutes, positionRoutes } from './modules/organization/routes.js';
import { payrollRoutes } from './modules/payroll/routes.js';
import { rewardRoutes } from './modules/payroll/rewards.js';
import { advanceRoutes, penaltyRoutes, penaltyTypeRoutes } from './modules/penalties/routes.js';
import { penaltyRuleRoutes } from './modules/penalties/rule-routes.js';
import { reportRoutes } from './modules/reports/routes.js';
import { holidayRoutes, scheduleRoutes, shiftRoutes } from './modules/schedules/routes.js';
import { settingsRoutes } from './modules/settings/routes.js';
import { userRoutes } from './modules/users/routes.js';

export const createApp = () => {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: config.CORS_ORIGIN.split(','), credentials: true }));
  app.use(pinoHttp({ logger }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const api = Router();
  api.get('/health', async (_req, res) => {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ data: { status: 'ok' } });
  });

  api.use('/auth', authRoutes());

  // The sync service signs in with an API key, which opens this one endpoint only.
  punchRoute(api);

  // Everything below needs a signed-in user.
  api.use(authenticate);
  api.use('/notifications', notificationRoutes());
  api.use('/users', userRoutes());
  api.use('/settings', settingsRoutes());
  api.use('/audit-logs', auditRoutes());
  branchLookup(api);
  api.use('/branches', branchRoutes());
  api.use('/departments', departmentRoutes());
  api.use('/positions', positionRoutes());
  api.use('/grades', gradeRoutes());
  api.use('/employees', employeeRoutes());
  api.use('/document-types', documentTypeRoutes());
  employeeAttendanceRoute(api);
  api.use('/attendance', attendanceRoutes());
  api.use('/devices', deviceRoutes());
  api.use('/api-keys', apiKeyRoutes());
  api.use('/leave-types', leaveTypeRoutes());
  api.use('/leave-balances', leaveBalanceRoutes());
  api.use('/leaves', leaveRoutes());
  api.use('/permissions', permissionRoutes());
  api.use('/penalty-types', penaltyTypeRoutes());
  api.use('/penalty-rules', penaltyRuleRoutes());
  api.use('/penalties', penaltyRoutes());
  api.use('/advances', advanceRoutes());
  api.use('/attendance-rewards', rewardRoutes());
  api.use('/payroll', payrollRoutes());
  api.use('/dashboard', dashboardRoutes());
  api.use('/reports', reportRoutes());
  api.use('/shifts', shiftRoutes());
  api.use('/schedules', scheduleRoutes());
  api.use('/holidays', holidayRoutes());

  app.use('/api/v1', api);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
};
