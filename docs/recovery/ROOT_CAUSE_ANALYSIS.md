# Análisis de causas raíz

## ERR-001 y ERR-002: verificación local incompleta

**Síntoma:** la comprobación sintáctica pasa, pero la suite falla al importar `pg` y el build no puede iniciarse porque Vite no está instalado.  
**Causa raíz:** el checkout se obtuvo sin `node_modules` y la política de esta auditoría impidió instalar dependencias durante el diagnóstico.  
**Control existente:** CI ejecuta `npm ci`, build, tests, runner Docker y PostgreSQL/RLS.  
**Riesgo:** la evidencia local es parcial.  
**Acción:** ejecutar una repetición controlada con el lockfile, sin modificar `package.json` ni `package-lock.json`.

## ERR-003: staging bloqueado en SSH

**Síntoma:** la imagen se construye y publica, pero `Configure SSH` falla y el deploy se omite.  
**Causa raíz:** faltan secretos de entorno de staging exigidos por el workflow.  
**Control existente:** el workflow valida variables antes de abrir una conexión.  
**Riesgo:** staging no ofrece evidencia de despliegue, healthcheck ni rollback.  
**Acción:** configurar los secretos en GitHub Environment `staging`, validar el host conocido y ejecutar el workflow sin cambiar el código.

## ERR-004: estado distribuido parcialmente

**Síntoma:** algunas rutas consultan PostgreSQL cuando existe `platformStore`, pero mantienen `Map`/`Set` como fallback y para propuestas/aprobaciones.  
**Causa raíz:** la migración a persistencia durable es incremental y no todos los agregados tienen repositorio.  
**Riesgo:** reinicios pierden datos en modo memoria; varias instancias pueden divergir.  
**Acción:** definir disponibilidad por modo y persistir las entidades críticas antes de prometer operación multiinstancia.

## ERR-005: arquitectura declarada mayor que la implementación

**Síntoma:** los nombres Strategic Planner, Autonomous Core, Tool Router y Delivery Engine no aparecen como módulos dedicados conectados.  
**Causa raíz:** varias capacidades están agrupadas en `TaskEngine`, `AgentOrchestrator`, routers y workflows existentes.  
**Riesgo:** archivos visuales o documentación pueden dar una impresión de funcionalidad que no tiene contrato ejecutable.  
**Acción:** mantener la clasificación como pendiente hasta tener módulo, endpoint, prueba y evidencia operacional.

## ERR-006 y ERR-008: validación estática confundida con ejecución

**Síntoma:** preflight y preview producen resultados seguros, pero no ejecutan el proyecto generado.  
**Causa raíz:** el runner se cierra por defecto y la preview se diseñó como representación estática.  
**Control existente:** los documentos de Fase 3 y Fase 4 declaran explícitamente estas limitaciones; la verificación exige evidencia interna del runner.  
**Acción:** conservar estados separados y habilitar ejecución solo con imagen fijada, red bloqueada y evidencia verificable.

## ERR-007 y ERR-009: ciclos de reparación y presupuesto incompletos

**Síntoma:** la reparación requiere aprobación y las reservas tienen un plan de ciclo de vida aún no totalmente cubierto.  
**Causa raíz:** el diseño prioriza compuertas de seguridad y entrega incremental.  
**Riesgo:** no hay autocorrección durable ni reconciliación completa ante reinicios o concurrencia.  
**Acción:** completar persistencia, idempotencia, liquidación, expiración y pruebas de concurrencia antes de habilitar automatismo.

## ERR-011: divergencia entre ramas

**Síntoma:** `development` está tres commits por delante de `main`, con contratos, documentación y cambios en CD.  
**Causa raíz:** desarrollo y promoción no se han reunido en `main`.  
**Riesgo:** un auditor puede revisar documentación de `development` y asumir que está desplegada en `main`.  
**Acción:** adoptar una regla explícita de promoción y documentar el commit que representa cada entorno.
