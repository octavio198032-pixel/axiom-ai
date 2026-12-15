# Informe de mejoras aplicadas a AXIOM AI

## Alcance

Se tomó como base `AXIOM_AI_mejorado.zip`. Las modificaciones se concentraron en los fallos de seguridad y consistencia reproducidos durante la revisión técnica.

La entrega corregida está en `AXIOM_AI_mejorado_corregido.zip`.

## Cambios aplicados

### Aislamiento por organización

- El login en modo memoria ya no acepta un `orgId` enviado por el cliente para cambiar de organización.
- El token de sesión conserva la organización registrada del usuario.
- El registro público genera una organización nueva y no acepta un `orgId` arbitrario.

### SAST

Se corrigieron los escapes de las expresiones regulares que impedían detectar varios secretos:

- Claves Stripe sintéticas.
- Claves AWS sintéticas.
- Tokens GitHub sintéticos.
- Secretos genéricos en asignaciones de `password`, `secret`, `api_key` y similares.

También se corrigió la normalización de separadores Windows. Las rutas como `..\\secrets.env` ahora se clasifican como inseguras.

El mensaje en inglés del SAST ya no muestra la interpolación literal `${pattern.name}`.

### Compuerta de aprobación

- Un usuario `developer` ya no puede aprobar propuestas.
- El campo `overrideSecurity` del cuerpo ya no permite saltarse el SAST.
- La aprobación exige que SAST, RLS y smoke tests estén verificados.
- Como RLS y smoke tests todavía no tienen implementación real, las propuestas nuevas permanecen bloqueadas de forma explícita.

### Rollback

- Un `targetSnapshotId` inexistente devuelve `404`.
- Un rollback inválido no registra un crédito de regresión.
- Se eliminó el comportamiento anterior que restauraba silenciosamente el snapshot inicial.

### Límites de solicitudes

- Cuando el cuerpo supera 5 MiB, el servidor deja de acumular datos y destruye la solicitud.

### Documentación

El README incluye una sección de hardening con los cambios aplicados y mantiene visibles los límites pendientes del prototipo.

## Pruebas añadidas o actualizadas

La suite pasó de 4 a 8 pruebas:

1. Flujo E2E de registro, análisis, equipo y rollback con aprobación bloqueada.
2. Rechazo de acceso sin token.
3. Rechazo de análisis para un token `viewer`.
4. Detección de rutas inseguras y claves privadas.
5. Detección de secretos Stripe, AWS, GitHub, genéricos y traversal Windows.
6. Verificación de que el login no cambia de organización en memoria.
7. Verificación de que un `developer` no puede forzar el override de seguridad.
8. Verificación de que un rollback con snapshot inexistente devuelve `404` y no concede crédito.

## Verificación ejecutada

### Suite de pruebas

Comando:

```bash
npm test
```

Resultado:

```text
8 tests
8 pass
0 fail
```

### Sintaxis

Comando:

```bash
find . -type f -name '*.mjs' -print0 | xargs -0 -n1 node --check
```

Resultado: todos los módulos `.mjs` tienen sintaxis válida.

### Comprobaciones dirigidas

Se confirmó que el escáner devuelve `passed: false` para:

- Una clave Stripe sintética.
- Una clave AWS sintética.
- Una ruta `..\\secret.env`.

También se confirmó que un usuario registrado en `org-a` sigue recibiendo un token para `org-a` aunque intente iniciar sesión enviando `org-b`.

## Pendientes que no se consideran resueltos

La entrega no implementa todavía:

- Persistencia operativa en PostgreSQL.
- Pruebas reales de RLS con dos organizaciones.
- Validación de existencia y pertenencia de proyectos en el modo memoria.
- Snapshots físicos y rollback de archivos reales.
- Ejecución de smoke tests en sandbox.
- Ejecución Docker de código de usuario.
- Integración real con GitHub.
- Frontend React compilable. El ZIP sigue conteniendo componentes React, pero no incluye pipeline Vite/Webpack ni script `build`.
- Rate limiting, MFA, revocación de sesiones y recuperación de contraseña.

Por esta razón, el sistema corregido debe seguir considerándose un prototipo técnico reforzado, no una plataforma SaaS lista para producción.

## Archivos principales modificados

- `server.mjs`
- `services/auth/auth-team-service.mjs`
- `services/security/sast-scanner.mjs`
- `services/sandbox/snapshot-branch-service.mjs`
- `test/platform-e2e.test.mjs`
- `README.md`
