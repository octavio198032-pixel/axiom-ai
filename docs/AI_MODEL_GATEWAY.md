# AI Model Gateway

## Objetivo

AXIOM AI debe recibir una **tarea de ingeniería** y no obligar al usuario a elegir un proveedor. El backend analiza la solicitud, consulta las capacidades y políticas disponibles, calcula costo y riesgo, y selecciona automáticamente el modelo más adecuado entre Claude, GPT, Gemini u otros proveedores.

```text
Frontend
  -> AI Gateway
     -> Complexity Analyzer
     -> Model Catalog
     -> Routing Policy
     -> Cost & Budget Guard
     -> Fallback / Circuit Breaker
     -> Audit & Usage Ledger
     -> Claude | GPT | Gemini | Future providers
```

Las claves de proveedor viven exclusivamente en el backend o en un gestor de secretos. Nunca se envían al frontend.

## Contrato normalizado

Todos los proveedores deben implementar el mismo puerto interno:

```js
export class LLMProvider {
  async healthCheck() {}
  async estimateCost(request) {}
  async generate(request) {}
  async analyzeCode(request) {}
}
```

El gateway recibe una intención independiente del proveedor:

```json
{
  "task": "refactor_code",
  "files": [{ "path": "src/auth/service.ts", "content": "..." }],
  "requirements": {
    "maxCostUsd": 0.5,
    "privacy": "no-training",
    "responseLanguage": "es"
  }
}
```

Y siempre devuelve una respuesta estable:

```json
{
  "operationId": "op-789",
  "success": true,
  "provider": "anthropic",
  "model": "selected-model",
  "result": { "summary": "...", "changes": [], "findings": [] },
  "usage": { "inputTokens": 12000, "outputTokens": 2300, "estimatedCostUsd": 0.18 },
  "routing": { "selectionMode": "automatic", "complexity": "high", "fallbackUsed": false }
}
```

## Selección automática

El router debe ejecutar este flujo:

1. Validar identidad, organización y permisos.
2. Redactar secretos y datos sensibles antes de enviar código externo.
3. Analizar tamaño, lenguaje, archivos, dependencias, complejidad y riesgo.
4. Filtrar proveedores por capacidad, privacidad, región y política organizacional.
5. Excluir proveedores sin salud, fuera de presupuesto o con circuito abierto.
6. Puntuar calidad esperada, contexto, latencia, costo y prioridad.
7. Ejecutar el proveedor principal con timeout e idempotency key.
8. Reintentar solo errores transitorios y usar fallback cuando sea seguro.
9. Registrar proveedor, modelo, tokens, costo, latencia y resultado.
10. Entregar una respuesta normalizada al frontend.

Ejemplo de política inicial:

```text
simple   -> modelo económico y rápido
medium   -> modelo general con buen contexto
high     -> modelo de razonamiento y contexto amplio
critical -> modelo fuerte + compuerta de seguridad + revisión humana
```

El costo nunca debe ser el único criterio. La decisión debe respetar capacidades, disponibilidad, privacidad, residencia de datos, latencia, carga y presupuesto.

## Perfil inicial recomendado por roles

La propuesta inicial se implementa como un perfil declarativo en `gateway-role-profiles.mjs`. La interfaz de usuario puede mostrar nombres funcionales como “cerebro principal” o “programador principal”, mientras que el Gateway resuelve cada rol contra el catálogo real y registra el fallback utilizado.

| Rol | Selección solicitada | Configuración inicial segura | Estado |
|---|---|---|---|
| Cerebro principal | GPT-6 Astra | `openai/gpt-4.1` | Activo como fallback hasta registrar el modelo solicitado |
| Programador principal | Claude Sonnet | `anthropic/claude-3-7-sonnet-latest` | Activo |
| Especialista de arquitectura | Claude Opus | Claude Sonnet | Fallback explícito |
| Segundo razonador | Gemini | `google/gemini-2.5-pro` | Activo |
| Analizador visual | Gemini | Requiere entrada multimodal | Planificado |
| Investigación web | Perplexity | Requiere conector y secreto | Planificado |
| Extracción web | Firecrawl | Requiere conector y límites de dominio | Planificado |
| Generación de imágenes | GPT Image | Requiere adaptador de imágenes y presupuesto separado | Planificado |
| Enrutamiento | OpenRouter + adaptadores propios | Router interno de AXIOM | OpenRouter planificado |

Los nombres solicitados que no estén en `MODEL_CATALOG` no se activan automáticamente ni se presentan como disponibles. El perfil expone `configured`, `configuredModel` y `available` para que el backend y el frontend distingan entre activo, fallback y planificado. Esto evita que una etiqueta de producto provoque llamadas a un modelo inexistente o a un proveedor sin credenciales.

Los conectores externos deben incorporarse mediante el contrato común de proveedores, con health check, timeout, rate limit, circuit breaker, presupuesto, redacción de datos y adaptadores mockeados para CI. Las claves nunca se guardan en el perfil ni se envían al frontend.

## Integración con módulos existentes

| Módulo | Responsabilidad |
|---|---|
| `identity` | Usuario, organización, permisos y límites por tenant |
| `workspace-analysis` | Complejidad, lenguaje, dependencias y tamaño del código |
| `security-gates` | Redacción de secretos, riesgo y aprobación de tareas críticas |
| `governance` | Presupuesto, créditos, costo estimado y consumo real |
| `sandbox` | Aplicación aislada de cambios y rollback |
| `shared` | Validación, errores, timeouts, secretos y HTTP |

Estructura prevista:

```text
src/modules/ai-orchestration/
├── domain/
│   ├── llm-provider.mjs
│   ├── model-catalog.mjs
│   ├── complexity-analyzer.mjs
│   └── routing-policy.mjs
├── application/
│   ├── ai-orchestrator.mjs
│   ├── model-router.mjs
│   └── fallback-manager.mjs
├── infrastructure/
│   ├── openai-provider.mjs
│   ├── anthropic-provider.mjs
│   └── gemini-provider.mjs
├── ports/
│   └── secret-provider.mjs
└── index.mjs
```

## API propuesta

```text
POST  /api/ai/operations
GET   /api/ai/operations/:id
GET   /api/ai/providers
GET   /api/ai/models
POST  /api/ai/providers/:id/test
GET   /api/ai/usage
PATCH /api/ai/routing-policy
```

La operación principal podría ser:

```json
{
  "task": "analyze_security",
  "selectionMode": "auto",
  "requirements": {
    "maxCostUsd": 1,
    "requiredCapabilities": ["code-analysis"],
    "privacy": "no-training"
  },
  "payload": { "files": [] }
}
```

## Seguridad y control de costos

- `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` y `GOOGLE_AI_API_KEY` solo en backend/secrets manager.
- Tokens separados por entorno y organización cuando aplique.
- Rotación y mínimo privilegio para credenciales.
- Redacción de claves privadas, tokens, contraseñas y PII.
- Presupuesto mensual y límite por solicitud.
- Aprobación humana para tareas críticas o costosas.
- Circuit breaker por proveedor inestable.
- Timeout, retry con backoff y límites de respuesta.
- Idempotency key para evitar operaciones duplicadas.
- Auditoría inmutable del modelo elegido y del fallback.

Tablas recomendadas:

```text
ai_providers
ai_models
ai_routing_policies
ai_operations
ai_usage
ai_health_checks
```

Cada registro de operación debe incluir `organization_id`, `user_id`, `task`, `provider`, `model`, `complexity`, `estimated_cost`, `actual_cost`, `tokens`, `latency_ms`, `fallback_used`, `status` y timestamps.

## Plan de implementación

### Fase 1 — Contrato y simuladores

Crear `LLMProvider`, catálogo, analizador de complejidad, router y `MockProvider`. Cubrir selección, presupuesto, fallback y circuit breaker sin llamadas externas.

### Fase 2 — Primer proveedor real

Implementar un adaptador real, healthcheck, estimación de costo, timeout, normalización de respuesta y registro de consumo. Las pruebas usarán mocks; las llamadas reales se reservarán para staging.

### Fase 3 — Multi-proveedor

Añadir Claude, GPT y Gemini con capacidades declaradas, políticas por organización, fallback y comparación de costo/latencia.

### Fase 4 — Integración con AXIOM

Conectar el gateway con workspace, compuertas de seguridad, sandbox y gobernanza. Exponer operaciones desde el frontend con estado de progreso, proveedor seleccionado y consumo.

La regla de producto es: **el usuario solicita una tarea de ingeniería; AXIOM decide el modelo permitido que mejor la resuelve dentro de la política, el riesgo y el presupuesto**.

## Administrador Automático de IA

`AIAdministrator` administra el inventario de proveedores conectados sin acoplar la plataforma a un proveedor concreto. Puede:

- descubrir los modelos registrados y sus capacidades;
- ejecutar health checks bajo demanda;
- registrar éxito, fallos, latencia y costo promedio por modelo;
- calcular una tasa de éxito y priorizar candidatos saludables;
- recomendar un modelo según complejidad, capacidades y presupuesto;
- entregar alternativas para fallback;
- incorporar nuevos adaptadores sin modificar el dominio del Gateway.

El inventario administrativo se consulta mediante `GET /api/ai/admin/models` para roles `owner` y `admin`. El modo normal no realiza llamadas externas; para solicitar health checks explícitos se usa `GET /api/ai/admin/models?probe=true`. Las credenciales nunca forman parte de la respuesta. En CI, los proveedores se reemplazan por adaptadores mockeados.

Las métricas no sustituyen las políticas: un proveedor rápido pero caro, sin capacidad requerida, no saludable o fuera del presupuesto queda excluido. Un fallback solo se permite si el error es transitorio y la política de la operación lo permite.

## Descubrimiento automático de modelos y habilidades

AXIOM puede recibir manifiestos de nuevos modelos y skills sin modificar el núcleo de la plataforma. El ciclo es deliberadamente controlado:

```text
discover → validate manifest → pending_review → approve → activate
```

Un modelo descubierto debe declarar proveedor, nombre, capacidades y, cuando corresponda, calidad y precios. Una skill debe declarar identificador, versión, modos permitidos y un validador independiente. Los manifiestos inválidos quedan rechazados.

Endpoints administrativos:

```text
GET  /api/ai/admin/discovery
POST /api/ai/admin/discovery
POST /api/ai/admin/discovery/:id/approve
POST /api/ai/admin/discovery/:id/activate
```

Solo `owner` y `admin` pueden gestionar el ciclo. Activar un modelo requiere que exista un adaptador registrado para su proveedor; activar una skill no concede por sí solo permisos de archivos, red o ejecución. La incorporación nunca ejecuta código desconocido automáticamente: primero exige manifiesto válido, aprobación, sandbox, política y validación.

Los registros de descubrimiento están aislados por `organizationId`: una organización no puede listar, aprobar ni activar capacidades descubiertas por otra.

## Referencias de integración

- [Anthropic Messages API](https://docs.anthropic.com/en/api/messages)
- [OpenAI Chat Completions API](https://developers.openai.com/api/reference/chat-completions/overview/)
- [Google Gemini generateContent](https://ai.google.dev/api/generate-content)


## Asistencia contextual del workspace

El endpoint `POST /api/workspace/assist` conecta el archivo activo y los resultados del análisis con el Gateway. El cliente envía una acción (`explain_code`, `review_security`, `suggest_fix`, `summarize_risk` o `ask_file`), archivos y opcionalmente `ast`, `sast`, `proposal`, `projectId` y `question`. El backend crea una operación aislada por organización, compone instrucciones específicas de la acción y ejecuta el mismo `AIOrchestrator` que el Centro AI.

La respuesta mantiene el contrato normalizado e incluye `text`, `provider`, `model`, `usage` y `routing`. El frontend muestra routing automático, fallback, tokens y costo, mientras que las credenciales permanecen exclusivamente en backend. Las pruebas deben inyectar un orquestador mockeado; nunca se invocan Claude, GPT o Gemini reales durante CI.
