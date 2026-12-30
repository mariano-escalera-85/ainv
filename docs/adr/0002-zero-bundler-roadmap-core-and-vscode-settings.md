# Núcleo `roadmap-core` sin bundler y `.vscode/settings.json` como configuración única

La lógica compartida entre la extensión `roadmap` y el skill `/roadmap` (iOS/CLI) vivirá en `packages/roadmap-core` en JavaScript nativo sin dependencias ni bundler, copiada al directorio empaquetado durante `install:antigravity` y `package-vsix`, y las sobrescrituras por **Proyecto** (`roadmap.*`) se leerán desde `.vscode/settings.json` como única fuente tanto en el IDE como en el CLI.

## Considered Options

- **Bundler (`esbuild`) para compilar `extensions/roadmap`**: descartado para conservar cero dependencias de build/runtime y depuración directa de los archivos instalados.
- **Archivo propio `.ainv.json` por proyecto**: descartado porque duplicaría la configuración de `roadmap.*` que Antigravity IDE ya lee nativamente desde `.vscode/settings.json`.

## Consequences

- Los scripts `install-antigravity.cjs` y `package-vsix.cjs` son responsables de incluir `packages/roadmap-core` dentro de la extensión instalada y del `.vsix` para que no dependa de rutas externas del monorepo.
- `packages/roadmap-core` debe tolerar comentarios o comas finales básicas (JSONC) al leer `.vscode/settings.json` y degradar limpiamente a valores por defecto si el archivo no existe.
