# Coding Standards (revisión)

Criterios de juicio usados por `code-review` en `ainv`. Las reglas mecánicas (cero `dependencies`, `name` sin scope en `extensions/*`, frontmatter de skills y empaquetado de `.vsix`) viven en `npm run check:repo`.

## Vocabulario de dominio

- Usa los términos canónicos de [GLOSSARY.md](GLOSSARY.md) (*Proyecto*, *Skill*, *Extensión*, *App*, *Frontera Activa*, *Puerta Humana*, *Bandeja de Notas*).
- Mantén `packages/`, `extensions/` y `scripts/` libres de terminología específica de un proyecto cliente; los overrides propios de un proyecto van en su `.vscode/settings.json`.

## Separación pura vs. host del IDE (`extensions/*`)

- Mantén lógica de dominio, presentación y renderizado HTML en módulos puros sin `require('vscode')` a nivel de módulo para que puedan probarse directamente con `node:test`.
- En scripts de empaquetado/instalación (`install-antigravity.cjs`, `package-vsix.cjs`), comparte helpers de copia/staging en lugar de duplicar bloques.

## Fuente única de defaults y estado derivado

- Reutiliza `DEFAULT_CONFIG` desde `packages/roadmap-core` en lugar de repetir literales en la extensión.
- Expón banderas derivadas de clasificación (`isReviewNotes`, `isInProgress`, `isReadyForAgent`) una sola vez en `meta` y consúmelas desde ahí.

## Skills (`skills/`)

- Redacta y revisa skills con `writing-for-agents` y `SKILL-MECHANICS.md`.
- Cuando dos skills *user-invoked* compartan protocolo, mantenlo en un único archivo referenciado (`PROTOCOL.md`) sin duplicar flujos de `mattpocock-skills`.
