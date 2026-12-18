# AXIOM AI — Roadmap incremental

## Prioridad inmediata: estabilización y evidencia

1. Mantener `development` como rama de integración y usar recuperación antes de cambios sensibles.
2. Verificar CI y Security del commit actual.
3. Configurar los secretos del entorno `staging` y ejecutar un despliegue real con healthcheck.
4. Completar la auditoría de Etapa 0 con revisiones de seguridad, persistencia, frontend y módulos desconectados.

## Siguiente incremento técnico

1. Completar los contratos de Project, Organization, Workspace y State Manager sin duplicar la lógica actual de `server.mjs`.
2. Persistir de forma durable y multiinstancia las tareas Engine, propuestas, aprobaciones y eventos.
3. Completar runner Docker con imagen confiable, límites reproducibles, evidencia de build/test y cleanup.
4. Revalidar y registrar rollback después de cada reparación aprobada.
5. Separar contratos de planner, executor, validator y repairer con evidencia auditable.

## Evolución de plataforma

1. Consolidar Project Intelligence y análisis de dependencias reales.
2. Completar autonomía supervisada con límites de coste, intentos, tiempo y alcance.
3. Ampliar frontend operacional para tareas, agentes, modelos, validaciones, reparaciones, costes y aprobaciones.
4. Completar Delivery Engine con branches, PR, releases, environments y rollback verificables.
5. Ejecutar pruebas de seguridad, RLS, recuperación, carga y aislamiento antes de declarar producción.

## Regla de avance

No avanzar una etapa crítica ocultando un bloqueo anterior. Cada incremento debe incluir implementación, integración, pruebas, documentación, commit en `development` y evidencia. `main` solo recibe cambios revisados y verificados.
