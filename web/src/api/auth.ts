import { api } from './client';
import type { User } from '../types';

export interface LoginResponse {
  token: string;
  user: User;
}

export const authApi = {
  login(email: string, password: string): Promise<LoginResponse> {
    return api.post('/api/auth/login', { email, password }).then((r) => r.data);
  },
  register(email: string, password: string): Promise<User> {
    return api.post('/api/auth/register', { email, password }).then((r) => r.data);
  },
  me(): Promise<User> {
    return api.get('/api/me').then((r) => r.data);
  },
};
