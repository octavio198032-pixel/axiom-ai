# CD a staging

El workflow `.github/workflows/cd-staging.yml` se ejecuta después de un CI exitoso sobre `main` o manualmente desde **Actions > CD Staging > Run workflow**.

El flujo:

1. Usa el mismo commit validado por CI.
2. Construye una imagen Docker multi-stage con backend y frontend.
3. Publica la imagen en GHCR con el SHA y la etiqueta `staging`.
4. Accede al servidor de staging por SSH.
5. Hace pull de la imagen, reemplaza el contenedor `axiom-ai-staging` y comprueba `GET /health`.

## Secretos del Environment `staging`

Configura estos secretos en **Settings > Environments > staging**:

- `STAGING_HOST`: hostname o IP del servidor.
- `STAGING_USER`: usuario SSH con permisos para Docker.
- `STAGING_SSH_KEY`: clave privada Ed25519 dedicada al deploy.
- `STAGING_KNOWN_HOSTS`: salida de `ssh-keyscan -H <host>` revisada manualmente.
- `STAGING_ENV_FILE`: ruta absoluta del archivo `.env` ya creado en el servidor, por ejemplo `/etc/axiom-ai/staging.env`.
- `STAGING_CA_CERT_FILE`: ruta absoluta en el servidor de la CA PEM de Supabase, por ejemplo `/etc/axiom/supabase-root-2021-ca.crt`.
- `STAGING_REGISTRY_USER`: usuario con permiso de lectura del paquete GHCR.
- `STAGING_REGISTRY_TOKEN`: token de lectura de GHCR, guardado como secreto.

El archivo remoto debe contener al menos `NODE_ENV=production`, `SESSION_SECRET` de 32 o más caracteres, `DATABASE_URL` y `ALLOWED_ORIGINS`. Para Supabase debe usar el pooler de sesión, el rol `axiom_backend` del proyecto de desarrollo y estas variables TLS:

```dotenv
DB_SSL=true
DB_SSL_REJECT_UNAUTHORIZED=true
DB_SSL_ROOT_CERT=/run/secrets/supabase-root-2021-ca.crt
```

El workflow monta `STAGING_CA_CERT_FILE` como `/run/secrets/supabase-root-2021-ca.crt` dentro del contenedor. La CA debe existir previamente en el host y no se guarda en el repositorio. No uses la contraseña ni el endpoint de producción en staging.

El host necesita Docker, `curl`, acceso saliente a GHCR y a Supabase, y un firewall que permita solo el tráfico necesario. El contenedor se ejecuta con filesystem de solo lectura, `/tmp` temporal, capacidades Linux eliminadas y `no-new-privileges`. El Environment `staging` puede exigir aprobación manual antes del job de deploy.
