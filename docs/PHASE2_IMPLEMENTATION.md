# AXIOM AI — Fase 2: núcleo integrado

## Objetivo

Integrar inteligencia de proyecto, descubrimiento de capacidades, orquestación con permisos mínimos y prevalidación determinista dentro del servidor existente. La fase es aditiva y conserva las rutas y servicios de la Fase 1.

## Componentes añadidos

- `services/intelligence/capability-manager.mjs`: detecta habilidades a partir de la instrucción y del inventario de archivos. Propone permisos mínimos y marca aprobaciones; nunca concede ejecución.
- `services/intelligence/project-intelligence.mjs`: inventario de archivos, huellas SHA-256, tecnologías detectadas, grafo aproximado de imports y análisis de impacto transitivo.
- `services/verification/verification-engine.mjs`: prevalidación determinista de rutas, duplicados, tamaños, secretos, `package.json` y estructura mínima del scaffold web.
- `services/agents/agent-orchestrator.mjs`: convierte habilidades en especialistas con permisos propuestos, ejecución deshabilitada y política explícita de aprobación.
- `services/agents/model-router.mjs`: selección por rol, complejidad y riesgo usando solamente modelos configurados por variables de entorno.

## Rutas integradas

Todas requieren sesión `Bearer`:

- `POST /api/intelligence/scan` — cuerpo: `{ prompt?, target?, files: [{path, content}] }`.
- `POST /api/intelligence/impact` — cuerpo: `{ changedPaths: [], scan: { edges: [] } }`.
- `GET /api/engine/capabilities` — catálogo y política de activación.
- `GET /api/engine/tasks/:id` — tarea, plan de agentes y estado del sandbox.
- `POST /api/engine/tasks/:id/verify` — prevalidación de los artefactos de una tarea generada.

`POST /api/engine/plan` ahora devuelve también `capabilityPlan`. `POST /api/engine/tasks/:id/generate` conserva la generación de scaffold y preparación de workspace.

## Estados y seguridad

La prevalidación exitosa deja la tarea en `preflight_passed`, no en `ready`. Es deliberado: no se ejecutan builds ni tests y no se puede confundir una inspección estática con una validación completa. La API devuelve `executionEnabled: false`.

Los agentes reciben permisos propuestos, no permisos efectivos. El acceso a terminal, red, secretos, producción y ejecución arbitraria sigue deshabilitado. El `SandboxAdapter` de Fase 1 continúa siendo un adaptador de preparación, no un runner.

Se corrigió además la inserción del prompt en el scaffold JSX: ahora se serializa como literal JSON para evitar que texto del usuario rompa la sintaxis o se interprete como código.

En el análisis legacy de propuestas, `rlsVerified` y `smokePassed` quedan en `false`; no se deben marcar como verdaderos sin pruebas reales de PostgreSQL/RLS y ejecución de smoke tests.

## Model Router

Variables opcionales:

- `AXIOM_MODEL_PLANNER`
- `AXIOM_MODEL_CODER`
- `AXIOM_MODEL_REVIEWER`
- `AXIOM_MODEL_VISION`
- `AXIOM_MODEL_ECONOMY`
- `AXIOM_MODEL_STANDARD`
- `AXIOM_MODEL_PREMIUM`
- `AXIOM_LLM_MODEL` como fallback
- `AXIOM_LLM_PROVIDER`, `AXIOM_LLM_BASE_URL`, `AXIOM_LLM_API_KEY`

La selección es una política local de configuración, no un benchmark automático ni una promesa de calidad. Riesgo alto/crítico o complejidad alta/crítica priorizan `AXIOM_MODEL_PREMIUM` si está configurado.

## Verificación ejecutada

Ejecutar:

```bash
npm test
```

La suite de esta entrega contiene 16 pruebas, incluidas pruebas de módulos nuevos y del flujo HTTP autenticado. Las pruebas no ejecutan código generado ni sustituyen pruebas reales de build, navegador, seguridad dinámica o aislamiento.

## Pendiente para la Fase 3

1. Runner efímero Docker/microVM con límites y red bloqueada.
2. Instalación/build/test reales con logs y artefactos de evidencia.
3. Preview HMR y terminal mediada por API.
4. Persistencia PostgreSQL real para tareas, eventos y artefactos.
5. Parser AST por lenguaje y SCA/SBOM.
6. Integración de proveedor LLM para generación de código con presupuesto y telemetría.
7. Autorización por proyecto y revisión integral de RLS.
