import { defineStrings } from '../define';

export const notifications = defineStrings(
  {
    notifications: {
      title: 'الإشعارات', open: 'الإشعارات، {{count}} غير مقروء', readAll: 'تحديد الكل كمقروء', empty: 'لا توجد إشعارات',
      types: { DEVICE_OFFLINE: 'جهاز البصمة «{{device}}» فصل اتصاله', DEVICE_ONLINE: 'جهاز البصمة «{{device}}» عاد للاتصال' },
    },
  },
  {
    notifications: {
      title: 'Notifications', open: 'Notifications, {{count}} unread', readAll: 'Mark all as read', empty: 'No notifications',
      types: { DEVICE_OFFLINE: 'Fingerprint device “{{device}}” went offline', DEVICE_ONLINE: 'Fingerprint device “{{device}}” is back online' },
    },
  },
);
