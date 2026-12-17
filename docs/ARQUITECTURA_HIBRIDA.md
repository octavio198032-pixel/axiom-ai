# Arquitectura híbrida de AXIOM

## Responsabilidades

| Sector | Tecnología | Estado en esta rama |
|---|---|---|
| Interfaz, editor, vistas y experiencia de usuario | React; entrada y cliente REST tipados en TypeScript | La entrada `src/main.tsx` usa TypeScript; los componentes existentes migran gradualmente desde JSX. |
| Control plane y API HTTP | Node.js / JavaScript (ESM) | Se conserva como API actual para reducir riesgo de una reescritura. |
| Planificación de workflows multiagente | Python + FastAPI | Servicio de planificación acotada, expuesto en `services/python_orchestrator`; se puede integrar con el control plane. |
| Análisis estático de archivos | Rust | Crate `engine/axiom-engine`; valida rutas/tamaños y busca algunos indicadores de secretos. Solo inspecciona texto. |
| Persistencia, RLS y auditoría | PostgreSQL / SQL | Esquema de dominio existente y almacenamiento de workflows; acceso por organización transaccional. |
| Transporte y eventos | REST/JSON inicialmente | WebSockets aún no se activan; se añadirán cuando haya un caso de sincronización en tiempo real que lo requiera. |
| Ejecución de código generado | Contenedor o microVM aislada | No implementado. El motor Rust actual NO ejecuta código. La política de herramientas no sustituye un sandbox de procesos. |

## Contratos locales

- Frontend: `src/platform/api-client.ts`; usa `requestJson<T>` para convertir errores HTTP en errores tipados.
- Planificador: `POST /v1/workflows/plan` en Python; acepta objetivo, modo, ID de workflow y límite de tareas. Si se conecta al control plane, este debe validar de nuevo las skills, los agentes y las políticas antes de aceptar el plan.
- Motor: JSON por stdin/stdout para el binario Rust; el adaptador Node usa `spawn` sin shell, controla tiempo y tamaño y solo se habilita con `RUST_ENGINE_BIN`.
- Persistencia: `PostgresPlatformStore.save()` serializa guardados por workflow para impedir que snapshots concurrentes terminen fuera de orden. Las lecturas de workflow requieren `organizationId` para conservar el ámbito RLS.

## Ejecución de desarrollo

```bash
# API y web existentes
npm ci
npm run dev

# Planificador Python
python -m pip install -e services/python_orchestrator
uvicorn services.python_orchestrator.app:app --host 127.0.0.1 --port 8010

# Motor de análisis Rust
cargo test --manifest-path engine/axiom-engine/Cargo.toml
cargo build --release --manifest-path engine/axiom-engine/Cargo.toml
RUST_ENGINE_BIN="$PWD/engine/axiom-engine/target/release/axiom-engine" npm start

# Validaciones cruzadas
npm run typecheck
python -m unittest discover -s services/python_orchestrator/tests -v
cargo test --manifest-path engine/axiom-engine/Cargo.toml
```

Para utilizar el planificador desde Node, definir `AXIOM_PYTHON_ORCHESTRATOR_URL=http://127.0.0.1:8010`; sin esa variable se conserva el planificador local actual. El servicio Python solo planifica, no llama modelos ni ejecuta agentes. Para habilitar análisis Rust, definir `RUST_ENGINE_BIN` a un binario compilado. Si el motor se configura y falla, el análisis debe fallar cerrado; no se debe ejecutar código de usuario como fallback.

## Secuencia sugerida

1. Validar persistencia/RLS con PostgreSQL real en integración.
2. Migrar gradualmente componentes React a TypeScript; no convertir todo el UI de una vez.
3. Operar el planificador Python tras el API gateway, con autenticación de servicio si se expone fuera de localhost.
4. Expandir el analizador Rust solo con reglas probadas y reportes compatibles.
5. Diseñar y validar un runner aislado real (CPU, memoria, disco, tiempo y red) antes de ejecutar cualquier código generado.
6. Añadir WebSockets, integración Git y despliegue de proyectos solo cuando sus contratos y límites estén definidos.
