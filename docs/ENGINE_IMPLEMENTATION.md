# AXIOM AI — Implementación del motor (Fase 1)

## Flujo disponible
1. Usuario autenticado envía una instrucción a `POST /api/engine/plan`.
2. `SkillRegistry` clasifica el dominio y selecciona habilidades desde un catálogo controlado.
3. `TaskEngine` crea una tarea con estado `planned`, eventos y requisitos de aprobación.
4. `POST /api/engine/tasks/:id/generate` genera un scaffold web de archivos relativos validados y mueve la tarea a `generated`.
5. `SandboxAdapter` prepara un descriptor de workspace, pero no ejecuta contenido.

## Contratos
- No ejecutar texto de habilidades como código.
- No aceptar `orgId` de headers para autorizar operaciones.
- Toda tarea se consulta con el `orgId` derivado del token.
- Solo se permiten transiciones declaradas en `TRANSITIONS`.
- Los conectores de pagos y despliegue quedan marcados como aprobación obligatoria.
- Un generador no implementado responde HTTP 501 en vez de producir un artefacto engañoso.

## Criterios de aceptación de esta fase
- [x] Una petición sin token recibe 401.
- [x] El plan detecta habilidades según la instrucción.
- [x] Las transiciones ilegales se rechazan.
- [x] El scaffold contiene package.json, index.html y punto de entrada React.
- [x] Los paths generados son relativos y no contienen `..`.
- [x] El sandbox no ejecuta código por defecto.
- [x] El suite de pruebas existente sigue pasando.

## Pendiente antes de producción
- Persistir tareas, eventos y artefactos en PostgreSQL usando transacciones y RLS.
- Implementar autorización por membresía de proyecto además de tenant.
- Implementar proveedor LLM real con límites de tokens, timeout, presupuesto y redacción de secretos.
- Implementar runner en microVM/contenedor efímero sin privilegios, filesystem temporal, red saliente bloqueada por defecto, cuotas y destrucción garantizada.
- Implementar validación real (install/build/unit/e2e/SAST/SCA/secret scan) y preview HMR.
- Implementar generación nativa mobile y Windows con adaptadores dedicados.
- Implementar publicación mediante proveedor con aprobación humana y rollback verificable.

## Agentes y proveedores LLM

`AgentOrchestrator` compone una secuencia de trabajo a partir de las habilidades seleccionadas. `ModelRouter` asigna modelos por rol (planner/coder/reviewer) y `OpenAICompatibleProvider` implementa una interfaz compatible con `/chat/completions`, timeout y errores HTTP. El estado se consulta en `GET /api/engine/models/status` sin revelar secretos. El proveedor de revisión es opcional y su salida se trata como dato no confiable; no puede aprobar ni desplegar.
