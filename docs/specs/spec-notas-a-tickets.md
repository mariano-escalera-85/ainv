# E3: Skill user-invoked /notas-a-tickets para agrupar, entrevistar y elevar notas persistentes

> Origen: `mariano-escalera-85/chc-time-sheet#38` (migrado a `ainv` para reutilización multi-proyecto).

## What to build

Crear el skill *user-invoked* `/notas-a-tickets` (`disable-model-invocation: true`, cero *context load*, siguiendo `writing-for-agents`) en `skills/engineering/notas-a-tickets/SKILL.md` para transformar formalmente las notas persistentes acumuladas bajo la etiqueta `nota-revision` (**E2**) en specs y tickets ejecutables en cualquier proyecto:

- Leer las notas pendientes desde el Issue abierto etiquetado `nota-revision` (o archivo *fallback* local `.agents/notas-revision.md` si aplica), siguiendo `../registrar-nota/PROTOCOL.md`.
- Verificar hechos en el código actual y agrupar las notas vigentes en bloques temáticos cohesivos.
- Enrutar cada bloque al skill adecuado según su naturaleza (`grill-with-docs`, `wayfinder`, `improve-codebase-architecture`, `writing-for-agents`, o directo a `to-spec` / `to-tickets`), respetando las convenciones del repositorio y actualizando el glosario/ADRs conforme se cierran decisiones.
- Guiar la síntesis y publicación mediante `to-spec` → `to-tickets` + `issue-grouping` (respetando `parent`, `blockedBy`, Milestones y etiquetas de triage).
- Tachar cada nota procesada en la checklist del Issue `nota-revision` con enlaces a los `#issues` generados (o `descartada (<motivo>)`) y cerrarlo una vez que todas queden elevadas.

## Acceptance criteria

- [x] `skills/engineering/notas-a-tickets/SKILL.md` declara `disable-model-invocation: true` y sigue los principios de `writing-for-agents` (criterios de cierre verificables, referencias divulgadas, cero duplicación con otros skills).
- [x] Reutiliza los contratos de `docs/agents/issue-tracker.md`, `docs/agents/triage-labels.md` y la convención `nota-revision` definida en `../registrar-nota/PROTOCOL.md`.
- [x] Incluye manejo claro para marcar notas procesadas (`→ #AA, #BB`) y cerrar la bandeja cuando la checklist esté completa.
- [x] `npm run sync:skills` y `npm run check` en `ainv` pasan en verde.
