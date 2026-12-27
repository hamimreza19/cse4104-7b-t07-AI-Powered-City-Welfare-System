import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1',
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('kcws_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use((response) => {
  const body = response.data;
  return { ...response, data: body?.data ?? body };
}, (error) => {
  error.userMessage = error.response?.data?.message || error.message;
  return Promise.reject(error);
});

const authAPI = {
  login: (credentials) => api.post('/auth/login', credentials),
  register: (details) => api.post('/auth/register', details),
  me: () => api.get('/auth/me'),
  logout: () => api.post('/auth/logout'),
};

const userAPI = {
  getProfile: () => api.get('/users/profile'),
  updateProfile: (details) => api.put('/users/profile', details),
  getAreas: () => api.get('/areas'),
  getMySubmissions: (params) => api.get('/users/my-submissions', { params }),
  getNotifications: (params) => api.get('/notifications', { params }),
  subscribeArea: (areaId, topic) => api.post('/areas/subscribe', { area_id: areaId, topic }),
};

const waterloggingAPI = {
  list: (params) => api.get('/waterlogging', { params }),
  create: (formData) => api.post('/waterlogging', formData),
};

const outageAPI = {
  list: (params) => api.get('/outages', { params }),
  getObservations: (params) => api.get('/outages/observations', { params }),
  reportObservation: (details) => api.post('/outages/observations', details),
  create: (details) => api.post('/outages', details),
  publish: (id) => api.patch(`/outages/${id}/publish`),
};

const cityReportAPI = {
  list: (params) => api.get('/city-reports', { params }),
  create: (formData) => api.post('/city-reports', formData),
  updateStatus: (id, formData) => api.patch(`/city-reports/${id}/status`, formData),
};

const lostFoundAPI = {
  list: (params) => api.get('/items', { params }),
  getById: (id) => api.get(`/items/${id}`),
  create: (formData) => api.post('/items', formData),
  submitClaim: (id, formData) => api.post(`/items/${id}/claims`, formData),
};

const mapAndAdminAPI = {
  getMapIncidents: (params) => api.get('/map', { params }),
  getDashboard: () => api.get('/admin/dashboard'),
  getUsers: () => api.get('/admin/users'),
  updateUserRole: (id, role) => api.patch(`/admin/users/${id}/role`, { role }),
  updateUserStatus: (id, is_active) => api.patch(`/admin/users/${id}/status`, { is_active }),
  deleteUser: (id) => api.delete(`/admin/users/${id}`),
  getModerationLogs: (params) => api.get('/admin/logs', { params }),
};

export { authAPI, userAPI, waterloggingAPI, outageAPI, cityReportAPI, lostFoundAPI, mapAndAdminAPI };
