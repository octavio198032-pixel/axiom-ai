# Diferencias entre Manus y GitHub

## Alcance de la comprobación

GitHub se inspeccionó mediante la cuenta conectada `octavio198032-pixel`. Se clonó `octavio198032-pixel/axiom-ai` y se verificaron remotos, ramas, estado, commits, workflows, ejecuciones y pull requests.

El entorno Manus accesible para esta tarea no expuso un checkout del proyecto ni un artefacto de aplicación. La tarea solo tenía el archivo de instrucciones adjunto. No se pudo leer un workspace, consola, navegador, base de datos o estado de despliegue de Manus.

## Resultado

| Área | GitHub | Manus | Diferencia confirmada |
|---|---|---|---|
| Repositorio | `octavio198032-pixel/axiom-ai` | No expuesto en el sandbox | No se puede comparar contenido |
| Commit | `main` en `58df669` | No disponible | No se puede determinar si Manus usa el mismo SHA |
| Ramas | `main`, `development`, funcionalidades y Dependabot | No disponible | No se puede comparar checkout |
| Archivos | 160 aprox. archivos rastreados, incluidos tests y workflows | No disponible | No se puede calcular diff de archivos |
| Estado Git | Limpio en el checkout de auditoría | No disponible | No se puede saber si Manus tiene cambios sin guardar |
| CI | Calidad, Docker y PostgreSQL/RLS pasan en el commit auditado | No disponible | No se puede extrapolar CI a Manus |
| CD Staging | Falla en `Configure SSH` | No disponible | No se puede confirmar un despliegue Manus |

## Diferencias entre ramas de GitHub

`origin/development` está tres commits por delante de `origin/main`. La comparación contiene cambios en:

- `.github/workflows/cd-staging.yml`.
- `server.mjs` y `src/app/index.mjs`.
- `package.json`.
- `src/app/core-contracts.mjs`.
- `test/unit/core-contracts.test.mjs` y el contrato de healthcheck.
- Documentación de auditoría y planificación bajo `docs/audit` y `docs/planning`.

No hay archivos exclusivos de `main` frente a `development` en la comparación realizada.

## Conclusión de trazabilidad

No se debe declarar que Manus y GitHub coinciden. La única diferencia confirmada es de observabilidad: el checkout GitHub sí está disponible y el workspace Manus no. Para completar esta sección hace falta exponer el directorio exacto del proyecto Manus o su commit/revisión y repetir `git status`, `git rev-parse HEAD`, `git diff` y el inventario de archivos.
