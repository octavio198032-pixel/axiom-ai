# Plan de recuperación

## Fase 0: conservar el estado

- Mantener congeladas funcionalidades, arquitectura, base de datos, infraestructura y eliminación de archivos.
- Conservar el tag `recovery/pre-audit-2026-12-18-58df669`.
- No hacer force push ni reescribir `main`.
- Tratar la rama `development` como línea distinta hasta definir promoción.

## Fase 1: cerrar la evidencia de ejecución

1. Ejecutar `npm ci` en un entorno de diagnóstico separado.
2. Ejecutar `npm run check`, `npm test`, `npm run build` y `npm audit --audit-level=high`.
3. Comparar resultados con CI en el mismo SHA.
4. Registrar el número final de casos, fallos, omitidos y duración.

**Criterio de salida:** suite local reproducible y sin fallos de infraestructura.

## Fase 2: desbloquear staging sin código

1. Configurar `STAGING_SSH_KEY` y `STAGING_KNOWN_HOSTS`.
2. Validar `STAGING_HOST`, `STAGING_USER`, `STAGING_ENV_FILE`, `STAGING_REGISTRY_USER` y `STAGING_REGISTRY_TOKEN`.
3. Ejecutar CD Staging desde el SHA auditado.
4. Confirmar login, healthcheck y logs del contenedor.
5. Documentar rollback probado.

**Criterio de salida:** workflow exitoso y evidencia de `/health` en staging.

## Fase 3: decidir el modelo de persistencia

1. Inventariar rutas que usan fallback en memoria.
2. Definir qué entidades requieren durabilidad: tareas, workflows, propuestas, reparaciones, operaciones, presupuestos, notificaciones y auditoría.
3. Completar repositorios y migraciones solo con un diseño aprobado.
4. Añadir pruebas de reinicio, concurrencia, idempotencia y RLS.

**Criterio de salida:** no se presenta el modo memoria como multiinstancia.

## Fase 4: validar límites de arquitectura

1. Mantener como pendientes Strategic Planner, Autonomous Core, Tool Router y Delivery Engine hasta definir contratos.
2. Añadir pruebas de integración antes de separar módulos.
3. Verificar que cada capability visual tenga endpoint y persistencia o se marque como demo.
4. Mantener preview estática y preflight separados de ejecución real.

**Criterio de salida:** matriz de implementación alineada con código, pruebas y despliegue.

## Fase 5: completar ciclos críticos

1. Persistir propuestas y aprobaciones.
2. Completar liquidación y expiración de reservas.
3. Garantizar que ledger y reserva se actualicen en una sola transacción.
4. Mantener aprobación humana, hashes base y revalidación posterior.

**Criterio de salida:** pruebas de fallo, reintento, reinicio y concurrencia pasan.

## Orden de reparación

`ERR-001/002` → `ERR-003` → `ERR-004` → `ERR-009` → `ERR-005` → `ERR-006/007/008` → `ERR-010/011/012/013`.

Este plan no autoriza todavía cambios de aplicación. Cada fase debe producir evidencia antes de la siguiente.
