export const BASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://hrms:hrms@localhost:5440/hrms';
export const MAX_WORKERS = 4;

export const urlFor = (db: string) => {
  const url = new URL(BASE_URL);
  url.pathname = `/${db}`;
  return url.toString();
};
export const TEMPLATE = 'hrms_test_template';
export const workerDb = (id: string | number) => `hrms_test_${id}`;
