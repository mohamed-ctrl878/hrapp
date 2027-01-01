import { defineStrings } from '../define';

export const notifications = defineStrings(
  {
    notifications: {
      title: 'الإشعارات', open: 'الإشعارات، {{count}} غير مقروء', readAll: 'تحديد الكل كمقروء', empty: 'لا توجد إشعارات',
      types: { DEVICE_OFFLINE: 'جهاز البصمة «{{device}}» فصل اتصاله', DEVICE_ONLINE: 'جهاز البصمة «{{device}}» عاد للاتصال', DEVICE_CLOCK_AHEAD: 'ساعة جهاز البصمة «{{device}}» متقدمة. الفرق بالدقائق: {{minutes}}', DEVICE_CLOCK_BEHIND: 'ساعة جهاز البصمة «{{device}}» متأخرة. الفرق بالدقائق: {{minutes}}' },
    },
  },
  {
    notifications: {
      title: 'Notifications', open: 'Notifications, {{count}} unread', readAll: 'Mark all as read', empty: 'No notifications',
      types: { DEVICE_OFFLINE: 'Fingerprint device “{{device}}” went offline', DEVICE_ONLINE: 'Fingerprint device “{{device}}” is back online', DEVICE_CLOCK_AHEAD: 'The clock of fingerprint device “{{device}}” is ahead. Minutes: {{minutes}}', DEVICE_CLOCK_BEHIND: 'The clock of fingerprint device “{{device}}” is behind. Minutes: {{minutes}}' },
    },
  },
);
