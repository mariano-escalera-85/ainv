# mariano-skills

Repositorio personal de skills para agentes de ingeniería. Está pensado para convivir con [`mattpocock-skills`](https://github.com/mattpocock/skills), componiendo y extendiendo sus flujos sin modificar el repo upstream.

## Skills

| Skill | Categoría | Invocación | Descripción |
| :--- | :--- | :--- | :--- |
| [`ship`](skills/engineering/ship/SKILL.md) | `engineering` | `/ship #N` | Publica los commits locales de un ticket, verifica checks y `code-review` si faltan, cierra el issue y muestra el siguiente ticket desbloqueado. |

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
