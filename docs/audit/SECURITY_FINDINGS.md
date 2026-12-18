# Hallazgos de seguridad iniciales

## Controles verificados

- Autenticación por sesión y aislamiento por organización.
- RBAC para acciones sensibles.
- Rate limiting en autenticación.
- Validación de paths, duplicados, tamaño y patrones de secretos en artefactos.
- Reparaciones limitadas a archivos existentes bajo `src/` y sujetas a aprobación.
- Hashes base para detectar cambios antes de aplicar una reparación.
- Sandbox cerrado por defecto, sin red y con límites cuando se configura.
- SAST y controles RLS disponibles en pruebas/integraciones.
- Secretos no incluidos en el diff auditado.

## Riesgos pendientes

1. No existe evidencia de sandbox Docker real en esta sesión; el aislamiento debe probarse en el entorno de ejecución objetivo.
2. El despliegue remoto depende de secretos de GitHub aún no disponibles.
3. Stores en memoria pueden perder propuestas, aprobaciones o estado si no se activa persistencia.
4. La integración LLM real requiere configuración externa y debe probarse sin exponer claves.
5. Faltan pruebas operativas completas de recuperación, carga y observabilidad.

## Resolución requerida

Mantener el runner desactivado hasta demostrar sus límites. Configurar secretos solo mediante GitHub Environment Secrets. Ejecutar pruebas de seguridad y persistencia en CI con servicios controlados. No declarar producción preparada mientras exista cualquiera de estos riesgos de alta prioridad sin evidencia mitigadora.
