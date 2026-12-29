# skills

Colección de skills de `ainv` para agentes de ingeniería y productividad. Convive con [`mattpocock-skills`](https://github.com/mattpocock/skills), componiendo y extendiendo sus flujos sin modificar el repo upstream.

## Skills

| Skill | Categoría | Invocación | Descripción |
| :--- | :--- | :--- | :--- |
| [`ship`](engineering/ship/SKILL.md) | `engineering` | `/ship [#N ... \| --all \| --milestone "<M>"]` | Publica los commits locales de uno o varios tickets (con filtro opcional por Milestone), verifica checks y `code-review` si faltan, cierra los issues y muestra la siguiente frontera desbloqueada. |
| [`issue-grouping`](engineering/issue-grouping/SKILL.md) | `engineering` | Automático / `/issue-grouping [#spec]` | Agrupa tickets en Milestones ordenados por dominio y dependencias durante `/to-tickets` o sobre un backlog existente. |

## Sincronización e instalación

Desde la raíz de `ainv`, la fuente de verdad es [`ainv.skills.json`](../ainv.skills.json):

```bash
npm run sync:skills         # Sincroniza ~/.gemini/config/skills.json y symlinks en ~/.agents/skills y ~/.claude/skills
npm run sync:skills:update  # Actualiza mattpocock-skills (git pull --ff-only) y vuelve a sincronizar
```

No edites `~/.agents/mattpocock-skills` directamente; extiende sus skills por nombre dentro de `skills/<categoria>/<nombre>/SKILL.md`.
