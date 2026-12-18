AXIOM AI — MASTER DEVELOPMENT BLUEPRINT

Plan maestro de ingeniería, implementación y puesta en producción

Proyecto: AXIOM AI
Tipo: AI Engineering Platform / Autonomous Software Engineering
Responsable de implementación: Manus Agent
Repositorio de código: GitHub
Rama principal de desarrollo: development
Rama estable: main
Objetivo: Construir una plataforma de ingeniería de software asistida por inteligencia artificial, completamente integrada, verificable, segura y preparada para escalar.

---

PARTE I. MISIÓN Y OBJETIVO DEL PROYECTO

Construir AXIOM AI como una plataforma capaz de comprender, planificar, construir, modificar, ejecutar, probar, reparar y desplegar aplicaciones de software.

No se trata de desarrollar un chatbot que genere código.

Se trata de construir un sistema de ingeniería autónoma que coordine modelos LLM, agentes especializados, herramientas, entornos de ejecución, validadores y sistemas de despliegue.

El sistema debe poder:

1. Recibir solicitudes en lenguaje natural.
2. Comprender la intención del usuario.
3. Analizar proyectos existentes.
4. Identificar tecnologías y dependencias.
5. Diseñar arquitecturas.
6. Crear planes de implementación.
7. Dividir tareas complejas.
8. Seleccionar modelos de inteligencia artificial.
9. Seleccionar agentes especializados.
10. Identificar habilidades necesarias.
11. Incorporar capacidades aprobadas cuando falten.
12. Generar y modificar código.
13. Ejecutar aplicaciones.
14. Ejecutar pruebas reales.
15. Detectar problemas.
16. Reparar errores.
17. Volver a ejecutar pruebas.
18. Presentar resultados en una vista previa.
19. Solicitar aprobación del usuario.
20. Publicar o desplegar aplicaciones autorizadas.

Toda operación debe ser trazable y recuperable.

PARTE II. REGLAS OBLIGATORIAS DE DESARROLLO

1. Preservación del proyecto

Antes de comenzar:

- Inspeccionar el repositorio real de GitHub.
- Identificar su estructura.
- Revisar el código existente.
- Revisar documentación.
- Identificar funcionalidades implementadas.
- Identificar funcionalidades simuladas.
- Revisar dependencias.
- Revisar pruebas existentes.
- Identificar cambios pendientes.
- Crear un punto de recuperación.

No reconstruir desde cero si existen componentes funcionales.

No eliminar funcionalidades sin justificación técnica.

No reemplazar código funcional por implementaciones de demostración.

2. Desarrollo basado en evidencia

Una funcionalidad solo se considerará terminada cuando:

- Exista implementación.
- Exista conexión con sus dependencias.
- Exista persistencia cuando corresponda.
- Existan pruebas.
- Las pruebas se hayan ejecutado.
- Se hayan comprobado los resultados.

Diferenciar siempre entre:

- Implementado.
- Implementado parcialmente.
- Simulado.
- Pendiente.
- Verificado.

3. Desarrollo incremental

Trabajar por etapas y entregas pequeñas.

Cada etapa debe incluir:

1. Análisis.
2. Diseño.
3. Implementación.
4. Integración.
5. Pruebas.
6. Correcciones.
7. Documentación.
8. Commit en GitHub.
9. Informe de resultados.

No avanzar sobre bloqueos críticos sin resolverlos o documentar expresamente su dependencia.

PARTE III. LAS 13 ETAPAS DE IMPLEMENTACIÓN

ETAPA 0 — AUDITORÍA Y ESTABILIZACIÓN

Objetivo: conocer el estado real del proyecto antes de modificarlo.

Tareas:

- Inventario del repositorio.
- Análisis de arquitectura.
- Análisis frontend.
- Análisis backend.
- Análisis de bases de datos.
- Análisis de APIs.
- Análisis de agentes.
- Análisis de proveedores LLM.
- Análisis de seguridad.
- Análisis de pruebas.
- Análisis de integraciones.
- Detección de código simulado.
- Detección de módulos desconectados.
- Detección de errores y deuda técnica.

Revisar especialmente:

- Persistencia del Engine.
- Event Engine.
- Ejecución real mediante sandbox.
- Conexiones entre agentes y herramientas.
- Integración real con LLM.
- Conexión del frontend al Engine.
- Aislamiento multiusuario.
- Autorización y RLS.

Estos elementos han presentado limitaciones en evaluaciones anteriores. Comprobar su estado actual directamente en el repositorio, sin asumir que continúan iguales.

Entregables:

- /docs/audit/INITIAL_AUDIT.md
- /docs/audit/ARCHITECTURE_STATUS.md
- /docs/audit/TECHNICAL_DEBT.md
- /docs/audit/SECURITY_FINDINGS.md
- /docs/audit/IMPLEMENTATION_MATRIX.md

Criterio de aceptación:

El estado real del proyecto debe estar documentado y debe existir una línea base reproducible de pruebas.

ETAPA 1 — CORE ARCHITECTURE

Objetivo: establecer el núcleo de coordinación de toda la plataforma.

Desarrollar:

- Core Application.
- API Gateway.
- Authentication Manager.
- Authorization Manager.
- Project Manager.
- Organization Manager.
- Workspace Manager.
- Configuration Manager.
- State Manager.
- Audit Manager.
- Error Manager.
- Logging Manager.

Definir:

- Contratos entre módulos.
- Interfaces.
- Eventos.
- Esquemas de datos.
- Estados.
- Políticas de acceso.
- Manejo de errores.
- Versionado de APIs.

Todos los módulos deben utilizar contratos definidos.

No permitir dependencias circulares ni conexiones informales que dificulten el mantenimiento.

ETAPA 2 — PROJECT INTELLIGENCE

Objetivo: permitir que AXIOM AI comprenda proyectos completos.

Implementar:

- Project Scanner.
- File Analyzer.
- Repository Analyzer.
- AST Parser.
- Dependency Analyzer.
- Framework Detector.
- Language Detector.
- Architecture Detector.
- Code Relationship Analyzer.
- Impact Analysis.
- Project Context Builder.
- Project Memory.

Capacidades:

1. Analizar repositorios.
2. Comprender estructuras de carpetas.
3. Identificar lenguajes.
4. Identificar frameworks.
5. Detectar dependencias.
6. Comprender relaciones entre archivos.
7. Identificar módulos.
8. Detectar código duplicado.
9. Detectar riesgos.
10. Identificar puntos de modificación.
11. Construir un mapa de arquitectura.
12. Mantener contexto entre tareas.

El análisis debe utilizar parsers reales cuando estén disponibles y distinguir los resultados heurísticos de los resultados verificados.

ETAPA 3 — AUTONOMOUS CORE

Objetivo: desarrollar el cerebro de AXIOM AI.

Implementar:

- Intent Intelligence.
- Task Understanding.
- Complexity Analyzer.
- Strategic Planner.
- Task Decomposer.
- Decision Engine.
- Planning Engine.
- Execution Controller.
- Context Manager.
- Memory Manager.
- Policy Engine.
- Approval Manager.

Proceso:

1. Recibir solicitud.
2. Comprender objetivo.
3. Analizar contexto.
4. Determinar complejidad.
5. Identificar restricciones.
6. Identificar riesgos.
7. Crear plan.
8. Dividir tareas.
9. Establecer dependencias.
10. Seleccionar estrategia.
11. Solicitar aprobación si corresponde.
12. Entregar tareas al orquestador.

El plan debe poder actualizarse si aparecen errores, nuevas dependencias o cambios de requisitos.

ETAPA 4 — AGENT & SKILL SYSTEM

Objetivo: crear un sistema de agentes especializados y habilidades dinámicas.

Agentes principales

Implementar agentes especializados para:

- Arquitectura.
- Frontend.
- Backend.
- Bases de datos.
- UI/UX.
- Programación.
- Análisis de código.
- Seguridad.
- Testing.
- Debugging.
- Optimización.
- Documentación.
- DevOps.
- Despliegue.

Sistema de habilidades

Implementar:

- Agent Registry.
- Skill Registry.
- Skill Discovery.
- Skill Installer.
- Skill Validator.
- Skill Version Manager.
- Skill Permission Manager.
- Skill Dependency Manager.

El sistema debe detectar automáticamente las habilidades necesarias para cada proyecto.

Ejemplo:

Solicitud: construir una aplicación de comercio electrónico.

El sistema identifica que necesita:

- React o tecnología frontend apropiada.
- Backend.
- Base de datos.
- Autenticación.
- Gestión de productos.
- Carrito.
- Pagos.
- Seguridad.
- Testing.
- Despliegue.

Las habilidades disponibles deben reutilizarse.

Las nuevas habilidades deben pasar por revisión de código, compatibilidad, permisos y seguridad antes de activarse.

No permitir que una habilidad instalada obtenga permisos ilimitados.

ETAPA 5 — MODEL & TOOL ROUTER

Objetivo: conectar y administrar proveedores de inteligencia artificial y herramientas.

Model Router

Crear adaptadores independientes para los proveedores que se configuren.

Considerar:

- OpenAI.
- Anthropic.
- Google Gemini.
- Modelos compatibles con API OpenAI.
- Modelos locales mediante proveedores compatibles.

Implementar:

- Model Registry.
- Provider Registry.
- Model Selection.
- Model Capabilities.
- Context Window Management.
- Token Tracking.
- Cost Tracking.
- Fallback.
- Timeout.
- Retry.
- Rate Limit Handling.
- Provider Health Check.

El sistema debe seleccionar el modelo según:

- Tipo de tarea.
- Complejidad.
- Calidad requerida.
- Velocidad.
- Coste.
- Disponibilidad.
- Capacidades del modelo.

No depender de un único proveedor.

Tool Router

Crear integración para:

- GitHub.
- Terminal controlada.
- File System.
- Package Managers.
- Build Systems.
- Test Runners.
- Linters.
- Code Analyzers.
- Browsers de pruebas.
- Servicios de despliegue.

Cada herramienta debe tener un contrato, permisos y límites de ejecución.

ETAPA 6 — EXECUTION ENGINE

Objetivo: construir el motor que realiza trabajo real sobre el proyecto.

Implementar:

- Task Engine.
- Execution Planner.
- Workspace Manager.
- File Operations.
- Code Generator.
- Code Editor.
- Patch Manager.
- Command Runner.
- Build Runner.
- Test Runner.
- Execution History.
- Execution Result Manager.

Capacidades:

1. Crear archivos.
2. Modificar archivos.
3. Eliminar archivos mediante autorización.
4. Aplicar parches.
5. Instalar dependencias autorizadas.
6. Ejecutar comandos.
7. Construir aplicaciones.
8. Ejecutar pruebas.
9. Capturar errores.
10. Registrar resultados.
11. Restaurar versiones.
12. Mantener historial de cambios.

El motor debe operar sobre una copia de trabajo aislada y no modificar directamente la rama estable.

Implementar operaciones transaccionales cuando sea posible.

ETAPA 7 — SANDBOX INFRASTRUCTURE

Objetivo: ejecutar código generado sin comprometer la plataforma.

Implementar:

- Container Manager.
- Sandbox Manager.
- Workspace Isolation.
- Resource Limits.
- Process Isolation.
- Network Policies.
- File Permissions.
- Execution Timeout.
- Temporary Storage.
- Cleanup Manager.
- Runtime Monitoring.

Requisitos:

- Límites de CPU.
- Límites de memoria.
- Límites de almacenamiento.
- Tiempo máximo.
- Control de procesos.
- Red restringida.
- Gestión segura de archivos.
- Separación entre usuarios.
- Eliminación de entornos temporales.
- Registro de ejecución.

Evaluar Docker y microVM según el nivel de aislamiento requerido.

No permitir acceso de los procesos ejecutados a secretos internos.

Validar el funcionamiento real del sandbox en el entorno donde se desplegará.

ETAPA 8 — VERIFICATION & SELF-REPAIR

Objetivo: crear un sistema que compruebe el trabajo y pueda corregir errores.

Implementar:

- Verification Engine.
- Static Analysis.
- AST Validation.
- Type Checking.
- Linting.
- Unit Testing.
- Integration Testing.
- E2E Testing.
- Security Testing.
- Build Validation.
- Runtime Validation.
- Regression Testing.
- Self-Repair Engine.

Bucle:

Detectar → Clasificar → Investigar → Proponer solución → Aplicar parche → Ejecutar pruebas → Comparar → Aprobar o revertir.

Reglas:

- Máximo de tres intentos automáticos por defecto.
- Mantener evidencias.
- No alterar pruebas para ocultar fallos.
- No aceptar errores críticos.
- No sobrescribir cambios del usuario.
- Permitir reversión.
- Registrar cada reparación.
- Solicitar aprobación para operaciones de alto impacto.

ETAPA 9 — EVENT & WORKFLOW ENGINE

Objetivo: controlar los procesos completos y permitir ejecución persistente.

Implementar:

- Event Engine.
- Workflow Orchestrator.
- Dynamic Workflow Engine.
- State Manager.
- Event Store.
- Workflow Registry.
- Queue Manager.
- Scheduler.
- Retry Manager.
- Dead Letter Queue.
- Failure Recovery.
- Human Approval.
- Audit Trail.

Características:

- Eventos versionados.
- Workflows secuenciales.
- Workflows paralelos.
- Condiciones.
- Dependencias.
- Reintentos.
- Idempotencia.
- Recuperación después de interrupciones.
- Cancelación.
- Reanudación.
- Trazabilidad.

Utilizar PostgreSQL como fuente persistente de verdad y Redis cuando sea necesario para colas, caché o coordinación.

Implementar Outbox/Inbox cuando corresponda.

No utilizar estructuras en memoria como única fuente de estado de procesos importantes.

ETAPA 10 — FRONTEND & USER EXPERIENCE

Objetivo: desarrollar una interfaz profesional que permita controlar toda la plataforma.

La interfaz debe contar con tres áreas principales.

A. Panel de instrucciones

Permite:

- Describir aplicaciones.
- Solicitar modificaciones.
- Adjuntar archivos.
- Seleccionar proyectos.
- Consultar planes.
- Aprobar acciones.
- Conversar con AXIOM AI.

B. Panel de previsualización

Permite:

- Visualizar aplicaciones.
- Ver cambios en tiempo real.
- Navegar por las páginas.
- Inspeccionar resultados.
- Consultar versiones.
- Comparar cambios.

C. Panel de actividad y validación

Permite visualizar:

- Agentes activos.
- Tareas.
- Modelos utilizados.
- Herramientas.
- Estado de ejecución.
- Logs.
- Errores.
- Pruebas.
- Reparaciones.
- Costes.
- Aprobaciones.

Implementar también:

- Dashboard.
- Project Explorer.
- Code Editor.
- File Explorer.
- Terminal controlada.
- Agent Monitor.
- Workflow Visualizer.
- Test Dashboard.
- Deployment Manager.
- Settings.
- Usage & Billing.

Toda la interfaz debe consumir las APIs reales.

No utilizar datos simulados como si fueran actividad real.

ETAPA 11 — DELIVERY & DEPLOYMENT

Objetivo: permitir entregar proyectos y publicarlos de manera controlada.

Implementar:

- Git Integration.
- GitHub App o integración segura equivalente.
- Repository Manager.
- Branch Manager.
- Commit Manager.
- Pull Request Manager.
- Version Manager.
- Release Manager.
- Deployment Manager.
- Environment Manager.
- Rollback Manager.

Flujo:

1. Usuario aprueba resultado.
2. AXIOM verifica el proyecto.
3. Crea o actualiza una rama de trabajo.
4. Genera commits.
5. Presenta diferencias.
6. Crea Pull Request cuando corresponda.
7. Ejecuta CI.
8. Solicita autorización para despliegue.
9. Despliega.
10. Comprueba disponibilidad.
11. Registra la versión.

No publicar cambios automáticamente en producción sin autorización.

ETAPA 12 — SECURITY, SCALING & PRODUCTION

Objetivo: preparar AXIOM AI para usuarios y proyectos reales.

Implementar:

Seguridad

- Authentication.
- RBAC.
- Autorización granular.
- Multi-tenancy.
- PostgreSQL RLS.
- Secret Management.
- API Rate Limiting.
- Protección contra inyecciones.
- Protección SSRF.
- Protección XSS y CSRF cuando corresponda.
- Protección contra prompt injection.
- Auditoría de operaciones.
- Aislamiento de ejecución.

Infraestructura

- PostgreSQL.
- Redis.
- Object Storage.
- Queue Workers.
- Background Jobs.
- Monitoring.
- Metrics.
- Structured Logging.
- Error Tracking.
- Backups.
- Disaster Recovery.

SaaS

- Organizaciones.
- Usuarios.
- Roles.
- Proyectos.
- Planes.
- Cuotas.
- Límites de consumo.
- Facturación.
- Seguimiento de costes LLM.
- Gestión de suscripciones.

Escalabilidad

- Procesamiento asíncrono.
- Workers independientes.
- Control de concurrencia.
- Escalado horizontal.
- Caché.
- Gestión de carga.
- Optimización de consultas.

No declarar producción preparada sin pruebas de seguridad, recuperación, rendimiento y aislamiento.

PARTE IV. CONEXIÓN GENERAL DE LOS MÓDULOS

Todos los módulos deben conectarse mediante contratos y eventos definidos.

Flujo obligatorio:

Usuario
→ Frontend
→ API Gateway
→ Authentication & Authorization
→ Project Intelligence
→ Autonomous Core
→ Strategic Planner
→ Agent Orchestrator
→ Model Router / Tool Router
→ Execution Engine
→ Sandbox
→ Verification Engine
→ Self-Repair
→ Event Engine
→ Delivery Engine
→ Frontend.

El Event Engine y el Audit Engine deben registrar el ciclo completo.

El State Manager debe permitir conocer el estado de cada tarea.

El Policy Engine debe controlar qué acciones pueden ejecutarse y cuáles necesitan autorización.

Las dependencias deben ser explícitas y verificables.

PARTE V. TECNOLOGÍAS Y CRITERIOS DE IMPLEMENTACIÓN

Primero inspeccionar el stack existente y conservar las tecnologías funcionales.

Tomar como referencia la arquitectura actual basada en Node.js, API REST, React/Vite y PostgreSQL.

Evaluar y utilizar cuando corresponda:

- TypeScript.
- Node.js.
- React.
- Vite.
- PostgreSQL.
- Redis.
- Docker.
- MicroVM para aislamiento avanzado.
- GitHub API.
- Proveedores LLM mediante adaptadores.
- Sistemas de testing automatizado.

No introducir nuevas tecnologías sin justificar su necesidad.

No crear servicios adicionales que puedan implementarse correctamente en módulos existentes.

PARTE VI. GITHUB COMO FUENTE PRINCIPAL DEL PROYECTO

ESTA PARTE ES OBLIGATORIA.

Todo el desarrollo debe mantenerse documentado y guardado en el repositorio GitHub del proyecto.

1. Repositorio

Antes de trabajar, identificar el repositorio conectado y comprobar que Manus tiene acceso de lectura y escritura.

No crear otro repositorio si ya existe uno válido.

2. Estrategia de ramas

- main: versión estable.
- development: integración del desarrollo.
- feature/*: funcionalidades independientes.
- fix/*: correcciones.
- release/*: versiones preparadas para publicación.

No modificar main directamente.

3. Organización documental

Mantener una estructura equivalente a:

/docs
/architecture
SYSTEM_ARCHITECTURE.md
MODULES.md
DATA_FLOW.md
API_CONTRACTS.md
EVENT_ARCHITECTURE.md

/planning
MASTER_PLAN.md
ROADMAP.md
IMPLEMENTATION_STATUS.md
ACCEPTANCE_CRITERIA.md

/modules
PROJECT_INTELLIGENCE.md
AUTONOMOUS_CORE.md
AGENT_SYSTEM.md
MODEL_ROUTER.md
EXECUTION_ENGINE.md
SANDBOX.md
VERIFICATION_ENGINE.md
EVENT_ENGINE.md
DELIVERY_ENGINE.md

/security
SECURITY_ARCHITECTURE.md
THREAT_MODEL.md
SECURITY_FINDINGS.md
ACCESS_CONTROL.md

/testing
TEST_STRATEGY.md
TEST_RESULTS.md
INTEGRATION_TESTS.md
E2E_TESTS.md

/operations
DEPLOYMENT.md
ENVIRONMENTS.md
BACKUP_RECOVERY.md
MONITORING.md

/reports
AUDIT_REPORTS.md
PHASE_REPORTS.md
CHANGELOG.md
KNOWN_ISSUES.md

4. Commits obligatorios

Al terminar cada entrega:

- Guardar código.
- Guardar documentación.
- Actualizar el estado.
- Ejecutar pruebas.
- Crear commit.
- Subir los cambios a development.

Los commits deben describir claramente los cambios.

No realizar commits con secretos, credenciales, archivos temporales ni datos personales.

5. Pull Requests

Cada etapa importante debe tener un Pull Request revisable cuando el flujo de GitHub lo permita.

Incluir:

- Objetivo.
- Archivos afectados.
- Cambios.
- Pruebas.
- Evidencias.
- Riesgos.
- Problemas pendientes.

La rama main solo recibirá versiones verificadas y aprobadas.

6. Continuidad

Al comenzar cada nueva sesión:

1. Leer MASTER_PLAN.md.
2. Leer IMPLEMENTATION_STATUS.md.
3. Revisar commits recientes.
4. Comprobar estado de development.
5. Identificar tareas pendientes.
6. Continuar desde el último punto confirmado.

No volver a desarrollar módulos que ya estén implementados y verificados.

PARTE VII. CRITERIOS GLOBALES DE ACEPTACIÓN

AXIOM AI no se considerará completo hasta demostrar los siguientes escenarios.

Prueba A: Crear aplicación

El usuario describe una aplicación.

AXIOM debe analizar, planificar, generar, ejecutar y mostrar la aplicación.

Prueba B: Modificar aplicación existente

El usuario solicita una modificación.

AXIOM debe comprender el proyecto, identificar los archivos afectados, aplicar cambios y verificar que las funcionalidades anteriores continúen funcionando.

Prueba C: Resolver errores

El usuario entrega un proyecto con errores.

AXIOM debe identificarlos, determinar sus causas, proponer reparaciones, aplicarlas de manera controlada y ejecutar pruebas.

Prueba D: Trabajo multiagente

Una tarea compleja debe distribuirse entre agentes especializados.

Se debe demostrar la comunicación, asignación y consolidación de resultados.

Prueba E: Recuperación

Interrumpir un proceso de prueba.

Comprobar que AXIOM puede recuperar su estado desde almacenamiento persistente.

Prueba F: Seguridad

Intentar acceder a datos de otro usuario y realizar operaciones no autorizadas.

Comprobar que los controles bloquean las acciones.

Prueba G: Entrega

Generar una aplicación, aprobarla, crear una versión y preparar su despliegue.

Comprobar que existe un historial de todos los cambios.

PARTE VIII. GESTIÓN DE CALIDAD

Mantener una matriz permanente:

Indicador| Condición de aceptación
Build| Sin errores
Tipado| Sin errores críticos
Pruebas unitarias| Todas las obligatorias pasan
Integración| Todas las obligatorias pasan
E2E| Escenarios críticos pasan
Seguridad| Sin vulnerabilidades críticas o altas sin resolver
Persistencia| Recuperación demostrada
Sandbox| Aislamiento demostrado
LLM| Integración real demostrada
Agentes| Ejecución real demostrada
Frontend| Conectado a servicios reales
GitHub| Código y documentación sincronizados

Las pruebas deben incluir resultados reproducibles. No aceptar porcentajes de avance inventados ni métricas basadas en archivos creados.

PARTE IX. INFORME DE CIERRE DE CADA ETAPA

Al terminar cada etapa generar:

1. Objetivo.
2. Trabajo realizado.
3. Arquitectura modificada.
4. Archivos creados.
5. Archivos modificados.
6. Funcionalidades implementadas.
7. Integraciones realizadas.
8. Pruebas ejecutadas.
9. Evidencias.
10. Errores detectados.
11. Errores corregidos.
12. Problemas pendientes.
13. Riesgos.
14. Commit GitHub.
15. Próxima etapa.

Clasificar el estado:

- COMPLETADO Y VERIFICADO.
- IMPLEMENTADO PARCIALMENTE.
- BLOQUEADO.
- PENDIENTE.

PARTE X. INSTRUCCIÓN FINAL PARA MANUS

Asume la responsabilidad técnica de desarrollar AXIOM AI siguiendo este documento.

No te limites a analizar ni a producir documentación.

Debes implementar las funcionalidades reales, integrar los módulos, ejecutar pruebas, corregir problemas y mantener el repositorio actualizado.

Trabaja de forma autónoma dentro de los permisos concedidos.

No inventes credenciales, integraciones ni resultados.

No simules la ejecución de servicios externos.

No elimines características funcionales sin una justificación y aprobación cuando corresponda.

No expongas secretos.

No despliegues cambios irreversibles ni realices operaciones de producción sin autorización.

Si existe una dependencia externa que no puede conectarse por falta de credenciales, implementa su adaptador, documenta lo pendiente y continúa con el resto.

REGLA PRINCIPAL:

Cada avance debe quedar reflejado en código, pruebas, documentación y GitHub.

El resultado final debe ser una plataforma de ingeniería asistida por IA que funcione como un sistema integrado, no una demostración visual ni un conjunto de módulos independientes.

Comienza por la ETAPA 0, realiza la auditoría del repositorio y establece la línea base.

Después desarrolla las etapas según sus dependencias, sin detener el trabajo por tareas que puedan realizarse independientemente.

Mantén MASTER_PLAN.md e IMPLEMENTATION_STATUS.md actualizados durante todo el proyecto.

El objetivo es entregar AXIOM AI completamente implementado, integrado, probado, seguro y preparado para producción.
