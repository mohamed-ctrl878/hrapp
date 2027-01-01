import { readFileSync } from 'node:fs';
import { z } from 'zod';

const envSchema = z.object({
  API_URL: z.url(),
  API_KEY: z.string().startsWith('hrk_'),
  DEVICES_FILE: z.string().default('devices.json'),
  DATA_DIR: z.string().default('data'),
  POLL_SECONDS: z.coerce.number().min(5).default(30),
  DEVICE_TIMEOUT_MS: z.coerce.number().min(1000).default(10_000),
});

const deviceSchema = z.object({ id: z.uuid(), ip: z.ipv4(), port: z.number().int().default(4370) });
export type DeviceConfig = z.infer<typeof deviceSchema>;

export const loadConfig = (env = process.env) => {
  const config = envSchema.parse(env);
  const devices = z.array(deviceSchema).min(1).parse(JSON.parse(readFileSync(config.DEVICES_FILE, 'utf8')));
  return { ...config, devices };
};
