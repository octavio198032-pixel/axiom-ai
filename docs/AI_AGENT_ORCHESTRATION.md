# Orquestación multiagente de AXIOM

## Primera implementación

El módulo `src/modules/agent-orchestration/` separa habilidades, agentes, grafo de tareas y máquina de estados. `AgentOrchestrator` crea planes, ejecuta tareas listas respetando dependencias, registra auditoría mínima, ejecuta un validador independiente y activa un reparador limitado cuando encuentra hallazgos automáticos.

El plan de inventario inicial crea estas tareas:

```text
architecture
├── database ──┐
├── backend ───┼── testing
└── frontend ──┘
backend + database ── security validation
```

Las tareas que no dependen entre sí se ejecutan en paralelo hasta `maxParallelAgents`. La validación recibe el workflow, tareas, artefactos y ronda. Un resultado `FAILED_REPAIRABLE` solo puede activar hallazgos con `repairability: automatic` y severidad distinta de `critical`. El ciclo se detiene por presupuesto, duración, máximo de intentos, hallazgos críticos o resultado inconcluso.

## Endpoints

- `POST /api/agent-workflows`: crea un plan autenticado y aislado por organización.
- `GET /api/agent-workflows/:id`: consulta tareas, estado, transiciones y auditoría.
- `POST /api/agent-workflows/:id/run`: ejecuta el plan; el modo manual requiere `confirm: true`.

## Integración con el Gateway

El ejecutor acepta `executor`, `validator` y `repairer` por inyección. Esto permite conectar cada agente con `AIOrchestrator` y seleccionar Claude, GPT, Gemini u otro proveedor por habilidad, sin acoplar el dominio al transporte HTTP. CI utiliza adaptadores mockeados y nunca llama proveedores reales.

La siguiente fase debe persistir workflows, tareas, validaciones, hallazgos y transiciones en PostgreSQL, además de conectar herramientas de sandbox y snapshots antes de permitir modificaciones reales de archivos.
