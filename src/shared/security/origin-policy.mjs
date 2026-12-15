export function resolveCorsOrigin(requestOrigin, allowedOrigins = []) {
  if (!requestOrigin || !allowedOrigins.includes(requestOrigin)) return null;
  return requestOrigin;
}
