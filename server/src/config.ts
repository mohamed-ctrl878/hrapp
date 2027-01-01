import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().optional(),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  ACCESS_TOKEN_MINUTES: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_DAYS: z.coerce.number().int().positive().default(14),
  /** Failed logins allowed per IP in 15 minutes. */
  LOGIN_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  /** Decides what "today" is when a view spans branches. */
  DEFAULT_TIMEZONE: z.string().default('Africa/Cairo'),
  /** A device that has not reported for this long is offline. */
  DEVICE_OFFLINE_MINUTES: z.coerce.number().int().positive().default(5),
  UPLOAD_DIR: z.string().default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(5),
  /** Outgoing mail. Without a host, reports cannot be emailed. */
  SMTP_HOST: z.string().optional(),
  /** 465 uses TLS from the start. Any other port switches to TLS when the server offers it. */
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  /** The sender's address, if it is not SMTP_USER. */
  SMTP_FROM: z.string().optional(),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid environment: ${z.prettifyError(parsed.error)}`);
}

export const config = parsed.data;
