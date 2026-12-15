const baseUrl = process.env.HEALTHCHECK_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3000}`;
const response = await fetch(`${baseUrl}/health`);
if (!response.ok) {
  console.error(`Healthcheck falló con HTTP ${response.status}`);
  process.exit(1);
}
const payload = await response.json();
if (payload.status !== 'ok') {
  console.error('Healthcheck devolvió un estado no válido:', payload);
  process.exit(1);
}
console.log(`Healthcheck OK: ${baseUrl}/health`);
