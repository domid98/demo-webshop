// Minimal API client settings for the demo mobile app.

const API_BASE_URL = 'https://api.example.com/v1';
const TIMEOUT_MS = 10000;

function buildUrl(path, params = {}) {
  const url = new URL(path.replace(/^\//, ''), API_BASE_URL + '/');
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

module.exports = { API_BASE_URL, TIMEOUT_MS, buildUrl };
