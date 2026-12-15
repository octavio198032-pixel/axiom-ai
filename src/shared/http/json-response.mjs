export function sendJson(res, statusCode, data, { origin = null } = {}) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
  if (origin) headers['Access-Control-Allow-Origin'] = origin;
  res.writeHead(statusCode, headers);
  res.end(JSON.stringify(data));
}
