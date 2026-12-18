# Inventario de errores y observaciones

## P1

| ID | Error | Archivo/módulo | Causa raíz | Consecuencia | Solución recomendada |
|---|---|---|---|---|---|
| ERR-001 | La suite local no termina correctamente | `package.json`, entorno de ejecución | `node_modules` no está instalado; imports de `pg` fallan | 19 casos no llegan a ejecutarse | Ejecutar `npm ci` en un entorno controlado y repetir la suite; no cambiar dependencias sin evidencia. |
| ERR-002 | El build local no fue verificable | `package.json`, Vite | Vite no está instalado en el entorno local | No hay evidencia local de compilación | Ejecutar `npm ci` y `npm run build`; CI remoto ya demuestra el build del commit. |
| ERR-003 | CD Staging falla antes de desplegar | `.github/workflows/cd-staging.yml` | Faltan `STAGING_SSH_KEY` y `STAGING_KNOWN_HOSTS` en el entorno de GitHub | La imagen se publica, pero no se conecta al host | Configurar secretos y validar host/usuario/env/registro; repetir workflow manualmente. |
| ERR-004 | El comportamiento depende de stores en memoria | `server.mjs`, servicios de memoria | Fallbacks `Map`/`Set` conviven con PostgreSQL | Reinicios y múltiples instancias pueden perder estado | Hacer explícito el modo soportado o completar persistencia para tareas, propuestas, workflows y eventos. |
| ERR-005 | Módulos declarados no existen como componentes dedicados | Arquitectura y nombres solicitados | No hay archivos dedicados confirmados para Strategic Planner, Autonomous Core, Tool Router y Delivery Engine | La interfaz o documentación puede sobredeclarar capacidades | Crear contratos y pruebas solo después de aprobar el alcance de implementación. |

## P2

| ID | Error | Archivo/módulo | Causa raíz | Consecuencia | Solución recomendada |
|---|---|---|---|---|---|
| ERR-006 | Preview no es ejecución interactiva | `services/preview/preview-renderer.mjs`, `docs/PHASE4_PREVIEW_REPAIR.md` | El renderer genera HTML estático y no HMR | No valida comportamiento real del frontend | Mantener el contrato estático hasta disponer de runner efímero aislado y proxy autenticado. |
| ERR-007 | Reparación no es autónoma | `services/repair/repair-advisor.mjs`, `services/generation/generation-pipeline.mjs` | Solo propone/aplica parches bajo aprobación | No existe autocorrección sin control | Persistir propuestas, hashes y resultados; exigir revalidación posterior. |
| ERR-008 | Preflight no equivale a build/test | `services/verification/verification-engine.mjs` | La verificación estática no ejecuta artefactos | Riesgo de interpretar un estado estático como validado | Mantener estados separados y adjuntar evidencia firmada del runner. |
| ERR-009 | Persistencia de reservas y eventos no cubre todo el ciclo | `services/persistence/postgres-budget-repository.mjs`, `docs/PLAN_BUDGET_RESERVATIONS.md` | El plan documenta liquidación y reconciliación aún incompletas | Riesgo de reservas huérfanas o ledger inconsistente | Completar transacciones y pruebas de concurrencia antes de producción. |
| ERR-010 | No hay motor dedicado de eventos/auditoría operacional | `server.mjs`, `services/governance` | Hay stores y outbox, pero no un Event Engine aislado | Menor trazabilidad multiinstancia | Definir contrato durable de eventos, consumidores e idempotencia. |

## P3

| ID | Error | Evidencia | Consecuencia | Solución recomendada |
|---|---|---|---|---|
| ERR-011 | `development` diverge de `main` en tres commits | `git diff origin/main...origin/development` | Cambios de contratos y documentación no están en producción | Riesgo de comparar ramas como si fueran equivalentes | Definir política de promoción y registrar la base de auditoría por rama. |
| ERR-012 | Hay cinco PRs Dependabot abiertas | PR 8, 9, 10, 11 y 12 | Mantenimiento pendiente | Aumenta deuda de dependencias/acciones | Revisar y fusionar de forma separada, con CI por PR. |
| ERR-013 | Documentación de auditoría está repartida en varias rutas | `docs/audit`, `docs/auditoria`, raíz `docs` | No existe una única matriz de estado en `main` | Dificulta conocer el estado real | Mantener un índice de auditoría y actualizarlo con cada cambio. |

## Evidencia no disponible

No se encontró un checkout o artefacto del proyecto cargado en Manus dentro del sandbox. La lista de archivos de la tarea solo contiene el texto de instrucciones y no permitió inspeccionar un workspace Manus. Por ello no se declara una diferencia de archivos Manus/GitHub ni un error de consola del navegador.
