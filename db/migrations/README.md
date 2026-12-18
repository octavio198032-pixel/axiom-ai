# Migraciones

`db/schema.sql` es el esquema inicial idempotente del prototipo. Se ejecuta con:

```bash
DATABASE_URL=postgres://usuario:password@localhost:5432/axiom npm run db:migrate
```

Las próximas modificaciones de base de datos deben agregarse como migraciones numeradas y ejecutarse dentro de una transacción. Antes de producción se recomienda adoptar una tabla de versiones y una herramienta formal de migraciones.

## Grants y rol de aplicación

Después de aplicar el esquema, ejecutar `npm run db:grants` como rol migrador/owner. Este paso crea `axiom_app` como rol `NOLOGIN`, revoca su acceso directo de lectura a `users` y `organizations`, y concede el lookup de autenticación mediante `auth_lookup_user_by_email(text)`. La aplicación no debe ejecutar este script.
