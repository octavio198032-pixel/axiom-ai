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
- Suite ampliada: 9 pruebas automatizadas pasando.

## No habilitado todavía (no declarar como terminado)
- Persistencia de tareas y artefactos conectada al PostgreSQL real.
- Integración de agentes con llamadas LLM para escribir y modificar código.
- Runner Docker/microVM, ejecución de builds, preview HMR y terminal controlada.
- Ciclo automático de depuración con tests reales.
- Adaptadores de despliegue web.
- Generadores de proyectos móviles iOS/Android y aplicaciones Windows.
- Agente local Windows y sincronización segura nube-escritorio.
- Autorización completa por membresía de proyecto y revisión integral de políticas RLS existentes.

## Criterio para activar ejecución
No configurar `AXIOM_SANDBOX_RUNNER_URL` hasta desplegar un servicio de ejecución aislado y auditado. Debe imponer límites de CPU, memoria, disco, tiempo, procesos, red saliente, credenciales efímeras y destrucción de workspace. El API actual no ejecuta código generado.
