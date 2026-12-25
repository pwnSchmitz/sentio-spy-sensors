import { api } from './client';
import type { Stats } from '../types';

export const statsApi = {
  overview(): Promise<Stats> {
    return api.get('/api/stats').then((r) => r.data);
  },
};
