# ainv

Ambiente de desarrollo agéntico centralizado. Agrupa los **skills** y las **extensiones de IDE** que potencian el trabajo en distintos proyectos —y sobre el propio `ainv`— en un único monorepo basado en `npm workspaces`.

## Estructura

```text
ainv/
├── skills/                 # Skills propios (engineering/, productivity/)
├── extensions/             # Extensiones de Antigravity IDE / VS Code
│   └── roadmap/            # Vista jerárquica de GitHub Issues (mariano-escalera.roadmap)
├── scripts/                # Automatización (setup, sync-skills, install-extensions)
├── docs/agents/            # Convenciones para auto-desarrollo agéntico
├── ainv.skills.json        # Manifiesto de skills locales y dependencia mattpocock-skills
└── apps/                   # (Futuro) herramientas o interfaces standalone fuera del IDE
```

## Setup rápido

```bash
npm run setup
```

Esto ejecuta en orden:
1. `npm run sync:skills` — valida skills locales, verifica/actualiza `mattpocock-skills` (`~/.agents/mattpocock-skills`), sincroniza `~/.gemini/config/skills.json` y enlaza los skills locales en `~/.agents/skills/` y `~/.claude/skills/`.
2. `npm run install:extensions` — instala las extensiones de `extensions/*` en `~/.antigravity-ide/extensions` y `~/.antigravity/extensions` (limpiando IDs legados como `mariano-escalera.github-roadmap-tree`).
3. `npm test` — corre las suites de pruebas de los workspaces.

## Flujo de desarrollo y recarga

| Comando | Qué hace |
| :--- | :--- |
| `npm run check` | Corre `npm test` y valida la sincronización de skills en modo solo lectura (`--check`). |
| `npm run sync:skills` | Sincroniza `ainv.skills.json` hacia Antigravity y symlinks locales. |
| `npm run sync:skills:update` | Hace `git pull --ff-only` de `mattpocock-skills` y vuelve a sincronizar. |
| `npm run install:extensions` | Reinstala extensiones en Antigravity IDE. Después ejecuta `Developer: Reload Window`. |
| `npm run package:extensions` | Empaqueta los `.vsix` de cada extensión en su `dist/`. |

## Publicar un componente como repositorio independiente

El monorepo conserva el historial completo de `skills/` y `extensions/roadmap/`. Cuando quieras publicar uno en su propio repositorio de GitHub, puedes extraer su historial con `git subtree split`:

```bash
# Ejemplo: extraer la extensión roadmap
git subtree split --prefix=extensions/roadmap -b split/roadmap
git push <url-remoto-roadmap> split/roadmap:main

# Ejemplo: extraer skills
git subtree split --prefix=skills -b split/skills
git push <url-remoto-skills> split/skills:main
```
