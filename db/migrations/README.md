# Migraciones

`db/schema.sql` es el esquema inicial idempotente del prototipo. Se ejecuta con:

```bash
DATABASE_URL=postgres://usuario:password@localhost:5432/axiom npm run db:migrate
```

Las próximas modificaciones de base de datos deben agregarse como migraciones numeradas y ejecutarse dentro de una transacción. Antes de producción se recomienda adoptar una tabla de versiones y una herramienta formal de migraciones.
