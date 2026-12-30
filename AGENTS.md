# ainv

Monorepo del ambiente de desarrollo agéntico: centraliza **skills** y **extensiones de IDE** (y futuras herramientas standalone) para usarlos y evolucionarlos en conjunto.

## Estructura

```text
ainv/
├── skills/                 # Skills propios (engineering/, productivity/)
├── extensions/             # Extensiones de IDE / VS Code / Antigravity
│   └── roadmap/            # Extensión mariano-escalera.roadmap (antes github-roadmap-tree)
├── scripts/                # setup, sync-skills, install-extensions
├── docs/agents/            # Convenciones de issue tracker y triage
├── ainv.skills.json        # Manifiesto de skills locales y dependencia mattpocock-skills
└── apps/                   # (Futuro) herramientas o clientes standalone
```

## Convenciones para skills (`skills/`)

- Cada skill vive en `skills/<categoria>/<nombre>/SKILL.md` con frontmatter YAML (`name` igual al nombre de carpeta y `description` no vacía).
- Al redactar o editar skills, consulta `writing-for-agents` y su `SKILL-MECHANICS.md`.
- Extiende y compone los skills de `mattpocock-skills` (`implement`, `code-review`, `pr`, `tdd`, `to-spec`, `to-tickets`, etc.) mediante referencias por nombre, sin duplicarlos ni modificar `~/.agents/mattpocock-skills` directamente.
- Los skills con efectos externos irreversibles (`git push`, cierres en el issue tracker, despliegues) declaran `disable-model-invocation: true` para mantener cero carga de contexto y exigir invocación explícita del usuario.
- Tras crear, renombrar o eliminar un skill, ejecuta `npm run sync:skills`.

## Convenciones para extensiones (`extensions/*`)

- Mantén cero dependencias de runtime por defecto; usa APIs nativas de Node.js (`>= 18`) y `vscode`.
- El campo `"name"` en `extensions/<dir>/package.json` **no** lleva scope `@ainv/` porque Antigravity / VS Code construye el ID como `${publisher}.${name}`.
- Tras modificar una extensión, ejecuta `npm test` y `npm run install:extensions`, y recarga la ventana del IDE (`Ctrl+Shift+P` → `Developer: Reload Window`).

## Issue tracker y navegación

- **Issue tracker**: [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md) (`mariano-escalera-85/ainv` vía `gh`, `PRs as a request surface: no`).
- **Triage labels**: [docs/agents/triage-labels.md](docs/agents/triage-labels.md).
- **Dominio y ADRs**: [GLOSSARY.md](GLOSSARY.md) · [docs/adr/](docs/adr/).
- **Skills**: [skills/README.md](skills/README.md).
- **Extensión Roadmap**: [extensions/roadmap/README.md](extensions/roadmap/README.md).

## Checks ejecutables

- `npm run check` — ejecuta `npm test` (todos los workspaces) + `node scripts/sync-skills.mjs --check`.
- `npm run sync:skills` — sincroniza `mattpocock-skills`, `~/.gemini/config/skills.json` y symlinks en `~/.agents/skills`.
- `npm run install:extensions` — instala todas las extensiones en Antigravity IDE y limpia IDs legados.
