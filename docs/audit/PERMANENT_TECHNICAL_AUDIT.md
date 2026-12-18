# Auditor técnico permanente de AXIOM AI

## Propósito

Este registro aplica el protocolo de auditoría definido en `PROMPT 9`. Ningún cambio se considera terminado sin inspección de archivos, compatibilidad, pruebas, revisión de seguridad y clasificación explícita de riesgos y pendientes.

## Auditoría de la integración de Fase 6

**Fecha:** 2026-12-18
**Commit base auditado:** `0df397ebdab0b508b3ba9e11709ccfc557af502d`
**Alcance:** ciclo controlado de validación, runner aislado y reparación aprobada con hashes.

### Archivos modificados

- `server.mjs`: endpoints `/cycle` y `/repair-approval`; almacenamiento temporal de propuestas y comprobación de hashes.
- `services/engine/task-engine.mjs`: estado de ejecución y aplicación explícita de artefactos aprobados.
- `test/phase6-api.test.mjs`: prueba de integración del ciclo sin runner y reparación aprobada.
- `docs/PHASE6_VALIDATION_REPAIR_CYCLE.md`: contrato y limitaciones de la fase.

### Dependencias y compatibilidad

- Compatible con `TaskEngine`, `PreflightVerificationEngine`, `SandboxAdapter` y `GenerationPipeline` existentes.
- Conserva persistencia PostgreSQL, autenticación, rate limiting, frontend y endpoints de las fases anteriores.
- No se adoptó el `server.mjs` reducido del ZIP de Fase 6 porque eliminaba módulos y contratos existentes.
- Las propuestas y aprobaciones siguen en memoria de proceso; esto es una limitación conocida y no una persistencia durable.

### Pruebas ejecutadas

- `npm test`: **122 correctas, 0 fallos y 14 omitidas por ausencia de dependencias opcionales** (136 casos descubiertos).
- Prueba unitaria del motor y sandbox: incluida en la suite completa, correcta.
- Pruebas de integración/API: correctas, incluida `test/phase6-api.test.mjs`.
- Regresión de plataforma, contratos, persistencia, seguridad y E2E: correctas dentro de la suite completa.
- `npm run check`: correcto.
- `npm run build`: correcto.
- `git diff --check`: correcto.
- Revisión de secretos del diff: sin credenciales detectadas.
- CI GitHub para el commit Fase 6: correcto.
- Auditoría posterior del entorno con variables `OPENAI_*` configuradas: inicialmente una prueba intentó usar el proveedor externo y falló por red. Tras aislar la prueba de persistencia con un orquestador determinista inyectado, la suite pasó sin realizar llamadas externas.

### Funcionamiento real demostrado

- El ciclo estático devuelve `awaiting_runner` cuando no existe un runner configurado.
- La aprobación exige `confirm: true`, `proposalId`, autorización, hashes base coincidentes y parches existentes bajo `src/`.
- La reparación no se aplica automáticamente.
- La tarea vuelve a `generated` y requiere una nueva validación.

### Problemas detectados y corregidos

1. La aprobación fallaba después de un ciclo estático exitoso porque `preflight_passed` no admitía reparaciones. Se corrigió permitiendo reparación aprobada desde ese estado y se repitieron las 79 pruebas.
2. El ZIP de Fase 6 incluía un servidor reducido incompatible con la arquitectura actual. Se descartó el reemplazo ciego y se integraron únicamente los cambios compatibles.
3. La prueba de persistencia podía depender accidentalmente de credenciales `OPENAI_*` del entorno y llamar a un proveedor real. Se corrigió inyectando un orquestador determinista en esa prueba.
4. `test/phase2-api.test.mjs` esperaba `200 execution_failed` aunque el contrato vigente devuelve `503 awaiting_runner` sin sandbox. Se actualizó la aserción para no presentar la falta de runner como ejecución real.

### Problemas pendientes

1. **CD Staging bloqueado:** faltan `STAGING_SSH_KEY` y `STAGING_KNOWN_HOSTS`; deben configurarse también los demás secretos de destino antes de demostrar despliegue real.
2. Las propuestas de reparación son temporales y se pierden al reiniciar; falta persistencia multiinstancia.
3. El runner Docker real no está configurado en el entorno local; el ciclo local demuestra el bloqueo seguro, no una ejecución real de build/test del artefacto generado.
4. No se declara producción preparada: faltan evidencias de despliegue Staging exitoso, recuperación y operación persistente.

### Riesgos y deuda técnica

- La memoria de proceso puede perder aprobaciones y propuestas durante un reinicio.
- El despliegue depende de secretos y un host externo no disponibles en esta sesión.
- El estado remoto de CD no debe confundirse con CI: CI pasa, CD Staging permanece fallido por configuración.

## Regla operativa futura

Para cada cambio nuevo se actualizarán: archivos afectados, dependencias, pruebas unitarias/integración/regresión, seguridad, persistencia, funcionamiento real, problemas corregidos, pendientes, riesgos y deuda técnica. Un bloqueo externo se documentará como `BLOQUEADO`, no como funcionalidad completada.

## Auditoría de la corrección del CD Staging

En la rama `development` se modificó `.github/workflows/cd-staging.yml` para validar los siete secretos requeridos antes del login en GHCR y antes de construir/publicar la imagen. La corrección evita publicar una imagen cuando el despliegue no puede continuar y muestra todos los secretos ausentes en un único error. Se eliminaron las comprobaciones duplicadas posteriores; la conexión SSH y el despliegue siguen requiriendo los mismos valores y no se simulan.

La suite local quedó en 122 pruebas correctas, 0 fallos y 14 omitidas opcionales; `npm run check`, `npm run build` y `git diff --check` fueron correctos. La validación de workflow se hizo estructuralmente porque el entorno no dispone de `actionlint` ni de PyYAML. El despliegue real permanece bloqueado hasta configurar los secretos del entorno `staging` y disponer del host remoto.

## Auditoría del primer incremento de Etapa 1 — Core Architecture

**Fecha:** 2026-12-18
**Base auditada:** `65da7c2` en `development`, con recovery remoto `recovery/stage1-core-architecture-pre-20261218`
**Alcance:** contratos transversales de contexto, auditoría, logging y versionado conectados al API Gateway existente.

### Archivos modificados

- `src/app/core-contracts.mjs`: contratos inmutables `RequestContext` y `AuditEvent`, logger estructurado inyectable y versión `v1`.
- `src/app/index.mjs`: exportación pública de los contratos de aplicación.
- `server.mjs`: crea contexto por petición, devuelve `X-Request-Id` y `X-API-Version`, y reutiliza el request ID en el manejo de errores.
- `package.json`: incluye el nuevo módulo en `npm run check`.
- `test/unit/core-contracts.test.mjs`: pruebas unitarias de validación, aislamiento tenant, inmutabilidad y logger.
- `test/contract/health.test.mjs`: regresión HTTP de headers de versión e identidad.
- `docs/planning/IMPLEMENTATION_STATUS.md` y `docs/audit/ARCHITECTURE_STATUS.md`: evidencia y límites actualizados.

### Dependencias, compatibilidad y seguridad

- Se mantuvieron `AuthTeamService`, RBAC, aislamiento por organización, stores, repositorios y rutas existentes; no se reemplazó `server.mjs`.
- El contexto no acepta un request ID arbitrario desde cabeceras del cliente: cada petición recibe un UUID generado por el servidor.
- Los eventos de auditoría exigen organización y acción válida, y sus registros quedan congelados para evitar mutación accidental.
- El logger usa un sink inyectable para pruebas y conserva logging JSON; no se añadieron secretos ni llamadas a proveedores externos.

### Pruebas ejecutadas

- Dirigidas: `node --test test/unit/core-contracts.test.mjs test/contract/health.test.mjs`: **4 correctas, 0 fallos**.
- Regresión: `npm test`: **139 casos descubiertos, 125 correctos, 0 fallos y 14 omitidos** por PostgreSQL/Docker opcionales.
- `npm run check`: correcto.
- `npm run build`: correcto.
- `git diff --check`: correcto.
- Revisión de cambios y secretos: sin credenciales detectadas; los únicos archivos nuevos son el contrato y sus pruebas.

### Funcionamiento real demostrado

- El servidor HTTP real devuelve `X-API-Version: v1` y un `X-Request-Id` válido en `/health`.
- El mismo request ID se conserva en errores HTTP estructurados y en su registro JSON.
- La persistencia PostgreSQL y el runner Docker no fueron simulados; las pruebas que requieren esos servicios permanecen omitidas cuando no están configurados.

### Problemas detectados y corregidos

1. El gateway no tenía un contrato transversal explícito para correlacionar petición, tenant y error. Se corrigió con `core-contracts.mjs` y se conectó al gateway actual.
2. La comprobación estándar no validaba el nuevo módulo. Se corrigió `npm run check` para incluirlo.

### Problemas pendientes, riesgos y deuda técnica

1. **Etapa 1 sigue parcial:** Project Manager, Organization Manager, Workspace Manager y State Manager todavía están distribuidos entre `server.mjs`, servicios y stores.
2. El `AuditEvent` implementado es un contrato de dominio; la persistencia append-only multiinstancia sigue dependiendo de PostgreSQL y no se declara completa sin `DATABASE_URL`.
3. La salida de error conserva el mensaje interno en el log del servidor; la respuesta pública sigue usando mensajes normalizados, pero falta integrar un Error Manager único para todos los módulos.
4. Falta consultar y demostrar el CI remoto del nuevo commit después de publicar; el CD Staging continúa bloqueado por secretos/host ausentes.
