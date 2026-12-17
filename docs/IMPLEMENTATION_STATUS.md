# AXIOM AI — Estado de implementación

Actualizado el 17 de diciembre de 2026. La rama integra las fases 1–6 publicadas en `main` y añade persistencia opcional del Engine y controles de acceso por tarea.

## Disponible en el código

- **Planificación y capacidades:** `TaskEngine`, catálogo heurístico y máquina de estados. El plan recomienda habilidades; no crea procesos autónomos independientes.
- **Generación:** scaffold React/Vite estático y ruta `generate-ai` conectada al `LLMGateway` y `ModelRouter`. Requiere `AXIOM_LLM_BASE_URL`, `AXIOM_LLM_API_KEY` y un modelo habilitado. El pipeline valida manifiestos y trata la salida del modelo como entrada no confiable.
- **Revisión y reparación:** preflight estático, preview HTML, propuestas de reparación LLM y aplicación de parches bajo confirmación humana y verificación de hashes.
- **Ejecución:** `SandboxAdapter` puede usar Docker con red deshabilitada, filesystem de solo lectura, usuario no root y límites de recursos. Se mantiene desactivado si no hay imagen local configurada.
- **Persistencia:** cuando `DATABASE_URL` conecta `PostgresPlatformStore`, se guardan y recuperan tareas, eventos y contenido de artefactos. Las tablas usan RLS y relaciones compuestas para tenant/proyecto. Workflows y operaciones conservan sus stores existentes.
- **Autenticación:** secreto aleatorio efímero en desarrollo si falta la variable; en producción se exige un secreto de 32 caracteres. Se validan expiración, identidad, organización y rol. Las rutas Engine aplican tenant, ownership y RBAC.
- **Arquitectura existente:** la API Node, el planificador Python y el analizador Rust siguen separados por contratos. Rust analiza texto; no ejecuta programas.

## Límites actuales

- El pipeline LLM usa el gateway y el router, pero todavía no registra generación y reparación en el ledger de operaciones/presupuestos del producto.
- Los roles de `workPlan` son objetivos secuenciales, no agentes paralelos o persistentes. El orquestador multiagente de workflows aún no genera directamente los artefactos de `TaskEngine`.
- La preview es estática; no hay editor con HMR, terminal interactiva ni despliegue.
- Docker no se ejecutó en este entorno. Las pruebas cubren el cierre por defecto, las validaciones y el executor inyectado; no demuestran un build real dentro de Docker.
- No hay PostgreSQL disponible en el entorno local. El test de integración de Engine requiere `DATABASE_URL`; el esquema y las consultas no se validaron aquí contra un servidor real.
- Las propuestas de reparación pendientes de aprobación permanecen en memoria y se pierden al reiniciar. Los workflows del motor sí se pueden recuperar desde PostgreSQL.
- Los generadores nativos Android/iOS/Windows y el agente local Windows siguen pendientes.

## Validación

La suite Node se ejecuta con `npm test`. `npm run test:all` añade pruebas Python y Rust, typecheck y build Vite. Los resultados vigentes deben consultarse en el reporte de la ejecución correspondiente; una prueba omitida por falta de servicio no cuenta como validación de PostgreSQL o Docker.

## Configuración relevante

- `SESSION_SECRET`: obligatorio en producción, mínimo 32 caracteres aleatorios.
- `DATABASE_URL`: activa persistencia PostgreSQL.
- `AXIOM_LLM_BASE_URL`, `AXIOM_LLM_API_KEY`, `AXIOM_MODEL_CODER` o `AXIOM_LLM_MODEL`: habilitan generación LLM desde el backend.
- `AXIOM_DOCKER_IMAGE`: habilita el runner Docker si la imagen confiable ya está instalada localmente. La ejecución usa `--pull=never` y `--network=none`.

No configurar un runner productivo sin probarlo en un host aislado y revisar la imagen por digest. No conectar secretos de producción a código generado.
