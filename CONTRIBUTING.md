# Contribuir a AXIOM AI

## Flujo recomendado

1. Crea una rama desde `main` con un nombre descriptivo.
2. Realiza cambios pequeños y enfocados.
3. Ejecuta `npm install` si cambias dependencias y conserva actualizado `package-lock.json`.
4. Ejecuta `npm test`, la comprobación de sintaxis de módulos `.mjs` y `git diff --check`.
5. Abre un Pull Request hacia `main` y completa la plantilla.

## Seguridad

No subas secretos, tokens, credenciales, archivos `.env` ni datos reales. Para vulnerabilidades, sigue `SECURITY.md` y utiliza un reporte privado.

## Criterios de aceptación

Los cambios deben mantener el aislamiento entre organizaciones, conservar las comprobaciones de autorización y añadir pruebas cuando modifiquen comportamiento de seguridad o negocio. El workflow de GitHub Actions debe pasar antes de fusionar.
