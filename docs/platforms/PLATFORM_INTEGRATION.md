# Integración entre plataformas de AXIOM AI

Este documento resume qué información pertenece a cada plataforma y cuál es el estado verificado. No contiene contraseñas, tokens, URLs con credenciales ni claves privadas.

## Estado por plataforma

| Plataforma | Propósito | Estado verificado | Pendientes |
|---|---|---|---|
| GitHub | Código fuente, ramas, workflows y documentación | Repositorio `octavio198032-pixel/axiom-ai`; rama activa `feat/supabase-dev-integration`; `main` no modificada | Token con permiso de escritura de secretos de Actions para configurar CI |
| Supabase dev | Desarrollo, migraciones, RLS y pruebas de aislamiento | Proyecto `axiom-ai-dev`, ref `jfyzpikqirbkxqzevsla`, región `sa-east-1`; migrado y validado | Cargar secretos en GitHub Actions y ejecutar el workflow manual |
| Supabase prod | Esquema y roles de producción | Proyecto `axiom-ai-prod`, ref `lonkrgyhhcpbabkybpxf`, región `sa-east-1`; migrado, validado y limpio | Conectar un runtime de producción cuando se defina y autorice su despliegue |
| Vercel | Posible hosting/deployment del runtime o frontend | Equipo `octavio198032-pixel`, plan Hobby; no hay proyecto vinculado al repositorio AXIOM ni despliegues registrados | Decidir si Vercel es el destino del runtime; crear proyecto solo después de definir framework, comandos, dominio y variables |
| Runtime protegido | Ejecución de AXIOM con conexión PostgreSQL | Credenciales separadas por entorno fuera del repositorio | Definir plataforma, secretos, observabilidad y procedimiento de promoción |

## Vercel

La consulta de contexto de despliegue de Vercel confirmó:

- Equipo: `octavio198032-pixel's projects`.
- Identificador del equipo: `team_sQNbUtcxwLAQaqF4pSjsvOOb`.
- Plan: Hobby.
- Proyectos Git vinculados: ninguno.
- Conexiones de origen adicionales: ninguna.
- Despliegues de AXIOM verificados: ninguno.

El repositorio no contiene `vercel.json`, `.vercel/` ni una integración de Vercel en sus workflows actuales. Tampoco se deben crear todavía variables de entorno en Vercel: `DATABASE_URL`, `DB_SSL_ROOT_CERT`, `SESSION_SECRET`, `ALLOWED_ORIGINS` y las claves de IA deben definirse junto con el runtime elegido y mantenerse como secretos del entorno correspondiente.

### Decisión pendiente antes de usar Vercel

AXIOM es un backend Node.js con conexión persistente a PostgreSQL, sesiones, trabajos y componentes de ejecución. Antes de crear un proyecto Vercel hay que confirmar que el modelo de ejecución elegido es compatible con esas necesidades. Si Vercel se usa solo para una interfaz web, el backend y sus secretos deben permanecer en la plataforma de runtime que se defina; no se deben duplicar credenciales de producción en Vercel.

## Reglas de custodia

1. El repositorio contiene código, migraciones, tests y documentación, nunca secretos.
2. GitHub Actions recibe únicamente los secretos de desarrollo necesarios para CI.
3. Supabase mantiene los datos y permisos de cada entorno; desarrollo y producción no comparten credenciales.
4. Vercel solo debe recibir variables que necesite un proyecto Vercel concreto y en el entorno concreto (`Preview` o `Production`).
5. Las credenciales de producción no se copian a CI ni a previews.
6. Todo cambio de plataforma se verifica y se documenta antes de promoverlo.
