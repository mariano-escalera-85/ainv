---
name: init-ainv
description: "Equipa un Proyecto nuevo o legado con el flujo agéntico de ainv (pre-vuelo global, skills en .agents/skills/, etiquetas canónicas en GitHub y contratos AGENTS.md / docs/agents/)."
disable-model-invocation: true
---

Inicializa un **Proyecto** nuevo o legado con el flujo de trabajo de `ainv`, preservando los archivos y skills propios ya existentes.

## Pasos

### 1. Pre-vuelo global e inspección del Proyecto activo

- Resuelve y ejecuta el script en modo `--dry-run` desde la raíz del **Proyecto** activo:
  ```bash
  SKILL_DIR=$([ -e ~/.agents/skills/init-ainv ] && readlink -f ~/.agents/skills/init-ainv || echo "$HOME/Code/ainv/skills/engineering/init-ainv")
  node "$SKILL_DIR/../../../scripts/init-ainv.mjs" --dry-run
  ```
- Revisa el pre-vuelo del host; si faltan skills globales de `ainv` o `mattpocock-skills`, sugiere ejecutar `npm run sync:skills` en `ainv`.
- Inspecciona el stack real y los archivos existentes (`AGENTS.md`, `CODING_STANDARDS.md`, `.agents/skills/`, `.vscode/settings.json`, `docs/agents/`) para confirmar los comandos ejecutables de verificación (`lint`/`test`/`check`).

**Criterio de cierre**: reporte `--dry-run`, estado del pre-vuelo global y comandos reales de verificación identificados.

### 2. Confirmar opciones antes de escribir o mutar GitHub

- Presenta el resumen del `--dry-run` y pide confirmación explícita al usuario antes de escribir archivos o crear etiquetas en GitHub, indicando las decisiones:
  - Modo de skills en `.agents/skills/`: `copy` (por defecto, autocontenido), `symlink` o `none`.
  - Crear `CODING_STANDARDS.md` base si falta (`--with-coding-standards`).
  - Sobrescribir archivos existentes solo si lo aprueba explícitamente (`--force`); por defecto se preservan.
  - Sobrescrituras opcionales `roadmap.*` en `.vscode/settings.json` si el **Proyecto** requiere etiquetas propias (por ejemplo, **Puertas Humanas** específicas).

**Criterio de cierre**: aprobación explícita del usuario con las opciones finales confirmadas.

### 3. Aplicar bootstrap y adaptar `AGENTS.md`

- Ejecuta el mismo script resuelto en el Paso 1 (`node "$SKILL_DIR/../../../scripts/init-ainv.mjs"`) con las opciones aprobadas (sin `--dry-run`).
- Refina `AGENTS.md` para reflejar con precisión el stack y los comandos reales de verificación del repositorio, preservando todo contenido previo en proyectos legados.
- Si el usuario pidió overrides `roadmap.*`, agrégalos en `.vscode/settings.json` conservando el resto de la configuración existente.
- Entrega un resumen conciso de los cambios aplicados y sugiere continuar con `/roadmap` o `/to-spec`.

**Criterio de cierre**: bootstrap aplicado según lo aprobado, `AGENTS.md` adaptado al stack real y resumen final entregado.
