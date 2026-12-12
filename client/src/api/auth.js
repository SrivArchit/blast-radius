import api from './client';

// POST /api/auth/register -> { token, user: { id, email } }
export async function register(email, password) {
  const res = await api.post('/auth/register', { email, password });
  return res.data;
}

// POST /api/auth/login -> { token, user: { id, email } }
export async function login(email, password) {
  const res = await api.post('/auth/login', { email, password });
  return res.data;
}

// GET /api/auth/me -> { user: { id, email } }
export async function me() {
  const res = await api.get('/auth/me');
  return res.data;
}
