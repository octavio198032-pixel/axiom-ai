# Plan de pruebas automatizadas para AXIOM AI

## Objetivo

Este plan cubre los 12 huecos de pruebas identificados en la revisión de `AXIOM_AI_mejorado.zip`. El resultado esperado es una suite que detecte regresiones de aislamiento multi-tenant, gates de seguridad, integridad de snapshots, validación de proyectos, compilación del frontend y RLS real.

La suite debe ejecutarse por capas:

| Capa | Entorno | Propósito |
|---|---|---|
| Unitarias | Node.js, sin red | Validar regex SAST, normalización de rutas, tokens y reglas puras |
| Integración API | Servidor HTTP en memoria | Validar autenticación, autorización, propuestas, rollback y créditos |
| PostgreSQL | Contenedor efímero de PostgreSQL | Validar esquema, FKs, RLS y transacciones |
| Frontend | Node + herramienta de build | Comprobar que React compila y que los controles llaman a la API |
| Sandbox | Docker con imagen de prueba | Validar ejecución aislada cuando se implemente |

## Criterios generales

- Cada prueba debe crear datos aislados y limpiar sus recursos en `after` o `afterEach`.
- Ninguna prueba debe depender de IDs, fechas o puertos fijos.
- Las pruebas de seguridad deben fallar con mensajes que indiquen organización, usuario, proyecto y endpoint.
- Los tokens de prueba deben tener secretos explícitos y diferentes por suite.
- Los tests de integración deben usar `server.listen(0, '127.0.0.1')`.
- Las pruebas PostgreSQL deben activar `SET LOCAL app.current_org_id` dentro de la misma transacción que ejecuta la consulta.
- Los casos negativos deben verificar código HTTP y que no se produjo mutación.
- Los tests no deben usar `overrideSecurity` como mecanismo normal de aprobación.

## Estructura propuesta

```text
test/
  unit/
    sast-scanner.test.mjs
    auth-token.test.mjs
    snapshot-service.test.mjs
  integration/
    tenant-isolation.test.mjs
    proposal-gates.test.mjs
    rollback.test.mjs
    project-members.test.mjs
    credits.test.mjs
    request-limits.test.mjs
  db/
    schema.test.mjs
    rls-isolation.test.mjs
    cross-org-fk.test.mjs
  frontend/
    build.test.mjs
    controls.test.jsx
  sandbox/
    docker-isolation.test.mjs
fixtures/
  users.mjs
  projects.mjs
  files.mjs
  fake-clock.mjs
```

## Fixtures comunes

### Organizaciones

Definir dos organizaciones y dos usuarios por organización:

```js
const orgA = 'org-a-test';
const orgB = 'org-b-test';
```

Cada organización debe tener un usuario `owner`, un `developer` y un `viewer`. El fixture debe conservar el token y el ID de cada usuario.

### Proyectos

Crear al menos un proyecto de cada organización. Los IDs deben ser UUID generados durante la prueba. Asociar snapshots y participantes únicamente mediante helpers de fixture.

### Archivos

Mantener estos archivos reutilizables:

- `clean.mjs`: código válido sin hallazgos.
- `stripe-secret.mjs`: clave Stripe sintética.
- `aws-secret.mjs`: clave AWS sintética.
- `github-token.mjs`: token GitHub sintético.
- `generic-secret.mjs`: asignación `password = '...'`.
- `windows-traversal.mjs`: ruta `..\\secrets.env`.
- `private-key.pem`: encabezado de clave privada.

Las credenciales son ficticias y no deben parecer credenciales utilizables en entornos reales.

# Matriz de los 12 huecos

## 1. Login con `orgId` ajeno

**ID:** `AUTH-TENANT-001`

**Nivel:** integración API, modo memoria; repetir en PostgreSQL.

**Preparación:** registrar un usuario en `org-a`.

**Acción:** iniciar sesión con el mismo correo y contraseña, enviando `orgId: org-b`.

**Expectativa:** la API debe devolver `401` o `403`, o ignorar el `orgId` externo y emitir un token para `org-a`. Nunca debe emitir un token con `orgId: org-b`.

**Asserts:**

- `session.user.orgId === 'org-a'`.
- El payload del token contiene `org-a`.
- Una llamada autenticada con el token no puede crear recursos en `org-b`.

**Regresión actual esperada:** la implementación en memoria devuelve `org-b`; el test debe quedar rojo antes de corregir el código.

## 2. Registro con `orgId` ajeno

**ID:** `AUTH-TENANT-002`

**Nivel:** integración API y PostgreSQL.

**Preparación:** crear `org-a` y un usuario con permisos administrativos en esa organización.

**Acción:** llamar a registro enviando `orgId: org-a` desde un cliente no autenticado.

**Expectativa:** el registro público no debe permitir unirse a una organización existente mediante un ID arbitrario. Debe crear una organización nueva, requerir una invitación válida o responder con `403`.

**Asserts:**

- No se crea un miembro en `org-a`.
- No se emite un token con privilegios sobre `org-a`.
- La invitación, si existe, se consume una sola vez y queda auditada.

## 3. Detección de secretos Stripe, AWS, GitHub y genéricos

**ID:** `SAST-SECRETS-001`

**Nivel:** unitario.

**Casos:** un test parametrizado por patrón.

| Caso | Entrada | Expectativa |
|---|---|---|
| Stripe | `sk_live_...` sintético | `passed === false`, regla `STRIPE_LIVE_KEY` |
| AWS | `AKIA...` sintético | `passed === false`, regla `AWS_ACCESS_KEY` |
| GitHub | `ghp_...` sintético | `passed === false`, regla `GITHUB_TOKEN` |
| Genérico | `password = '...'` | `passed === false`, regla `GENERIC_SECRET` |
| Clave privada | encabezado PEM | `passed === false`, regla `PRIVATE_KEY` |

**Asserts adicionales:**

- Cada hallazgo identifica archivo y severidad `critical`.
- El mensaje no imprime el secreto completo.
- Un comentario o texto de documentación sin formato de asignación no produce falsos positivos innecesarios.

## 4. Rutas Windows con `\\`

**ID:** `SAST-PATH-001`

**Nivel:** unitario e integración API.

**Casos:**

- `..\\secrets.env` debe rechazarse.
- `src\\app\\index.mjs` debe normalizarse o aceptarse como ruta relativa segura.
- `C:\\temp\\file.js` debe rechazarse.
- `\\server\\share\\file.js` debe rechazarse.
- `/etc/passwd` debe rechazarse.
- `src/../secrets.env` debe rechazarse.

**Asserts:**

- La regla es `UNSAFE_FILE_PATH`.
- El análisis no crea una propuesta aprobable cuando existe una ruta insegura.
- La validación es consistente entre el escáner SAST, el sandbox y cualquier helper de almacenamiento.

## 5. Override SAST por un `developer`

**ID:** `GATE-OVERRIDE-001`

**Nivel:** integración API.

**Preparación:** crear una propuesta con un hallazgo crítico y un usuario `developer`.

**Acción:** llamar a aprobación con `{ overrideSecurity: true }`.

**Expectativa:** respuesta `403` o `409`. La propuesta permanece `pending` y no se crea snapshot.

**Segundo caso:** repetir con `owner` o `admin`, si el producto decide permitir override.

**Expectativa:** el override requiere un motivo, queda en auditoría y el estado refleja que fue aprobado con excepción.

**Asserts:**

- El rol se obtiene del usuario o de una pertenencia verificada, no de un campo manipulable del cuerpo.
- Un `developer` no puede elevarse enviando otro `orgRole`.

## 6. Aprobación con `smokePassed === false`

**ID:** `GATE-SMOKE-001`

**Nivel:** integración API.

**Preparación:** crear una propuesta SAST limpia pero con `smokePassed: false` y `smokeTestStatus: 'not_run'`.

**Acción:** aprobar.

**Expectativa:** `409`, estado `blocked_smoke` o equivalente, sin snapshot aprobado.

**Asserts:**

- `proposal.status` sigue en `pending`.
- No aparece una rama nueva como aprobada.
- No se registra un costo o evento que indique despliegue.

## 7. Aprobación con `rlsVerified === false`

**ID:** `GATE-RLS-001`

**Nivel:** integración API.

**Preparación:** crear una propuesta con SAST limpio y smoke test aprobado, pero `rlsVerified: false`.

**Acción:** aprobar.

**Expectativa:** `409`, estado `blocked_rls` o equivalente.

**Caso positivo:** repetir con `rlsVerified: true` después de una comprobación real y verificar que este gate deja de bloquear.

**Asserts:**

- No se permite inferir `rlsVerified` desde un valor enviado por el cliente.
- El servidor usa el resultado de la verificación almacenada o ejecutada en el backend.

## 8. Rollback con snapshot inexistente

**ID:** `SNAPSHOT-ROLLBACK-001`

**Nivel:** unitario e integración API.

**Acción:** llamar rollback con un UUID aleatorio y con un ID perteneciente a otro proyecto.

**Expectativa:** `404` o `409`. Nunca debe restaurar el snapshot inicial silenciosamente.

**Asserts:**

- La lista de snapshots no cambia.
- El estado del proyecto no cambia.
- No se registra un crédito de rollback exitoso.
- El evento de error identifica `snapshotId` sin revelar datos de otra organización.

## 9. Acceso a proyectos de otra organización

**ID:** `AUTH-PROJECT-001`

**Nivel:** integración API y PostgreSQL/RLS.

**Casos:**

- `org-a` intenta leer miembros de un proyecto de `org-b`.
- `org-a` intenta añadir un participante al proyecto de `org-b`.
- `org-a` intenta ejecutar rollback con un snapshot de `org-b`.
- `org-a` intenta aprobar una propuesta de `org-b`.

**Expectativa:** `403` o `404` uniforme. La respuesta no debe confirmar la existencia del recurso si el producto adopta ocultación por tenant.

**Asserts:**

- No se modifica ningún registro de `org-b`.
- No se añade una entrada al ledger de `org-a` por una operación fallida.
- No existe una relación participante con `org_id` distinto del proyecto.

## 10. Verificación real de RLS con dos organizaciones

**ID:** `DB-RLS-001`

**Nivel:** PostgreSQL efímero.

**Preparación:**

1. Ejecutar `db/schema.sql`.
2. Crear `org-a` y `org-b`.
3. Crear proyectos, snapshots, propuestas, créditos y auditoría para ambas.
4. Usar una conexión con el rol de aplicación, no un superusuario que pueda saltarse RLS.

**Casos:**

- `SET LOCAL app.current_org_id = org-a`; consultar cada tabla organizacional.
- Intentar insertar un registro con `org_id = org-b`.
- Intentar actualizar o borrar un registro de `org-b`.
- Repetir con `org-b`.

**Expectativa:**

- Las consultas solo devuelven filas de la organización activa.
- Los inserts, updates y deletes cruzados fallan o afectan cero filas.
- `FORCE ROW LEVEL SECURITY` se encuentra activo.
- La prueba no usa el rol propietario de las tablas como rol de aplicación.

**Validaciones adicionales:**

- Ejecutar el esquema dos veces y definir si debe ser idempotente. Si se exige idempotencia, las políticas deben crearse con migraciones seguras.
- Comprobar que `app.current_org_id` inválido no concede acceso.

## 11. Proyecto inexistente no acepta participantes

**ID:** `PROJECT-EXISTENCE-001`

**Nivel:** integración API y PostgreSQL.

**Preparación:** usuario autenticado de `org-a`.

**Acción:** `POST /api/projects/random-uuid/members`.

**Expectativa:** `404` o `422`. No se crea usuario temporal ni participante.

**Casos adicionales:**

- Proyecto existente en otra organización.
- Proyecto existente sin pertenencia del actor.
- Repetir la misma invitación para comprobar idempotencia.

**Asserts:**

- No se crea un registro huérfano.
- No se modifica el rol de un participante de otro proyecto.
- La operación se rechaza antes de insertar el usuario cuando el proyecto no existe.

## 12. Compilación del frontend React

**ID:** `FRONTEND-BUILD-001`

**Nivel:** build y pruebas de componentes.

**Preparación:** añadir una aplicación React compilable con punto de entrada, `index.html`, bundler y script `build`.

**Comandos mínimos:**

```bash
npm ci
npm run build
```

**Expectativa:** salida cero y artefacto generado en `dist/` o directorio equivalente.

**Pruebas de componentes:**

- Registro llama a `/api/auth/register` y muestra error HTTP.
- Login conserva token en el estado de sesión y muestra el workspace.
- Análisis envía el token Bearer y el archivo seleccionado.
- Aprobación bloqueada muestra el error de SAST/RLS/smoke.
- Rollback ejecuta realmente la llamada API; no es un botón inerte.
- Promoción a `main` no se presenta como activa si no tiene handler.
- La interfaz muestra `RLS no verificado` cuando `rlsVerified` es `false`.

**Asserts de accesibilidad básicos:**

- Todos los inputs tienen `label` asociado.
- Los errores usan `role="alert"`.
- Los botones tienen nombre accesible.
- Los controles de idioma cambian los textos y no alteran la autorización.

# Casos de prueba de contrato HTTP

Añadir una tabla de contratos para que la API mantenga respuestas estables:

| Caso | Status esperado | Mutación permitida |
|---|---:|---|
| Sin token en ruta privada | 401 | Ninguna |
| Token expirado | 401 | Ninguna |
| Token de otra organización | 403 o 404 | Ninguna |
| SAST con secreto | 200 para análisis, propuesta bloqueada | Crear propuesta bloqueada |
| Override sin privilegio | 403/409 | Ninguna |
| Smoke no ejecutado | 409 | Ninguna |
| RLS no verificado | 409 | Ninguna |
| Snapshot inexistente | 404/409 | Ninguna |
| Proyecto inexistente | 404 | Ninguna |
| Payload sobre límite | 413 | Ninguna |

# Orden de implementación

## Fase 1: pruebas que deben quedar rojas con el código actual

1. `AUTH-TENANT-001`
2. `SAST-SECRETS-001`
3. `SAST-PATH-001`
4. `GATE-OVERRIDE-001`
5. `GATE-SMOKE-001`
6. `GATE-RLS-001`
7. `SNAPSHOT-ROLLBACK-001`
8. `PROJECT-EXISTENCE-001`

Estas pruebas documentan los defectos actuales y evitan que se oculten detrás de la suite existente.

## Fase 2: aislamiento y persistencia

1. `AUTH-TENANT-002`
2. `AUTH-PROJECT-001`
3. `DB-RLS-001`
4. `PROJECT-EXISTENCE-001` contra PostgreSQL

La Fase 2 requiere completar el pool PostgreSQL, creación de organizaciones y transacciones de aplicación.

## Fase 3: frontend y controles de producto

1. `FRONTEND-BUILD-001`
2. Pruebas de componentes y accesibilidad.
3. Pruebas end-to-end con Playwright o herramienta equivalente contra API y frontend compilados.

# Integración continua

El pipeline debe ejecutar:

```bash
npm ci
npm test
npm run test:unit
npm run test:integration
npm run test:db
npm run build
```

La suite PostgreSQL debe ejecutarse con un servicio efímero. La suite de frontend debe publicar el artefacto de build solo si compila. Las pruebas negativas de seguridad deben ser obligatorias y no pueden marcarse como `skip` en ramas protegidas.

## Reglas de bloqueo

El pipeline debe fallar si ocurre cualquiera de estos casos:

- Un usuario obtiene un token para una organización no autorizada.
- El SAST aprueba cualquiera de los secretos sintéticos.
- Un `developer` puede forzar la aprobación.
- Se aprueba una propuesta sin smoke test o sin RLS verificado.
- Un rollback inválido modifica el estado.
- Una organización ve o modifica datos de otra.
- El esquema no aplica RLS.
- El frontend no compila.

# Definición de terminado

El plan se considera implementado cuando los 12 IDs tienen al menos una prueba automatizada activa, cada prueba negativa falla antes de la corrección correspondiente, las pruebas positivas siguen pasando después de corregir el código y el pipeline ejecuta todas las capas requeridas sin `skip` silencioso.
