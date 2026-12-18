# AXIOM AI — Estado de implementación

## Entregado en esta iteración
- Conservados los módulos existentes de AST, SAST, créditos, snapshots, equipos y autenticación.
- Eliminado el acceso protegido por `x-org-id` y el usuario implícito `dev-user`.
- `SESSION_SECRET` obligatorio (32+ caracteres); tokens requieren expiración, usuario y organización.
- Registro público ya no permite elegir el identificador de tenant.
- CORS limitado a `ALLOWED_ORIGINS`.
- Eliminado el bypass `overrideSecurity` de la compuerta SAST.
- Catálogo de habilidades y detección automática inicial.
- Máquina de estados y API de planificación/generación.
- Scaffold web React/Vite inicial.
- Orquestador de agentes y router LLM compatible con API tipo OpenAI.
- Contrato de sandbox cerrado por defecto.
- Tablas SQL preparadas para tareas/eventos/artefactos con RLS forzada.
- Inteligencia de proyecto: inventario técnico, grafo y análisis de impacto transitivo.
- Verificación independiente con decisión explícita: `approved`, `requires_execution` o `rejected`.
- Memoria técnica aislada por organización/proyecto y búsqueda por contenido/tags.
- Scorecard de modelos por éxito, pruebas, regresiones, reparaciones, costo y latencia.
- Capability Manager: propuesta, revisión y aprobación separadas de la activación de permisos.
- Fábrica de equipos dinámicos con tester independiente y permisos mínimos por riesgo.
- Endpoints autenticados para inteligencia, impacto, verificación, memoria y scorecard.
- API Engine integrada: plan, catálogo de capacidades, generación de scaffold, consulta de tarea y preflight.
- Preflight determinista con rutas seguras, duplicados, límites de tamaño, secretos, estructura web y manifiesto SHA-256.
- Model Router con selección por rol, riesgo, complejidad y tiers configurables.
- Scaffold JSX protegido contra inyección de texto del prompt.
- Suite completa: 68 pruebas automatizadas pasando.
- Suite ampliada con pruebas de aplicación, Engine e inteligencia pasando.

## No habilitado todavía (no declarar como terminado)
- Persistencia de tareas y artefactos conectada al PostgreSQL real.
- Integración de agentes con llamadas LLM para escribir y modificar código.
- Preview HMR, terminal interactiva y microVM; el runner Docker aislado de builds/tests ya está implementado, con evidencia firmada y verificación interna.
- Ciclo automático de depuración con tests reales.
- Adaptadores de despliegue web.
- Generadores de proyectos móviles iOS/Android y aplicaciones Windows.
- Agente local Windows y sincronización segura nube-escritorio.
- Autorización completa por membresía de proyecto y revisión integral de políticas RLS existentes.
- Persistencia PostgreSQL de la memoria técnica, scorecard y resultados de verificación.
- Activación conectada a un registry persistente de capacidades y permisos por proyecto.

## Criterio para activar ejecución
No configurar `AXIOM_SANDBOX_RUNNER_URL` hasta desplegar un servicio de ejecución aislado y auditado. Debe imponer límites de CPU, memoria, disco, tiempo, procesos, red saliente, credenciales efímeras y destrucción de workspace. El API actual no ejecuta código generado.

## Actualización de cierre técnico

La iteración actual añade RLS explícita para `organizations` y `users`, estados SQL alineados con `TaskEngine`, reservas atómicas de presupuesto, `event_outbox` y leases de workflow. CI ejecuta ahora `npm run test:db` contra PostgreSQL 16 y valida que un rol no privilegiado solo vea los recursos de su organización.

La decisión de verificación sigue cerrada: la ruta HTTP no acepta evidencia de ejecución enviada por el cliente. Sin evidencia interna del runner aislado, el resultado es `INCONCLUSIVE` con `passed: false`. No se habilitan ejecución ni producción.

## Etapa 1 del roadmap: identidad y privilegios PostgreSQL

- `auth_lookup_user_by_email(text)` es una función `SECURITY DEFINER` con `search_path` fijo que devuelve la identidad junto con la membresía de organización.
- El login PostgreSQL usa esa función y ya no ejecuta `SELECT` directo sobre `users`/`org_members`.
- `db/grants.sql` crea el rol `axiom_app` si falta, revoca el acceso directo a `users` y `organizations`, concede `EXECUTE` sobre el lookup y mantiene el DML explícito bajo RLS.
- CI aplica los grants después del esquema y la prueba PostgreSQL verifica lookup funcional y rechazo de `SELECT` directo sobre `users`.
