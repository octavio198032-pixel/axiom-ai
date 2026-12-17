# AXIOM AI — Engine de aplicaciones

## Flujo disponible

1. Un usuario autenticado planifica una tarea mediante `POST /api/engine/plan`.
2. `SkillRegistry` clasifica el dominio y sugiere habilidades desde un catálogo controlado.
3. `TaskEngine` crea eventos y administra estados. Con `DATABASE_URL`, tareas, eventos, verificaciones, ejecuciones y artefactos se persisten en PostgreSQL.
4. `POST /api/engine/tasks/:id/generate` crea un scaffold web estático. `generate-ai` usa el gateway LLM cuando el backend tiene credenciales configuradas.
5. `verify` ejecuta preflight estático; `preview` genera HTML estático; `cycle` requiere preflight aprobado y un runner habilitado.
6. `repair-ai` propone parches. `repair-approval` solo los aplica tras autorización, confirmación y coincidencia de hashes base.

## Contratos de seguridad

- No ejecutar texto de habilidades como código.
- No aceptar `orgId` de headers para autorizar operaciones.
- Toda lectura se limita a la organización del token y las rutas de tarea verifican ownership/RBAC.
- Solo se permiten transiciones declaradas en `TRANSITIONS`.
- Los conectores de pagos y despliegue marcan aprobaciones requeridas; la marca no equivale a una integración de producción.
- La salida LLM se valida como dato no confiable y no se ejecuta durante la generación.
- El runner permanece cerrado por defecto. La ejecución Docker no se ha probado en este entorno.

## Validación disponible

- Pruebas de autenticación, roles, tenant y ownership de tareas.
- Pruebas del gateway con proveedores inyectados, validación de manifiestos, preflight, aprobación de reparación y runner deshabilitado.
- Test PostgreSQL real condicionado a `DATABASE_URL`; no corrió en este entorno.
- `npm run test:all` añade pruebas Python/Rust, typecheck y build frontend.

## Pendiente antes de producción

- Validar las migraciones y políticas RLS contra PostgreSQL real en CI.
- Probar el runner en Docker en un host aislado, revisar la imagen por digest y comprobar límites y limpieza.
- Integrar generación y reparación con presupuesto, ledger de operaciones y auditoría AI.
- Conectar el grafo de workflows multiagente con el Engine mediante contratos explícitos.
- Implementar preview HMR, publicación con aprobación y generadores móviles/Windows.
- Persistir propuestas de reparación pendientes de aprobación.
