import { config } from '../config.js';
import { addDays, todayIn } from '../lib/dates.js';
import { logger } from '../lib/logger.js';
import { recomputeWhere } from '../modules/attendance/service.js';
import { markSilentDevicesOffline } from '../modules/devices/service.js';

/** Marks absences and closes finished days even when nobody punches. */
const refreshAttendance = () => {
  const today = todayIn(config.DEFAULT_TIMEZONE);
  return recomputeWhere({ status: { not: 'TERMINATED' } }, addDays(today, -2), addDays(today, 1));
};

const every = (minutes: number, name: string, job: () => Promise<unknown>) => {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    await job().catch((err: unknown) => logger.error({ err, job: name }, 'Job failed'));
    running = false;
  };
  void run();
  return setInterval(() => void run(), minutes * 60_000);
};

export const startJobs = () => {
  const timers = [every(10, 'attendance', refreshAttendance), every(1, 'devices', () => markSilentDevicesOffline())];
  return () => timers.forEach(clearInterval);
};
