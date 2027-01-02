# Changelog

## 1.9.0
- A search box at the top of every page finds an employee by name, code, national ID, phone, or device number, and opens their profile.
- Employee search ignores spelling variants (أحمد and احمد, ة and ه, ى and ي), takes words in any order, and reads Arabic digits.

## 1.8.0
- The user photo on the fingerprint device becomes the employee's profile picture, matched by device number, and follows changes made on the device. HR can upload another, remove it, or go back to the device's. A setting turns this off.
- Pictures show on the profile and in the employee table.

## 1.7.0
- The employee profile opens with an overview (today, working hours, branch, this month's attendance, papers, leave left), and gathers penalties, leave, permissions, advances, pay, and the change log in tabs.
- Employee names lead to the profile from attendance, leave, penalties, advances, shifts, payroll, and reports.

## 1.6.0
- Employee papers: a table of who has handed in what and who is missing something, with a filter.
- HR chooses the document types and which are required of everyone. One employee can be exempted from a paper.

## 1.5.1
A fingerprint device with an empty memory shows as connected, not offline.

## 1.5.0
Reports can be emailed: choose the reports, the filters, Excel or PDF, and up to ten addresses. Needs a mail server in the configuration.

## 1.4.0
Attendance rewards: a bonus, in days or money, for a whole month within set limits on lateness, absence, and leave.

## 1.3.0
Penalty rules: lateness, early departure, absence, and missing check-outs become penalties by themselves, with steps that escalate on repeats, in days or money, with or without approval, and in place of or on top of the usual deduction. A rule can be tried on any month first. The deduction for lost minutes can be scaled or switched off.

## 1.2.0
The system reads each device's clock and warns when it is wrong, on the dashboard, on the Devices page, and by notification. Punches dated in the future are kept but not counted.

## 1.1.0
HR can leave a mistaken device punch out of attendance, with a reason, and take it back. How long a repeat punch is ignored after check-in is now a setting.

## 1.0.0
Production setup: container images, HTTPS, daily verified backups with restore, release workflow, sample data, and documentation. Sessions survive an API restart, and layouts fit narrow screens.

## 0.13
- 0.13.2: The sync service includes its packages, survives devices that stop answering, and no longer loses messages that the network joins together.
- 0.13.1: Selection lists can find any employee, not only the first 100.
- 0.13.0: Reports with Excel and PDF export.

## 0.12.0
Dashboard with live figures, alerts, and caching.

## 0.11.0
Monthly payroll, payslips, and locking.

## 0.10.0
Penalties with approval, and salary advances.

## 0.9.0
Leave and permission requests with balances.

## 0.8.0
Live notifications.

## 0.7.0
ZKTeco devices, punch intake, and the sync service.

## 0.6.0
Attendance calculation.

## 0.5.0
Shifts, schedules, and holidays.

## 0.4.0
Employees and their documents.

## 0.3.0
Branches, departments, positions, and grades.

## 0.2.0
Sign-in, roles, and the audit log.

## 0.1.0
Project setup and CI.
