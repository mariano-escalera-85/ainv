---
name: accomplish-milestone
description: "Ejecuta de punta a punta un Milestone (oleadas en worktrees sobre rama de integración, code-review consolidado, ship y retro al cerrar al 100 %)."
disable-model-invocation: true
---

Ejecuta un Milestone completo del **Proyecto** activo de forma reentrante, orquestando `tdd`, `code-review`, `ship`, `pr` y `retro` sin duplicar sus reglas.

## Pasos

### 1. Pre-vuelo y grafo del Milestone (reentrante)

- Lee `docs/agents/issue-tracker.md` y `AGENTS.md` (repositorio objetivo, rama base, política de PR y comandos de check). Verifica árbol limpio sobre la rama base actualizada.
- Resuelve el Milestone objetivo por número, prefijo o título. Si se omite o es ambiguo, lista los Milestones abiertos y pregunta antes de continuar.
- Inspecciona todos los issues del Milestone (abiertos y cerrados), sus relaciones `blocked_by`, etiquetas y Specs padre. Clasifica los issues abiertos en:
  - **Frontera ejecutable del Milestone:** tickets accionables cuyas dependencias estén cerradas o dentro de este mismo Milestone, excluyendo **Bandejas de Notas** y Specs contenedores sin tarea propia.
  - **Retenidos:** **Puertas Humanas** (`puerta-humana`), bloqueadores externos abiertos fuera del Milestone y sus dependientes transitivos.
- Reentrada: al volver a invocar `/accomplish-milestone "<M>"` después de liberar una **Puerta Humana** o bloqueo externo, retoma únicamente los tickets abiertos restantes para completar el Milestone con el mismo flujo.
- Si hoy hay cero tickets ejecutables, detente sin crear rama ni ejecutar `retro` y reporta los bloqueos exactos.

**Criterio de cierre**: Milestone, rama base, política de PR, **frontera ejecutable** y lista de retenidos confirmados con árbol limpio.

### 2. Rama de integración y oleadas en worktrees

- Crea una rama de integración desde la rama base (`milestone/<num-o-slug>`; añade un sufijo como `-part2` si ya existe una rama previa por reentrada). Si el **Proyecto** usa PRs (`PRs as a request surface: yes`), abre un PR en borrador tras el primer merge con `Closes #N` por cada ticket del lote ejecutable.
- Ejecuta la **frontera ejecutable** en oleadas paralelas:
  - Lanza un subagente implementador fresco por cada ticket desbloqueado, en su propio worktree y rama basados en la punta actual de la rama de integración (rebasando/reseteando si no parte de esa punta).
  - Comunica mediante punteros breves (Spec, ticket `#N`, commits/notas previos). Cada implementador aplica `tdd` donde corresponda, corre los checks acotados y fusiona la punta de la rama de integración antes de reportar término.
  - Al terminar un ticket, un subagente *merger* lo integra a la rama de integración y dispara los nuevos tickets desbloqueados.
- Al concluir todas las oleadas ejecutables, limpia los worktrees temporales de los implementadores.

**Criterio de cierre**: todos los tickets de la **frontera ejecutable** integrados en la rama de integración y worktrees temporales eliminados.

### 3. Revisión consolidada (`code-review`) y publicación (`ship`)

- Ejecuta los checks completos del **Proyecto** y un único `code-review` consolidado sobre la rama de integración contra la rama base.
- Resuelve hallazgos mecánicos o de spec en un único subagente implementador fresco y vuelve a correr los checks (si exige una decisión de producto o arquitectura, detente y consulta).
- Compón [`../ship/SKILL.md`](../ship/SKILL.md) reutilizando la evidencia de checks y review sobre este `HEAD`:
  - **Flujo con PR:** actualiza el cuerpo con `pr` (preservando `Closes #N`), comenta los reportes de `code-review`, marca el PR listo para revisión y detente en esa compuerta (`retro` corre tras fusionar y cerrar el Milestone).
  - **Flujo de push directo (`PRs as a request surface: no`):** fusiona la rama de integración en la rama base, elimina la rama temporal, ejecuta `git push`, comenta y cierra cada `#N` resuelto, y cierra el Milestone **solo si** `open_issues == 0` y `closed_issues > 0`.
  - **Corte parcial:** si quedan tickets retenidos por una **Puerta Humana** o bloqueo externo, conserva abierto el Milestone y omite `retro`; reporta lo entregado, los bloqueos exactos e indica re-invocar `/accomplish-milestone "<M>"` al liberarlos.

**Criterio de cierre**: lote publicado (o PR listo), tickets resueltos cerrados (en flujo directo) y Milestone cerrado solo al alcanzar 100 %.

### 4. Retrospectiva al completar el Milestone (`retro`)

*(Solo si el Milestone alcanzó 100 % cerrado: `open_issues == 0` y `closed_issues > 0`.)*

- Ejecuta `retro` (con `writing-for-agents`) sobre la sesión del Milestone y divide sus hallazgos en:
  - **Mejoras seguras y acotadas (aplicación automática):** punteros de navegación en `AGENTS.md`, aclaraciones puntuales en `CODING_STANDARDS.md`, checks mecánicos pequeños o poda de *no-ops*. Aplícalas, corre los checks completos del **Proyecto**, commitea aparte (`chore(retro): ...`) y haz `git push` (si algún check falla, revierte el ajuste y repórtalo).
  - **Cambios de arquitectura, alcance o riesgo:** preséntalos ordenados por severidad y pide aprobación explícita antes de editar.
- Emite el resumen final: tickets cerrados, Milestone cerrado, ajustes de `retro` aplicados (con SHA) y aprobaciones pendientes, más la siguiente **Frontera Activa** desbloqueada.

**Criterio de cierre**: mejoras seguras verificadas y publicadas (o revertidas con reporte), riesgos presentados para decisión y siguiente **Frontera Activa** reportada.
