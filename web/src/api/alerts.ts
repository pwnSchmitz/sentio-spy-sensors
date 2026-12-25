import { api } from './client';
import type { Alert } from '../types';

export const alertsApi = {
  list(): Promise<Alert[]> {
    return api.get('/api/alerts').then((r) => r.data);
  },
  acknowledge(id: number): Promise<{ id: number; acknowledged: boolean }> {
    return api.patch(`/api/alerts/${id}/ack`).then((r) => r.data);
  },
};
