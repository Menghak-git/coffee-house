import axios from 'axios'; import { io } from 'socket.io-client';
// In development leave VITE_API_URL empty (Vite proxies /api). In production set it to your backend, e.g. https://api.yourdomain.com
const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
export const asset = (u) => (u && u.startsWith('/') ? API + u : u);   // product images live on the backend server
const api = axios.create({ baseURL: API + '/api' });
api.interceptors.request.use((c) => { const t = localStorage.getItem('token'); if (t) c.headers.Authorization = `Bearer ${t}`; return c; });
api.interceptors.response.use((r) => r, (e) => { if (e.response?.status === 401 && localStorage.getItem('token')) { localStorage.removeItem('token'); localStorage.removeItem('user'); location.href = '/account'; } return Promise.reject(e); });
export const errMsg = (e) => e.response?.data?.error || e.message;
export const money = (n) => '$' + Number(n || 0).toFixed(2);
export const connectSocket = () => io(API || '/', { auth: { token: localStorage.getItem('token') } });
export async function download(url, filename) {
  const r = await api.get(url, { responseType: 'blob' }); const a = document.createElement('a');
  a.href = URL.createObjectURL(r.data); a.download = filename; a.click(); URL.revokeObjectURL(a.href);
}
export default api;
