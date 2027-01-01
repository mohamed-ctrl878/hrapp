import { attendance } from './attendance';
import { core } from './core';
import { devices } from './devices';
import { employees } from './employees';
import { leaves } from './leaves';
import { notifications } from './notifications';
import { organization } from './organization';
import { payroll } from './payroll';
import { dashboard } from './dashboard';
import { reports } from './reports';
import { penalties } from './penalties';
import { schedules } from './schedules';

type Tree = { [key: string]: string | Tree };

/** Deep-merges feature files, so each can add to shared groups such as `enums` and `errors`. */
const merge = (...trees: Tree[]): Tree =>
  trees.reduce<Tree>((out, tree) => {
    for (const [k, v] of Object.entries(tree)) {
      const current = out[k];
      out[k] = typeof v === 'object' && typeof current === 'object' ? merge(current, v) : v;
    }
    return out;
  }, {});

const all = [core, organization, employees, schedules, attendance, devices, notifications, leaves, penalties, payroll, dashboard, reports];

export const ar = merge(...all.map((s) => s.ar as Tree));
export const en = merge(...all.map((s) => s.en as Tree));
