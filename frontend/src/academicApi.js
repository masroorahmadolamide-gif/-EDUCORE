import API_BASE_URL, { fetchWithTimeout } from './api';

export async function requestAcademic(path, { method = 'GET', body, signal } = {}, onSessionExpired) {
  const token = localStorage.getItem('educoreToken');
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetchWithTimeout(`${API_BASE_URL}/academic${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal
  });
  const data = await response.json().catch(() => ({}));

  if (response.status === 401) {
    onSessionExpired?.();
    throw new Error(data.message || 'Your session expired. Sign in again to continue.');
  }
  if (!response.ok) throw new Error(data.message || 'The academic request could not be completed.');
  return data;
}
