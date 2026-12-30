# ainv

Taller personal multi-proyecto en monorepo (`npm workspaces`): centraliza **skills**, **extensiones de IDE** y núcleos compartidos para Antigravity (IDE, CLI e iOS).

## Navegación

- **Issue tracker y triage**: [docs/agents/issue-tracker.md](docs/agents/issue-tracker.md) (`mariano-escalera-85/ainv` vía `gh`, `PRs as a request surface: no`) · [docs/agents/triage-labels.md](docs/agents/triage-labels.md).
- **Dominio y ADRs**: [GLOSSARY.md](GLOSSARY.md) · [docs/adr/](docs/adr/) *(al nombrar conceptos de dominio o cambiar arquitectura/empaquetado)*.
- **Estándares de código (revisión)**: [CODING_STANDARDS.md](CODING_STANDARDS.md) *(leído en `code-review`)*.
- **Skills**: [skills/README.md](skills/README.md) *(al editar `skills/`, consulta `writing-for-agents` y `SKILL-MECHANICS.md`; compone `mattpocock-skills` por nombre sin modificar `~/.agents/mattpocock-skills`, usa `disable-model-invocation: true` para efectos externos irreversibles y corre `npm run sync:skills`)*.
- **Núcleo y extensiones**: `packages/roadmap-core/` · [extensions/roadmap/README.md](extensions/roadmap/README.md) *(tras editar `packages/` o `extensions/`, corre `npm run install:extensions` y recarga la ventana con `Developer: Reload Window`)*.

## Checks ejecutables

`npm run check` (`check:repo` + sincronización en el host) · `npm run check:repo` (CI / sin estado del host) · `npm run sync:skills` · `npm run install:extensions`
