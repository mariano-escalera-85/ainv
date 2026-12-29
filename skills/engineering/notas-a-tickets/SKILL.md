---
name: notas-a-tickets
description: "Agrupa notas pendientes de la bandeja (nota-revision), guía su refinamiento y las eleva a specs y tickets."
disable-model-invocation: true
---

Transforma las notas acumuladas en la bandeja `nota-revision` en specs y tickets ejecutables siguiendo las convenciones del repositorio activo.

## Pasos

### 1. Cargar notas pendientes y contexto del repo

- Lee `docs/agents/issue-tracker.md` y `docs/agents/triage-labels.md` si existen, y confirma el repositorio objetivo con `gh repo view --json nameWithOwner`.
- Consulta la bandeja abierta siguiendo [`../registrar-nota/PROTOCOL.md`](../registrar-nota/PROTOCOL.md):
  - Si hay más de una bandeja abierta `nota-revision`, lístalas y pide al usuario elegir cuál procesar.
  - Si se usa el fallback local `.agents/notas-revision.md`, léelo con la misma estructura.
- Filtra únicamente las notas con ítem `- [ ]` pendiente. Si no hay notas pendientes, informa y detente.

**Criterio de cierre**: bandeja objetivo confirmada y lista completa de notas pendientes `[N-XX]` cargada.

### 2. Verificar vigencia y proponer bloques de enrutamiento

- Contrasta cada nota pendiente con el código actual para detectar notas ya resueltas u obsoletas.
- Agrupa las notas vigentes en bloques temáticos cohesivos y asigna el flujo sugerido según la naturaleza del bloque:
  - Ambigüedad de dominio o diseño → `grill-with-docs` (actualizando `GLOSSARY.md` / ADRs si existen).
  - Exploración abierta o incertidumbre técnica → `wayfinder`.
  - Deuda estructural o límites de módulos → `improve-codebase-architecture`.
  - Documentación para agentes, `AGENTS.md` o skills → `writing-for-agents`.
  - Alcance claro y acotado → directo a `to-spec` o `to-tickets`.
- Presenta una tabla con bloque, notas `[N-XX]` incluidas, vigencia y flujo propuesto (incluyendo candidatas a descarte), y **espera aprobación explícita del usuario**.

**Criterio de cierre**: tabla de bloques aprobada por el usuario antes de iniciar entrevistas o crear issues.

### 3. Refinar bloques aprobados

- Ejecuta los flujos aprobados en orden, cerrando las dudas abiertas de cada bloque.
- Registra las decisiones de vocabulario o arquitectura en el glosario o ADRs del proyecto cuando existan.

**Criterio de cierre**: cada bloque vigente tiene sus decisiones cerradas y listas para especificarse o ticketizarse.

### 4. Sintetizar y publicar specs y tickets

- Ejecuta `to-spec` → `to-tickets` junto con `issue-grouping`, conservando `parent`, `blockedBy`, Milestones (`NN · <Grupo>`) y etiquetas de `docs/agents/triage-labels.md`.
- Pide confirmación explícita del usuario antes de escribir en el tracker remoto.

**Criterio de cierre**: specs/tickets publicados en el tracker con sus números `#AA` confirmados.

### 5. Tachar notas y cerrar la bandeja

- Actualiza la checklist siguiendo [`../registrar-nota/PROTOCOL.md`](../registrar-nota/PROTOCOL.md):
  - `- [x] [N-XX] <Título breve> ([nota](<url-comentario>)) → #AA, #BB` para notas elevadas.
  - `- [x] [N-XX] <Título breve> ([nota](<url-comentario>)) → descartada (<motivo>)` para notas obsoletas o descartadas.
- Si no quedan ítems `- [ ]`, publica un comentario resumen final y cierra la bandeja como completada (`--reason completed`). En el fallback local, deja constancia del cierre al inicio del archivo.

**Criterio de cierre**: checklist actualizada con enlaces a todos los `#issues` generados y bandeja cerrada si alcanzó 100 %.
