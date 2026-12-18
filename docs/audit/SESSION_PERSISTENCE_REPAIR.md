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

## Validación

- `npm run check`: correcto.
- `npm run build`: correcto.
- `npm test`: **125 pasados, 0 fallos, 14 omitidos**.
- Regresión añadida: los tokens nuevos contienen un `jti` UUID verificable.
- `git diff --check`: correcto.

Los 14 tests omitidos no representan una validación de producción: requieren `DATABASE_URL`, Docker real o una imagen Docker fijada por digest. La suite RLS de Supabase producción continúa bloqueada por la ausencia de la migración 005, documentada en `docs/supabase/SUPABASE_INTEGRATION.md`.

## Riesgos aún abiertos

Esta corrección no resuelve todavía la revalidación de membresía/rol después de emitir el token ni los controles de acceso por propietario en todas las rutas de tareas y workflows. Esos hallazgos deben tratarse como el siguiente grupo de seguridad, sin eliminar funcionalidades ni ocultar errores.
