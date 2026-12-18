# CD a producción

El workflow `.github/workflows/cd-production.yml` despliega únicamente una revisión concreta de `main`. Está deliberadamente configurado para ejecución **manual**, exige escribir `DEPLOY` como confirmación y requiere aprobación mediante el Environment `production` de GitHub.

No se debe ejecutar el despliegue productivo hasta configurar las reglas de protección, el host y todos los secretos requeridos.

## Cuándo se ejecuta

El workflow solo se inicia manualmente desde **Actions > CD Production > Run workflow**. Deben completarse estos campos:

- `revision`: SHA completo de 40 caracteres. Déjalo vacío para desplegar el SHA del workflow seleccionado.
- `confirm`: escribe exactamente `DEPLOY`.

El job queda detenido en `environment: production` hasta que un revisor autorizado apruebe el despliegue. Configura en **Settings > Environments > production**:

- Required reviewers: al menos dos revisores del equipo de producción.
- Branch/tag restriction: únicamente `main`.
- Variables y secretos solo dentro del Environment `production`.

El workflow valida todos los secretos antes de iniciar el build o publicar una imagen en GHCR.

## Secretos requeridos

Configura estos secretos en el Environment `production`, no como secretos globales del repositorio:

- `PROD_HOST`: hostname o IP del servidor productivo.
- `PROD_USER`: usuario SSH dedicado, con permisos limitados para Docker.
- `PROD_SSH_KEY`: clave privada Ed25519 dedicada al deploy.
- `PROD_KNOWN_HOSTS`: salida revisada de `ssh-keyscan -H <host>`.
- `PROD_ENV_FILE`: ruta absoluta del archivo de entorno de la aplicación en el host, por ejemplo `/etc/axiom-ai/production.env`.
- `PROD_MIGRATION_ENV_FILE`: ruta absoluta de un archivo de entorno separado para migraciones, por ejemplo `/etc/axiom-ai/migration.env`.
- `PROD_REGISTRY_USER`: usuario con permiso de lectura de GHCR.
- `PROD_REGISTRY_TOKEN`: token de lectura de GHCR.

El archivo de aplicación debe existir previamente en el host y contener como mínimo. El runtime debe usar `axiom_backend`, nunca un rol migrador ni `postgres`:

```dotenv
NODE_ENV=production
SESSION_SECRET=<secreto-aleatorio-de-32-o-mas-caracteres>
DATABASE_URL=postgresql://axiom_backend.<project-ref>:<password>@<session-pooler-host>:5432/postgres?sslmode=verify-full
ALLOWED_ORIGINS=https://<dominio-productivo>
```

### Migraciones con Supabase gestionado

El workflow actual ejecuta `scripts/migrate.mjs` dentro de un contenedor y, por tanto, necesita un rol que sea propietario de los objetos o tenga privilegios equivalentes. `axiom_backend` no puede ejecutar esa operación y `axiom_owner` no existe en `axiom-ai-prod`. En consecuencia, **CD Production permanece bloqueado para Supabase gestionado** hasta definir y probar un canal de migración autorizado (por ejemplo, una conexión administrativa protegida o un job de migraciones separado). No se debe crear un secreto ficticio ni ejecutar la aplicación con un rol privilegiado.

El archivo de migración documentado para el despliegue autoalojado queda únicamente como referencia histórica y no debe usarse contra `axiom-ai-prod`:

```dotenv
NODE_ENV=production
DATABASE_URL=postgresql://axiom_owner:<password>@<db-host>:5432/<db>
DB_SSL=true
DB_SSL_REJECT_UNAUTHORIZED=true
```

Nunca uses `postgres` como `DATABASE_URL` de la aplicación. El workflow no debe ejecutarse contra Supabase gestionado hasta resolver explícitamente la migración; una vez resuelta, la aplicación seguirá ejecutándose con `axiom_backend`.

## Configuración segura con GitHub CLI

Ejecuta estos comandos desde un equipo confiable y autenticado con permisos de administración del repositorio. No pegues claves privadas ni tokens en el chat ni los guardes en el repositorio.

```bash
REPO=octavio198032-pixel/axiom-ai
ENV=production

# Valores no multilinea: el CLI solicita el valor sin imprimirlo en la salida.
gh secret set PROD_HOST --repo "$REPO" --env "$ENV"
gh secret set PROD_USER --repo "$REPO" --env "$ENV"
gh secret set PROD_ENV_FILE --repo "$REPO" --env "$ENV"
gh secret set PROD_MIGRATION_ENV_FILE --repo "$REPO" --env "$ENV"
gh secret set PROD_REGISTRY_USER --repo "$REPO" --env "$ENV"

# Valores multilinea o sensibles: cargar desde archivos locales protegidos.
gh secret set PROD_SSH_KEY --repo "$REPO" --env "$ENV" < ~/.ssh/axiom-production-ed25519
ssh-keyscan -H <host-productivo> > /tmp/axiom-production-known-hosts
chmod 600 /tmp/axiom-production-known-hosts
gh secret set PROD_KNOWN_HOSTS --repo "$REPO" --env "$ENV" < /tmp/axiom-production-known-hosts
read -r -s -p 'Token de lectura GHCR: ' GHCR_TOKEN; echo
gh secret set PROD_REGISTRY_TOKEN --repo "$REPO" --env "$ENV" <<< "$GHCR_TOKEN"
unset GHCR_TOKEN
```

Antes de usar `ssh-keyscan`, verifica la huella de la clave del servidor por un canal independiente. No aceptes una huella no verificada.

También puede hacerse desde **Settings > Environments > production > Environment secrets > New environment secret**. GitHub no permite leer posteriormente el valor de un secreto; solo puede reemplazarse.

## Secuencia del despliegue

1. Un operador abre **Actions > CD Production > Run workflow** desde `main`.
2. Escribe `DEPLOY` y, opcionalmente, el SHA validado.
3. GitHub exige aprobación del Environment `production`.
4. Valida todos los secretos antes de construir o publicar.
5. Resuelve el SHA seleccionado.
6. Configura SSH con `known_hosts` fijado.
7. Construye y publica una imagen inmutable etiquetada con ese SHA en GHCR.
8. Hace login y pull en el host productivo.
9. En un host autoalojado, ejecuta `scripts/migrate.mjs` antes de cambiar el contenedor. Para `axiom-ai-prod`, este paso permanece bloqueado hasta disponer de un migrador compatible y probado.
10. Reemplaza `axiom-ai-production` con límites de seguridad, filesystem de solo lectura y `no-new-privileges`.
11. Reintenta `GET /health` durante un máximo de 60 segundos.
12. Si el healthcheck falla, muestra los últimos logs y marca el job como fallido.

## Rollback

El rollback debe ejecutarse manualmente con una revisión anterior conocida y aprobada:

1. Abrir **Actions > CD Production > Run workflow** desde `main`.
2. Indicar el SHA anterior en `revision`.
3. Escribir `DEPLOY`.
4. Obtener aprobación del Environment `production`.
5. Confirmar que las migraciones son compatibles hacia atrás antes de ejecutar.

El workflow no elimina imágenes por SHA; conserva la posibilidad de volver a una versión anterior mientras el registro y la política de retención lo permitan.

## Requisitos del host

El servidor debe disponer de Docker, `curl`, acceso saliente a GHCR y un firewall que permita únicamente el tráfico requerido. El puerto publicado por defecto es `3000`; debe quedar detrás del reverse proxy/TLS productivo y no exponerse directamente a Internet sin esa capa.
