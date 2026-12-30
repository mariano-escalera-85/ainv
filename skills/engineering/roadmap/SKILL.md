---
name: roadmap
description: "Muestra el resumen de solo lectura del roadmap del Proyecto activo (Frontera Activa, En Progreso, Puertas Humanas, Bandejas de Notas y progreso por Milestone) con próximos comandos sugeridos."
disable-model-invocation: true
---

Consulta el estado del roadmap del **Proyecto** activo en modo solo lectura para decidir el siguiente paso desde Antigravity en iOS, CLI o IDE.

## Pasos

### 1. Ejecutar el CLI de solo lectura sobre el Proyecto activo

- Resuelve y ejecuta el CLI desde el directorio raíz del **Proyecto** activo en modo solo lectura:
  ```bash
  SKILL_DIR=$([ -e ~/.agents/skills/roadmap ] && readlink -f ~/.agents/skills/roadmap || echo "$HOME/Code/ainv/skills/engineering/roadmap")
  node "$SKILL_DIR/../../../packages/roadmap-core/src/cli.js"
  ```
- Mapea los argumentos opcionales del usuario a flags del CLI: `--show-closed` (si pide cerrados o `--all`), `--filter "<texto>"` (si pasa un filtro o texto libre), `--repo <owner/repo>` (si indica un repositorio explícito).
- Si falla `gh` o falta remoto GitHub, reporta el error exacto y la acción correctiva (`gh auth login` o definir `"roadmap.repository"` en `.vscode/settings.json`) y detente.

**Criterio de cierre**: salida Markdown del CLI obtenida para el **Proyecto** objetivo (o error accionable reportado).

### 2. Entregar el resumen accionable para iOS y CLI

- Presenta íntegra la salida Markdown compacta del CLI, conservando **Frontera Activa**, En Progreso, **Puertas Humanas**, **Bandejas de Notas**, **Progreso por Milestone** y **Próximos comandos sugeridos** con todos sus ítems y números `#N`.
- Deja visibles los comandos listos para la siguiente acción (`/implement #N`, `/notas-a-tickets`, `/grill-with-docs #N`, `/triage #N`); cualquier mutación del tracker corresponde a esos skills o a `gh`.

**Criterio de cierre**: resumen completo entregado en formato compacto con próximos comandos accionables.
