# Derivación determinista de la Línea de Integración desde Git y GitHub en `roadmap-core`

La **Línea de Integración** se construirá de forma 100 % determinista y de solo lectura a partir del historial de Git (`git log --all`, ramas, estado del working tree y comparaciones entre refs) cruzado con los issues y Milestones de GitHub dentro de `packages/roadmap-core` (cero dependencias externas, sin bundler), y su visualización en la **Extensión** usará SVG nativo ligero sin librerías de gráficos ni snapshots locales en el repositorio.

## Considered Options

- **Persistir snapshots o logs de eventos en `.git/` o `.agents/` tras cada `/implement`, `/ship` o `/retro`**: descartado porque ensucia o acopla cada **Proyecto** a hooks locales, no funciona de forma retroactiva sobre repositorios existentes y duplica información que Git y los comentarios de cierre en GitHub ya registran.
- **Librería externa de grafos en el Webview o lógica Git aislada en `extensions/roadmap`**: descartado porque rompería el principio de cero dependencias/sin bundler (ADR-0002) e impediría reutilizar el mismo modelo desde `/roadmap --git` en Antigravity iOS y CLI (ADR-0001).

## Consequences

- La **Línea de Integración** funciona retroactivamente en cualquier **Proyecto** sin configuración adicional, autodetectando la rama base (`origin/HEAD` → `main` → `master`, sobrescribible vía `roadmap.baseBranch`) y limitando la lectura inicial a una ventana configurable (`roadmap.integrationMaxCommits`, por defecto `100`).
- Los estados transitorios del working tree que no se hayan commiteado solo se muestran mientras están activos; el historial comparable entre pasos se apoya exclusivamente en commits, ramas, merges y referencias de Git correlacionadas con `#N`.
