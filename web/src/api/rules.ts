import { api } from './client';
import type { Condition, Metric, Rule } from '../types';

export interface CreateRuleInput {
  device_id: number;
  metric: Metric;
  condition: Condition;
  threshold: number;
}

export const rulesApi = {
  list(): Promise<Rule[]> {
    return api.get('/api/rules').then((r) => r.data);
  },
  create(input: CreateRuleInput): Promise<Rule> {
    return api.post('/api/rules', input).then((r) => r.data);
  },
  setEnabled(id: number, enabled: boolean): Promise<{ id: number; enabled: boolean }> {
    return api.patch(`/api/rules/${id}`, { enabled }).then((r) => r.data);
  },
  remove(id: number): Promise<void> {
    return api.delete(`/api/rules/${id}`).then((r) => r.data);
  },
};
