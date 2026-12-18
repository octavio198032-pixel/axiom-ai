# Informe de recuperación de AXIOM AI

**Fecha de auditoría:** 2026-12-18  
**Repositorio auditado:** `octavio198032-pixel/axiom-ai`  
**Rama auditada:** `main`  
**Commit auditado:** `58df669176fe127b430c53442d44fa4c9132c3b2`  
**Referencia de recuperación:** `recovery/pre-audit-2026-12-18-58df669`

## Estado real

AXIOM AI no está bloqueado por un fallo de CI en `main`. La ejecución remota más reciente de CI para el commit auditado pasa en los jobs de calidad, runner Docker aislado y PostgreSQL/RLS. El entorno local de auditoría no tenía `node_modules`, por lo que la suite local quedó incompleta: 80 pruebas pasaron, 19 fallaron por `ERR_MODULE_NOT_FOUND` de `pg` y 1 fue omitida. `npm run check` pasó. El build local no se ejecutó porque Vite no estaba instalado.

El despliegue a staging no está operativo. La ejecución de CD Staging para el commit auditado construyó y publicó la imagen, pero falló en `Configure SSH`; el despliegue se omitió. El workflow exige `STAGING_SSH_KEY` y `STAGING_KNOWN_HOSTS`, además de los secretos del host, usuario, archivo de entorno y registro.

El repositorio contiene una arquitectura funcional por capas, pero parte de la plataforma permanece deliberadamente limitada: varios stores son en memoria cuando no se usa PostgreSQL, el runner está cerrado por defecto, la preview es estática, la reparación requiere aprobación y las propuestas de reparación se pierden al reiniciar.

## Conteo de hallazgos

| Prioridad | Cantidad | Resumen |
|---|---:|---|
| P0 | 0 confirmado | No se observó bloqueo de CI ni vulnerabilidad del lockfile. |
| P1 | 4 | Suite local incompleta, staging bloqueado, persistencia en memoria, módulos de producto no implementados con esos nombres. |
| P2 | 5 | Limitaciones de preview, reparación, router de herramientas, delivery y ejecución fuera de CI. |
| P3 | 3 | Divergencia de ramas, PRs abiertas y matriz documental fragmentada. |

## Evidencia ejecutada

- Git remoto: `https://github.com/octavio198032-pixel/axiom-ai.git`.
- Estado de `main`: limpio y alineado con `origin/main` en el commit auditado.
- Ramas remotas: `main`, `development`, ramas de funcionalidades y ramas Dependabot.
- `npm run check`: correcto.
- `npm test` local: 80 correctas, 19 fallos por dependencia ausente `pg`, 1 omitida.
- `npm audit --package-lock-only --audit-level=moderate`: 0 vulnerabilidades.
- CI remoto del commit auditado: correcto en calidad, runner Docker y PostgreSQL/RLS.
- CD Staging remoto del commit auditado: fallo en `Configure SSH`; despliegue omitido.
- Tag de recuperación: publicado antes de modificar el repositorio.

## Módulos

| Módulo | Estado | Prioridad |
|---|---|---:|
| Project Intelligence | Funcional y verificado por pruebas unitarias/API | P2 |
| Strategic Planner | Pendiente; no existe módulo dedicado confirmado | P1 |
| Autonomous Core | Pendiente; no existe módulo dedicado confirmado | P1 |
| Agent Orchestrator | Funcional con limitaciones; planifica y ejecuta ciclo controlado | P2 |
| Capability Manager | Funcional con limitaciones; propone y exige aprobación | P2 |
| Model Router | Funcional con limitaciones; selección local por configuración | P2 |
| Tool Router | Pendiente; no existe módulo dedicado confirmado | P1 |
| Execution Engine | Parcialmente implementado; runner Docker integrado y cerrado por defecto | P1 |
| Sandbox Manager | Parcialmente implementado; adaptador y snapshots, no runtime persistente | P1 |
| Verification Engine | Funcional con limitaciones; preflight no equivale a ejecución real | P2 |
| Self-Repair Engine | Parcialmente implementado; propone/aplica parches aprobados | P1 |
| Event Engine | Parcial; hay outbox y auditoría, sin motor dedicado confirmado | P2 |
| Workflow Engine | Parcialmente implementado; grafo/estado y persistencia opcional | P2 |
| Delivery Engine | No funcional en staging verificado; CD bloqueado por secretos | P1 |
| Audit Engine | Funcional con limitaciones; logs y SAST, sin auditoría operacional completa | P2 |

## Orden de recuperación

1. Configurar y validar secretos de staging sin modificar el código.
2. Ejecutar la suite completa después de instalar exactamente el lockfile en un entorno controlado.
3. Separar explícitamente los caminos en memoria y PostgreSQL en contratos de disponibilidad.
4. Persistir propuestas, aprobaciones, tareas y eventos antes de habilitar operación multiinstancia.
5. Definir el alcance de los módulos aún no existentes y evitar presentar componentes visuales como funcionalidad autónoma.
6. Repetir auditoría de integración y seguridad tras cada reparación.

No se implementaron reparaciones en esta fase.
