# Deuda técnica y causas raíz

| Prioridad | Deuda | Causa | Resolución propuesta | Estado |
|---|---|---|---|---|
| Alta | CD Staging no demuestra despliegue | Secretos y host remoto no disponibles | Configurar entorno y repetir SSH, pull, run y healthcheck | Bloqueada externamente |
| Alta | Estado Engine parcialmente en memoria | Compatibilidad local y migración incremental | Completar repositorio durable, revisiones, eventos y recuperación | Pendiente |
| Alta | Sandbox real no demostrado | Falta imagen Docker confiable en entorno | Probar imagen fijada por digest con límites y evidencia | Pendiente |
| Media | Repair approval temporal en fallback | No todas las instalaciones usan repository | Persistir propuesta, hash, aprobación y aplicación | Parcial |
| Media | Cobertura de frontend operacional incompleta | UI creció por fases API | Conectar paneles a estados y eventos reales | Pendiente |
| Media | Pruebas opcionales omitidas | PostgreSQL/Docker no siempre disponibles | Ejecutarlas en CI con servicios declarados y publicar evidencia | Parcial |
| Baja | Documentación histórica duplicada | Fases anteriores conservaron documentos propios | Mantener índice y referenciar contratos canónicos | Pendiente |

No se eliminan módulos funcionales para resolver esta deuda. Cada corrección debe agregar prueba y actualizar la auditoría.
