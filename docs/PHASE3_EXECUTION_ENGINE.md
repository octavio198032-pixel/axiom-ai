# AXIOM AI — Fase 3: Execution Engine

## Implementado

- `SandboxAdapter` cerrado por defecto: sin `AXIOM_DOCKER_IMAGE` no ejecuta código.
- Ejecutor Docker con `--network=none`, filesystem raíz de solo lectura, `cap-drop=ALL`, `no-new-privileges`, usuario no root, límites de memoria/CPU/PIDs, tmpfs y timeout.
- Workspace temporal con validación de rutas, rechazo de duplicados, límite de 500 archivos y 20 MB, y limpieza garantizada.
- El contenedor no descarga imágenes (`--pull=never`) ni tiene red. La imagen debe estar instalada previamente y ser confiable.
- Ejecución secuencial de instalación offline (`npm install --offline --ignore-scripts`), build y tests si hay script declarado.
- API autenticada `POST /api/engine/tasks/:id/execute`; requiere estado `preflight_passed` y runner configurado.
- Estados: `preflight_passed -> running -> execution_passed | execution_failed`.
- Registro de resultado, logs limitados, manifiesto SHA-256 y límites aplicados en la tarea.
- Cada ejecución real emite `executionEvidence` con `runId`, build, tests, security, manifiesto y firma HMAC interna; el API verifica la firma antes de devolverla.
- Aprobación y despliegue permanecen deshabilitados.

## Configuración

1. Instalar Docker Engine en el host de ejecución.
2. Descargar y revisar previamente una imagen de Node confiable, por ejemplo `node:22-alpine`.
3. Configurar `AXIOM_DOCKER_IMAGE=node:22-alpine` y `DOCKER_BIN=docker`.
4. Reiniciar AXIOM AI. El estado `/api/engine/sandbox/status` debe mostrar `docker-isolated`.
5. Generar una tarea, ejecutar `/verify` y solo si el estado es `preflight_passed`, llamar a `/execute`.

La imagen se ejecuta con `--pull=never`; no se permite que el runner descargue código o dependencias por red. La instalación npm está en modo offline, por lo que las dependencias deben estar disponibles en la caché de la imagen/entorno o la tarea fallará de forma visible. No se debe habilitar red para solucionar fallos de dependencias sin una política de allowlist, proxy y revisión de paquetes.

## Limitaciones verificadas

- El entorno de desarrollo usado para esta entrega no tiene Docker CLI/daemon disponible. Por ello se probaron el cierre por defecto, la validación de artefactos y la orquestación mediante executor inyectado; **no se ejecutó un build real dentro de Docker en esta máquina**.
- No se implementa todavía preview/HMR, terminal interactiva, reparación automática con LLM ni despliegue.
- `npm run build` y `npm run test` ejecutan scripts del proyecto dentro del contenedor. Aunque el aislamiento reduce el riesgo, el host debe mantener Docker actualizado y no montar sockets, credenciales ni directorios sensibles.
- La imagen configurada debe ser de confianza y estar fijada por digest en producción. La etiqueta del ejemplo es solo para desarrollo.
