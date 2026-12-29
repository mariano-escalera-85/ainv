# mariano-skills

Repositorio personal de skills para agentes de ingeniería. Está pensado para convivir con [`mattpocock-skills`](https://github.com/mattpocock/skills), componiendo y extendiendo sus flujos sin modificar el repo upstream.

## Skills

| Skill | Categoría | Invocación | Descripción |
| :--- | :--- | :--- | :--- |
| [`ship`](skills/engineering/ship/SKILL.md) | `engineering` | `/ship [#N ... \| --all \| --milestone "<M>"]` | Publica los commits locales de uno o varios tickets (con filtro opcional por Milestone), verifica checks y `code-review` si faltan, cierra los issues y muestra la siguiente frontera desbloqueada. |
| [`issue-grouping`](skills/engineering/issue-grouping/SKILL.md) | `engineering` | Automático / `/issue-grouping [#spec]` | Agrupa tickets en Milestones ordenados por dominio y dependencias durante `/to-tickets` o sobre un backlog existente. |

## Instalación global

### Antigravity (`~/.gemini/config/skills.json`)

Agrega la ruta al arreglo `entries`:

```json
{
  "path": "~/Code/mariano-skills/skills/engineering"
}
```

### Otros agentes (`~/.agents/skills/` o `~/.claude/skills/`)

Crea enlaces simbólicos hacia cada skill que quieras exponer:

```bash
ln -s ~/Code/mariano-skills/skills/engineering/ship ~/.agents/skills/ship
```
