# Matriz de implementación y evidencia

| Capacidad | Evidencia en código/pruebas | Clasificación | Próxima evidencia necesaria |
|---|---|---|---|
| Planificación de tareas | `TaskEngine`, `SkillRegistry`, API Engine tests | Verificada localmente | Persistencia tras reinicio |
| Orquestación multiagente | registries, `AgentOrchestrator`, workflow tests | Verificada localmente | Ejecución con proveedor configurado |
| Gateway LLM | adapters, gateway y phase5 tests | Parcial | Proveedor real controlado y métricas |
| Generación | `GenerationPipeline`, allowlist y hashes | Parcial | Runner real del artefacto |
| Preflight | `PreflightVerificationEngine` y tests | Verificada estáticamente | Build/test real |
| Reparación supervisada | proposal, approval, hash y phase6 test | Verificada localmente | Persistencia multiinstancia y rollback real |
| Sandbox | `SandboxAdapter` y tests inyectados | Parcial | Docker real con imagen fijada |
| Persistencia | repositorios y pruebas DB opcionales | Parcial | Ejecución PostgreSQL CI y recuperación |
| Seguridad | auth, RBAC, SAST, RLS tests | Parcial | Revisión threat model y pruebas operativas |
| Frontend | React/Vite build y componentes | Parcial | Flujos Engine conectados y E2E |
| CI | workflows y runs históricos exitosos | Verificada por commit | CI del commit actual |
| CD Staging | workflow corregido y bloqueado por secretos | Bloqueada | Secretos, host y healthcheck remoto |
| Producción | workflow manual/gated | Pendiente | Aprobación, entorno y evidencia operativa |

Esta matriz se actualiza antes de promover una capacidad a completada.
