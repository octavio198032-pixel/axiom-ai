# Arquitectura y estado de implementación — AXIOM AI

## Flujo funcional actual

1. **Acceso:** registro e inicio de sesión con `scrypt` y token HMAC-SHA256.
2. **Workspace:** recepción de archivos y análisis heurístico de imports, funciones y complejidad aproximada.
3. **Seguridad:** escaneo heurístico SAST de credenciales conocidas, rutas inseguras y límites de tamaño.
4. **Propuesta:** almacenamiento temporal en memoria y aprobación explícita.
5. **Sandbox:** creación de snapshots simulados y rollback sobre estado en memoria.
6. **Equipo:** participantes por proyecto y control RBAC básico.
7. **Créditos:** libro mayor temporal en memoria.
8. **Datos:** esquema PostgreSQL con políticas RLS para tablas de organización, proyectos, participantes, snapshots, propuestas, créditos y auditoría.

## Diferencia entre prototipo y producción

| Capacidad | Estado |
|---|---|
| API HTTP y autenticación | Implementado para prototipo |
| Contraseñas `scrypt` | Implementado |
| Token firmado y expiración | Implementado |
| Roles básicos | Implementado; requiere pruebas exhaustivas |
| Grafo AST | Heurístico, no AST completo |
| SAST | Heurístico, no sustituye un SAST profesional |
| Ejecución de tests de usuario | No implementada |
| RLS | SQL definido; integración y pruebas reales pendientes |
| Snapshots | Simulados en memoria; no generan archivos de backup |
| Rollback | Simulado en memoria |
| Créditos | Registro en memoria; límite diario no aplicado como bloqueo |
| Pull Request GitHub | Vista previa simulada; no crea PR real |
| Protección de rama | No configurada; no se afirma como activa |
| Despliegue | No implementado |
| Frontend | Componentes React presentes; falta pipeline de build |

## Principios de seguridad

- Toda ruta privada requiere token firmado.
- Los roles `viewer` y `reviewer` no pueden ejecutar análisis, aprobar propuestas ni hacer rollback.
- En producción `SESSION_SECRET` debe configurarse con al menos 32 caracteres.
- CORS solo autoriza orígenes declarados en `ALLOWED_ORIGINS`.
- No ejecutar código de usuario en el proceso principal del servidor.
- No considerar una propuesta lista para producción hasta verificar RLS, tests, revisión humana y protección de rama real.

## Siguiente fase técnica

1. Crear persistencia PostgreSQL completa y transacciones.
2. Asociar cada proyecto y recurso a una organización mediante claves foráneas compuestas.
3. Probar aislamiento RLS con dos organizaciones y roles diferentes.
4. Implementar sandbox aislado para ejecutar código y pruebas.
5. Integrar GitHub App y ciclo real de Pull Requests.
6. Construir frontend ejecutable, CI/CD, observabilidad y backups.
