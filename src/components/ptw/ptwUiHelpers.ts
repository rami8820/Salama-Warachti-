import type { PtwPermitStatus } from '../../types';

export { PTW_STATUS_LABELS } from '../../data/seedPtw';

export const ALL_PTW_STATUSES_FILTER: Array<'all' | PtwPermitStatus> = [
  'all',
  'draft',
  'submitted',
  'under_review',
  'approved',
  'active',
  'suspended',
  'expired',
  'rejected',
  'cancelled',
  'closed',
];
