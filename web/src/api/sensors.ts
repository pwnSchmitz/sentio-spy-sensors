import { api } from './client';
import type { Device, TelemetryPoint } from '../types';

export interface CreateSensorInput {
  device_key: string;
  name: string;
  location?: string;
  metadata?: Record<string, unknown>;
}

export const sensorsApi = {
  list(): Promise<Device[]> {
    return api.get('/api/sensors').then((r) => r.data);
  },
  create(input: CreateSensorInput): Promise<Device> {
    return api.post('/api/sensors', input).then((r) => r.data);
  },
  remove(id: number): Promise<void> {
    return api.delete(`/api/sensors/${id}`).then((r) => r.data);
  },
  setEnabled(id: number, enabled: boolean): Promise<Device> {
    return api.patch(`/api/sensors/${id}`, { enabled }).then((r) => r.data);
  },
  telemetry(id: number, metric: string, from?: string, to?: string): Promise<TelemetryPoint[]> {
    const params: Record<string, string> = { metric };
    if (from) params.from = from;
    if (to) params.to = to;
    return api.get(`/api/sensors/${id}/telemetry`, { params }).then((r) => r.data);
  },
};
