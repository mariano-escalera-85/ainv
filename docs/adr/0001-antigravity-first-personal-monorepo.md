# Taller personal Antigravity-first en monorepo único

`ainv` se diseña como un taller personal multi-proyecto en un único monorepo (`npm workspaces`), optimizado para Antigravity (IDE, CLI e iOS) como plataforma primaria y sin objetivo de distribución pública ni paridad con otros agentes como Claude Code.

## Considered Options

- **Producto público multi-agente** (marketplace VS Code/Open VSX, adaptadores dedicados para Claude Code/Codex/Cursor): descartado porque añade mantenimiento, empaquetado y abstracciones que frenan la iteración personal diaria.
- **Repositorios separados desde el inicio**: descartado porque fragmenta el issue tracker (`roadmap`), `/ship` y la evolución conjunta de skills y extensiones; si un componente necesita publicarse luego, se extrae con `git subtree split`.

## Consequences

- Los skills se sincronizan únicamente hacia `~/.gemini/config/skills.json` y el directorio estándar `~/.agents/skills` (sin mantener symlinks para `~/.claude/skills`).
- Las funcionalidades críticas del flujo (como consultar la Frontera Activa) deben funcionar también desde chat en Antigravity iOS y CLI, no solo en la barra lateral del IDE de escritorio.
- Futuras herramientas standalone (`apps/*`) complementan al IDE compartiendo lógica con `extensions/*`, sin intentar reemplazar el editor de código.
