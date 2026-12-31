# skills

Colección de skills de `ainv` para agentes de ingeniería y productividad. Convive con [`mattpocock-skills`](https://github.com/mattpocock/skills), componiendo y extendiendo sus flujos sin modificar el repo upstream.

## Skills

| Skill | Categoría | Invocación | Descripción |
| :--- | :--- | :--- | :--- |
| [`init-ainv`](engineering/init-ainv/SKILL.md) | `engineering` | `/init-ainv` | Equipa un **Proyecto** nuevo o legado con el flujo agéntico de `ainv` (pre-vuelo global, skills en `.agents/skills/`, etiquetas canónicas en GitHub y contratos `AGENTS.md` / `docs/agents/`). |
| [`roadmap`](engineering/roadmap/SKILL.md) | `engineering` | `/roadmap [--show-closed] [--filter <texto>] [--repo <owner/repo>] [--git]` | Muestra el resumen de solo lectura del roadmap del **Proyecto** activo (**Frontera Activa**, En Progreso, **Puertas Humanas**, **Bandejas de Notas** y progreso por Milestone) optimizado para Antigravity iOS y CLI. |
| [`accomplish-milestone`](engineering/accomplish-milestone/SKILL.md) | `engineering` | `/accomplish-milestone "<M>"` | Ejecuta de punta a punta un Milestone (oleadas en worktrees sobre rama de integración, `code-review` consolidado, `ship` y `retro` al cerrar al 100 %). |
| [`to-skill`](engineering/to-skill/SKILL.md) | `engineering` | `/to-skill` | Diseña, crea o deriva a tickets nuevos **Skills** propios dentro del monorepo `ainv`, verificando solapamiento, convenciones y validación final. |
| [`wrap-up`](engineering/wrap-up/SKILL.md) | `engineering` | `/wrap-up` | Audita el cierre de la conversación (Git, tracker y tangentes), envía pendientes aprobados a la **Bandeja de Notas** y marca o archiva el hilo como finalizado. |
| [`ship`](engineering/ship/SKILL.md) | `engineering` | `/ship [#N ... \| --all \| --milestone "<M>"]` | Publica los commits locales de uno o varios tickets (con filtro opcional por Milestone), verifica checks y `code-review` si faltan, cierra los issues y muestra la siguiente frontera desbloqueada. |
| [`issue-grouping`](engineering/issue-grouping/SKILL.md) | `engineering` | Automático / `/issue-grouping [#spec]` | Agrupa tickets en Milestones ordenados por dominio y dependencias durante `/to-tickets` o sobre un backlog existente. |
| [`registrar-nota`](engineering/registrar-nota/SKILL.md) | `engineering` | `/registrar-nota` | Registra un hallazgo o nota de revisión verificada en la bandeja persistente (`nota-revision`) sin interrumpir el análisis en curso. Protocolo compartido en [`PROTOCOL.md`](engineering/registrar-nota/PROTOCOL.md). |
| [`notas-a-tickets`](engineering/notas-a-tickets/SKILL.md) | `engineering` | `/notas-a-tickets` | Agrupa notas pendientes de la bandeja (`nota-revision`), guía su refinamiento y las eleva a specs y tickets con `to-spec` → `to-tickets` + `issue-grouping`. |

## Sincronización e instalación

Desde la raíz de `ainv`, la fuente de verdad es [`ainv.skills.json`](../ainv.skills.json):

```bash
npm run sync:skills         # Sincroniza ~/.gemini/config/skills.json y symlinks en ~/.agents/skills
npm run sync:skills:update  # Actualiza mattpocock-skills (git pull --ff-only) y vuelve a sincronizar
```

No edites `~/.agents/mattpocock-skills` directamente; extiende sus skills por nombre dentro de `skills/<categoria>/<nombre>/SKILL.md`.
