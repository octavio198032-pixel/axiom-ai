# AXIOM AI — Plataforma de ingeniería asistida por IA

Prototipo funcional de una plataforma de ingeniería asistida por IA. Incluye API HTTP en Node.js, autenticación por tokens HMAC, análisis heurístico AST/SAST, gestión de participantes, snapshots en memoria y registro de consumo en memoria.

> **Estado:** prototipo técnico reforzado; no es todavía un SaaS listo para producción. Las pruebas AST/SAST son heurísticas, los snapshots y créditos actuales se almacenan en memoria, y no existe un despliegue real a GitHub/producción.

## Correcciones de hardening incluidas

- El login en modo memoria ignora un `orgId` enviado por el cliente y conserva la organización registrada.
- El registro público genera una organización nueva y no acepta un `orgId` arbitrario.
- El SAST detecta secretos Stripe, AWS, GitHub y genéricos, además de traversal con separadores Windows.
- La aprobación no permite overrides desde el cuerpo de la solicitud y exige rol `owner` o `admin`.
- La aprobación queda bloqueada hasta que SAST, RLS y smoke tests estén verificados.
- Un rollback con snapshot inexistente responde `404` y no registra crédito.

Las verificaciones RLS y smoke todavía no tienen implementación real en este prototipo. Por eso una propuesta nueva queda bloqueada hasta completar esas integraciones.

## Funcionalidades presentes

- Registro e inicio de sesión con hash de contraseña `scrypt`.
- Tokens de sesión HMAC-SHA256 con expiración.
- Protección de rutas privadas y controles RBAC básicos.
- Análisis de archivos y grafo de dependencias aproximado (no parser AST completo).
- Escaneo SAST heurístico de secretos, rutas inseguras y límites de entrada.
- Propuestas con aprobación explícita y creación de snapshots simulados.
- Gestión de participantes por proyecto.
- Libro de créditos en memoria.
- Esquema PostgreSQL con políticas RLS para las tablas organizacionales indicadas.
- Interfaz React en `src/components/`.

## Estructura real

- `server.mjs`: servidor HTTP y API.
- `services/auth/auth-team-service.mjs`: registro, login, hash de contraseñas, tokens y roles.
- `services/ast/ast-graph-builder.mjs`: grafo heurístico de imports y funciones.
- `services/security/sast-scanner.mjs`: escáner heurístico de seguridad.
- `services/sandbox/snapshot-branch-service.mjs`: snapshots y rollback en memoria.
- `services/governance/credit-ledger-service.mjs`: libro de créditos en memoria.
- `services/i18n/bilingual-copy.mjs`: textos ES/EN.
- `routes/auth-team.routes.mjs`: controladores auxiliares de autenticación/equipo.
- `db/schema.sql`: esquema PostgreSQL y políticas RLS.
- `src/components/`: componentes React disponibles.
- `test/platform-e2e.test.mjs`: pruebas de integración y seguridad.
- `docs/ARQUITECTURA_Y_PANTALLAS.md`: arquitectura y límites actuales.

## Requisitos

- Node.js 20 o superior.
- npm.
- PostgreSQL solo si se conecta el servicio de persistencia (la configuración actual todavía requiere completar integración y validación de RLS).

## Instalación y pruebas

```bash
npm install
npm test
npm start
```

API por defecto: `http://localhost:3000`

## Variables de entorno

Copia `.env.example` a `.env` y configura los valores en tu entorno. No subas secretos al repositorio.

- `PORT`: puerto HTTP (por defecto 3000).
- `SESSION_SECRET`: secreto HMAC. En producción es obligatorio y debe tener al menos 32 caracteres aleatorios.
- `ALLOWED_ORIGINS`: lista separada por comas de orígenes web autorizados, por ejemplo `https://app.example.com`.

## Endpoints principales

- `GET /health`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/workspace/analyze` (autenticado)
- `POST /api/proposals/:id/approve` (autenticado y rol permitido)
- `POST /api/projects/:id/rollback` (autenticado y rol permitido)
- `GET|POST /api/projects/:id/members`
- `GET /api/credits` (autenticado)

## Límites y próximos pasos obligatorios

1. Persistir usuarios, organizaciones, proyectos, propuestas, snapshots y créditos en PostgreSQL.
2. Aplicar y probar RLS con usuarios reales de base de datos; el campo `rlsVerified` permanece `false` hasta completar esa verificación.
3. Reemplazar el análisis AST basado en expresiones regulares por un parser real por lenguaje.
4. Añadir ejecución de tests en contenedores aislados, con límites de CPU, memoria, tiempo y red.
5. Implementar almacenamiento real de snapshots y rollback verificable.
6. Integrar GitHub App/OAuth, creación real de ramas y Pull Requests.
7. Implementar rate limiting, recuperación de contraseña, MFA, revocación de sesiones y auditoría verificable.
8. Aplicar pruebas de autorización por organización y proyecto a cada endpoint.
9. Implementar un frontend compilable y servido mediante un pipeline de build (este ZIP contiene componentes React, no una aplicación frontend empaquetada).
10. Configurar CI/CD, observabilidad, backups y revisión de seguridad antes de producción.

## Seguridad

No uses credenciales reales en pruebas. No despliegues con el secreto de desarrollo. No expongas el servidor directamente a Internet hasta completar los controles pendientes.
