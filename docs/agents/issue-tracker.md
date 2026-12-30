# Issue Tracker: GitHub Issues

Los specs, tickets, bugs y mejoras de **`ainv`** viven como **GitHub Issues** en el repositorio privado **`mariano-escalera-85/ainv`**, gestionados mediante el CLI oficial `gh`, usando la propia extensión `roadmap` y los skills `issue-grouping`, `to-spec`, `to-tickets`, `implement` y `ship`.

## Convenciones Operativas (`gh` CLI)

- **Verificar repositorio objetivo (obligatorio al iniciar sesión)**:
  ```bash
  gh repo view --json nameWithOwner
  ```
  Debe devolver `mariano-escalera-85/ainv`. Nunca crear issues en otros repositorios.
- **Crear issue**:
  ```bash
  gh issue create --title "..." --body "$(cat <<'EOF'
  ...
  EOF
  )"
  ```
- **Leer un issue**:
  ```bash
  gh issue view <number> --json number,title,body,labels,comments
  ```
- **Sub-issues (Spec → Tickets)**:
  ```bash
  gh issue create --parent <parent> --title "..." --body "..."
  # o después de crearlo:
  gh issue edit <parent> --add-sub-issue <child>
  ```
  Incluye `Part of #<parent>` al inicio del cuerpo del ticket hijo como respaldo legible.
- **Dependencias de bloqueo (`Blocked by` y `blocking`)**:
  ```bash
  gh issue create --blocked-by <n1>,<n2> --title "..." --body "..."
  # o después de crearlo:
  gh issue edit <child> --add-blocked-by <blocker>
  # consultar dependientes que bloquea <n>:
  gh api graphql -H "GraphQL-Features: sub_issues,issue_types" -f query='{ repository(owner: "mariano-escalera-85", name: "ainv") { issue(number: <n>) { blocking(first: 20) { nodes { number title state } } } } }'
  ```
- **Comentar y cerrar un issue**:
  Publica primero el resumen de resolución (`gh issue comment <number> --body "..."`) y después cierra (`gh issue close <number> --reason completed`).
- **Consultar y cerrar un Milestone (al alcanzar 100 %)**:
  ```bash
  gh api repos/mariano-escalera-85/ainv/milestones/<n> --jq '{number,title,state,open_issues,closed_issues}'
  gh api -X PATCH repos/mariano-escalera-85/ainv/milestones/<n> -f state=closed --jq '{number,title,state,open_issues,closed_issues}'
  ```

## Pull Requests como Superficie de Triage

**PRs as a request surface: no.**

## Agrupación en Milestones

- Los tickets ejecutables se agrupan en Milestones ordenados (`NN · <Grupo>`) siguiendo el skill `issue-grouping`, conservando `parent`, `blockedBy` y las etiquetas de [triage-labels.md](triage-labels.md).
- El issue **Spec padre** lleva la etiqueta `spec` y permanece sin Milestone.
- Cierra un Milestone cuando todos sus tickets estén completados (`open_issues == 0` y `closed_issues > 0`).

## Bandeja de Notas de Revisión (`nota-revision`)

Los hallazgos capturados durante exploración o análisis se almacenan en una bandeja persistente *append-only* gestionada por `/registrar-nota` y `/notas-a-tickets` siguiendo [skills/engineering/registrar-nota/PROTOCOL.md](../../skills/engineering/registrar-nota/PROTOCOL.md) (incluyendo el fallback local offline).

## Referencias para Otros Skills

- **"publish to the issue tracker"** (`/to-spec`, `/to-tickets`) → `gh issue create`, sub-issues / `blocked-by` nativos, `--milestone "NN · <Grupo>"` y etiqueta `spec` al Spec padre.
- **"fetch the relevant ticket"** (`/implement`, `/triage`) → `gh issue view <n> --json number,title,body,labels,comments`.
