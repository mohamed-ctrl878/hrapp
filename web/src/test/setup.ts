import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';
import '../i18n';

// Pages are lazy-loaded, and the first import can be slow on a busy machine.
configure({ asyncUtilTimeout: 8000 });
afterEach(cleanup);
// jsdom has no object URLs.
URL.createObjectURL ??= () => 'blob:test';
URL.revokeObjectURL ??= () => undefined;
