# CD a producción

El workflow `.github/workflows/cd-production.yml` despliega únicamente una revisión concreta de `main` y exige aprobación mediante el Environment `production` de GitHub. No se debe ejecutar el despliegue productivo hasta configurar las reglas de protección y todos los secretos requeridos.

## Cuándo se ejecuta

El workflow se inicia en dos casos:

1. Después de que el workflow `CI` termine correctamente sobre `main`.
2. Manualmente desde **Actions > CD Production > Run workflow**, opcionalmente indicando un SHA completo de 40 caracteres.

En ambos casos, el job queda detenido en `environment: production` hasta que un revisor autorizado aprueba el despliegue. Configura en **Settings > Environments > production**:

- Required reviewers: al menos dos revisores del equipo de producción.
- Branch/tag restriction: únicamente `main`.
- Variables y secretos solo dentro del Environment `production`.

## Secretos requeridos

Configura estos secretos en el Environment `production`:

- `PROD_HOST`: hostname o IP del servidor productivo.
- `PROD_USER`: usuario SSH dedicado, con permisos limitados para Docker.
- `PROD_SSH_KEY`: clave privada Ed25519 dedicada al deploy.
- `PROD_KNOWN_HOSTS`: salida revisada de `ssh-keyscan -H <host>`.
- `PROD_ENV_FILE`: ruta absoluta del archivo de entorno de la aplicación en el host, por ejemplo `/etc/axiom-ai/production.env`.
- `PROD_MIGRATION_ENV_FILE`: ruta absoluta de un archivo de entorno separado para migraciones, por ejemplo `/etc/axiom-ai/migration.env`.
- `PROD_REGISTRY_USER`: usuario con permiso de lectura de GHCR.
- `PROD_REGISTRY_TOKEN`: token de lectura de GHCR.

El archivo de aplicación debe contener como mínimo:

```dotenv
NODE_ENV=production
SESSION_SECRET=<secreto-aleatorio-de-32-o-mas-caracteres>
DATABASE_URL=postgresql://axiom_app:<password>@<db-host>:5432/<db>
ALLOWED_ORIGINS=https://<dominio-productivo>
```

El archivo de migración debe usar el rol migrador, separado del rol de la aplicación:

```dotenv
NODE_ENV=production
DATABASE_URL=postgresql://axiom_owner:<password>@<db-host>:5432/<db>
DB_SSL=true
DB_SSL_REJECT_UNAUTHORIZED=true
```

Nunca uses `postgres` como `DATABASE_URL` de la aplicación. El workflow ejecuta la migración en un contenedor efímero con `axiom_owner` y luego ejecuta la aplicación con `axiom_app`.

## Secuencia del despliegue

1. Resuelve el SHA de `main` validado por CI.
2. Construye y publica una imagen inmutable etiquetada con ese SHA en GHCR.
3. Hace login y pull en el host productivo.
4. Ejecuta `scripts/migrate.mjs` antes de cambiar el contenedor.
5. Reemplaza `axiom-ai-production` con límites de seguridad, filesystem de solo lectura y `no-new-privileges`.
6. Reintenta `GET /health` durante un máximo de 60 segundos.
7. Si el healthcheck falla, muestra los últimos logs y marca el job como fallido.

## Rollback

El rollback debe ejecutarse manualmente con una revisión anterior conocida y aprobada:

1. Abrir **Actions > CD Production > Run workflow**.
2. Indicar el SHA anterior en `revision`.
3. Obtener aprobación del Environment `production`.
4. Confirmar que las migraciones son compatibles hacia atrás antes de ejecutar.

El workflow no elimina imágenes por SHA; conserva la posibilidad de volver a una versión anterior mientras el registro y la política de retención lo permitan.

## Requisitos del host

El servidor debe disponer de Docker, `curl`, acceso saliente a GHCR y un firewall que permita únicamente el tráfico requerido. El puerto publicado por defecto es `3000`; debe quedar detrás del reverse proxy/TLS productivo y no exponerse directamente a Internet sin esa capa.
