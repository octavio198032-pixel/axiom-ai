# Corrección de sesiones y auditoría durable

Fecha: 2026-12-18  
Rama: `feat/supabase-dev-integration`

## Problema reproducido

El backend generaba tokens HMAC sin identificador único (`jti`), añadía los tokens cerrados solo a un `Set` en memoria y no utilizaba los métodos de revocación durable existentes en `PostgresPlatformStore`. Del mismo modo, los eventos HTTP se mantenían únicamente en `auditLogStore`, aunque PostgreSQL ya disponía de `immutable_audit_logs`.

El efecto era que un reinicio o una segunda réplica podía aceptar una sesión cerrada y perder los eventos de auditoría generados desde el servidor.

## Corrección mínima aplicada

- `signSessionToken()` genera un `jti` UUID por defecto y conserva un `jti` proporcionado explícitamente.
- La guarda HTTP consulta `isSessionRevoked()` cuando el store durable implementa el método; los tokens antiguos sin `jti` no se aceptan en ese camino.
- Logout mantiene la revocación local como optimización y además llama a `revokeSession()` con organización, usuario y expiración.
- `addAuditEvent()` conserva el fallback en memoria para modo local y persiste en PostgreSQL cuando `addAuditLog()` está disponible.
- `GET /api/audit-log` lee del store durable cuando `listAuditLog()` está disponible.
- Los stores inyectados parciales de pruebas siguen siendo compatibles mediante comprobación de métodos.
- Cada solicitud autenticada revalida la membresía y el rol actual mediante `AuthTeamService`; una baja devuelve 401 y una degradación de rol se aplica inmediatamente.
- `NODE_ENV=staging` y `NODE_ENV=preview` ya no aceptan el secreto de desarrollo implícito y exigen un `SESSION_SECRET` de al menos 32 caracteres.

## Validación

- `npm run check`: correcto.
- `npm run build`: correcto.
- `npm test`: **126 pasados, 0 fallos, 14 omitidos**.
- Regresión añadida: los tokens nuevos contienen un `jti` UUID verificable.
- Regresión añadida: un cambio de rol deja de autorizar operaciones administrativas sin reemitir el token.
- Regresiones añadidas: staging y preview rechazan secretos ausentes o cortos.
- `git diff --check`: correcto.

Los 14 tests omitidos no representan una validación de producción: requieren `DATABASE_URL`, Docker real o una imagen Docker fijada por digest. La suite RLS de Supabase producción continúa bloqueada por la ausencia de la migración 005, documentada en `docs/supabase/SUPABASE_INTEGRATION.md`.

## Riesgos aún abiertos

La revalidación consulta la función SQL de identidad existente y queda pendiente ejecutarla contra PostgreSQL gestionado con `DATABASE_URL` real. También sigue pendiente endurecer el bootstrap RLS basado en GUC, exigir TLS de base de datos remoto y completar los tests omitidos de Docker/Supabase.
