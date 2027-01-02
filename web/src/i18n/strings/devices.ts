import { defineStrings } from '../define';

export const devices = defineStrings(
  {
    devices: {
      title: 'أجهزة البصمة', devices: 'الأجهزة', keys: 'مفاتيح API', unmatched: 'بصمات بلا موظف', ip: 'عنوان IP', port: 'المنفذ', serial: 'الرقم التسلسلي', online: 'متصل', offline: 'غير متصل', lastSeen: 'آخر اتصال', never: 'لم يتصل بعد', id: 'معرّف الجهاز', clock: 'ساعة الجهاز', clockAhead: 'الساعة متقدمة {{time}}', clockBehind: 'الساعة متأخرة {{time}}', clockHint: 'اضبط التاريخ والوقت من قائمة الجهاز. البصمات المسجلة بوقت سابق لأوانه لا تُحتسب.',
      sync: 'مزامنة الآن', syncRequested: 'ستبدأ المزامنة خلال لحظات', newKey: 'مفتاح جديد', keyName: 'اسم المفتاح', keyOnce: 'انسخ المفتاح الآن. لن يظهر مرة أخرى.', revoke: 'إلغاء المفتاح', revoked: 'ملغى', lastUsed: 'آخر استخدام', number: 'الرقم على الجهاز', count: 'عدد البصمات', lastPunch: 'آخر بصمة',
      unmatchedHint: 'اكتب الرقم في ملف الموظف، فتُنسب إليه هذه البصمات تلقائيًا.',
    },
    settings: { deviceClockToleranceMinutes: 'أقصى فرق مسموح في ساعة جهاز البصمة (دقيقة)', deviceUserPhotos: 'عرض صورة المستخدم من جهاز البصمة كصورة شخصية للموظف' },
    errors: { DEVICE_INACTIVE: 'الجهاز موقوف في النظام', DEVICE_HAS_RECORDS: 'للجهاز سجلات في فرعه الحالي. أضفه كجهاز جديد بدلًا من نقله.' },
  },
  {
    devices: {
      title: 'Fingerprint devices', devices: 'Devices', keys: 'API keys', unmatched: 'Unmatched punches', ip: 'IP address', port: 'Port', serial: 'Serial number', online: 'Online', offline: 'Offline', lastSeen: 'Last contact', never: 'No contact yet', id: 'Device ID', clock: 'Device clock', clockAhead: 'Clock {{time}} ahead', clockBehind: 'Clock {{time}} behind', clockHint: 'Set the date and time in the device menu. Punches dated in the future do not count.',
      sync: 'Sync now', syncRequested: 'The sync will start in a moment', newKey: 'New key', keyName: 'Key name', keyOnce: 'Copy the key now. It will not be shown again.', revoke: 'Revoke key', revoked: 'Revoked', lastUsed: 'Last used', number: 'Device number', count: 'Punches', lastPunch: 'Last punch',
      unmatchedHint: 'Enter the number in the employee’s record, and these punches move to them automatically.',
    },
    settings: { deviceClockToleranceMinutes: 'Largest allowed error of a device clock (minutes)', deviceUserPhotos: 'Use the user photo on the fingerprint device as the profile picture' },
    errors: { DEVICE_INACTIVE: 'This device is turned off in the system', DEVICE_HAS_RECORDS: 'This device has records in its current branch. Add it as a new device instead of moving it.' },
  },
);
