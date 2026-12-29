---
name: issue-grouping
description: "Agrupa tickets del issue tracker en Milestones ordenados por dominio y dependencias. Aplicar al fragmentar un spec en tickets (/to-tickets), al reagrupar un backlog existente (/issue-grouping) o al reportar avance por grupo."
---

Agrupa tickets ejecutables en **Milestones** ordenados topológicamente por dominio y dependencias para hacer visible en qué bloque está el trabajo y cuánto avanza cada grupo.

## Reglas de agrupación

- Asigna cada ticket ejecutable exactamente a un Milestone nombrado `NN · <Nombre del grupo>` (ej. `01 · Fundación`, `02 · Dispositivos y ADMS`).
- Ordena los prefijos `NN` topológicamente según el grafo `blockedBy`: ningún grupo `N` depende de un grupo posterior `M > N`.
- Usa el vocabulario canónico de `GLOSSARY.md` cuando exista en el repositorio.
- Conserva intactos los sub-issues nativos (`parent`), las dependencias `blockedBy` y las etiquetas de triage (`docs/agents/triage-labels.md`).
- Marca el issue **Spec padre** con la etiqueta `spec` y déjalo sin Milestone.
- Deja los tickets cerrados como `wontfix` o `duplicate` sin Milestone para no distorsionar el porcentaje de avance.
- Cierra un Milestone cuando todos sus tickets estén completados (`open_issues == 0` y `closed_issues > 0`).

## Flujo A — Durante `/to-tickets` (antes de publicar)

1. En el paso *Quiz the user* de `/to-tickets`, agrupa los tickets propuestos bajo sus Milestones (`01 · ...`, `02 · ...`) mostrando también sus dependencias `blockedBy`.
2. Espera aprobación explícita del usuario antes de publicar en el tracker.
3. Al publicar (confirmando el repositorio objetivo en `docs/agents/issue-tracker.md`):
   - Crea los Milestones aprobados (reutilizando los que ya existan por título).
   - Asegura la etiqueta `spec` en el issue Spec padre si existe.
   - Crea cada ticket con `--milestone "<título>"` además de `--parent`, `--blocked-by` y su etiqueta de triage.

**Criterio de cierre**: cada ticket publicado tiene su Milestone asignado, el Spec padre lleva `spec` sin Milestone y se reporta el resumen por Milestone.

## Flujo B — Reagrupar un Spec o backlog existente (`/issue-grouping [#spec]`)

1. Lee `docs/agents/issue-tracker.md` y confirma el repositorio objetivo con `gh repo view --json nameWithOwner`.
2. Consulta los issues relevantes (sub-issues del `#spec` o issues del repo) incluyendo `state`, `labels`, `parent`, `blockedBy` y `milestone`, además de `GLOSSARY.md` si existe.
3. Presenta al usuario una tabla de Milestones ordenados (`NN · <Grupo>`) con sus tickets, estado, avance y frontera actual (`blocked_by == 0`), dejando explícito que el Spec padre (`spec`) y los `wontfix` / `duplicate` quedan sin Milestone.
4. **Espera aprobación explícita del usuario antes de modificar el tracker.**
5. Tras aprobación:
   - Crea los Milestones faltantes.
   - Asegura la etiqueta `spec` y aplícala al Spec padre si corresponde.
   - Asigna el Milestone aprobado a cada ticket ejecutable y retira el Milestone del Spec padre o de issues `wontfix` / `duplicate` si tenían alguno.
   - Cierra los Milestones cuyos tickets estén 100 % completados (`open_issues == 0` y `closed_issues > 0`).
6. Consulta de nuevo el tracker y reporta el avance final por Milestone junto con la frontera desbloqueada.

**Criterio de cierre**: Milestones verificados en el tracker con conteos consistentes y frontera actual reportada.

## Referencia rápida (`gh` CLI)

```bash
# Crear Milestone
gh api repos/{owner}/{repo}/milestones -X POST -f title="01 · Fundación" -f description="..."

# Cerrar Milestone
gh api repos/{owner}/{repo}/milestones/<number> -X PATCH -f state=closed

# Asignar / quitar Milestone en un issue
gh issue edit <n> --milestone "01 · Fundación"
gh issue edit <n> --remove-milestone

# Crear etiqueta spec
gh label create spec --color 5319e7 --description "Especificación padre de una fase o iniciativa" --force

# Listar avance por Milestone
gh api 'repos/{owner}/{repo}/milestones?state=all' --jq 'sort_by(.title) | .[] | "\(.title) [\(.state)]: \(.closed_issues)/\(.closed_issues + .open_issues)"'
```
