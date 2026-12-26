# mariano-skills

Colección personal de skills para agentes que aprovecha y extiende `mattpocock-skills`.

## Estructura

```text
skills/
├── engineering/    # Flujos de ingeniería (publicación, cierre, integración, etc.)
└── productivity/   # Flujos de productividad y organización
```

Cada skill vive en `skills/<categoria>/<nombre>/SKILL.md`.

## Convenciones

- Al redactar o editar skills, consulta `writing-for-agents` y su `SKILL-MECHANICS.md`.
- Extiende y compone los skills de `mattpocock-skills` (`implement`, `code-review`, `pr`, `tdd`, etc.) mediante referencias por nombre, sin duplicarlos ni modificarlos directamente.
- Los skills con efectos externos irreversibles (`git push`, cierres en el issue tracker, despliegues) declaran `disable-model-invocation: true` para mantener cero carga de contexto y exigir invocación explícita del usuario.
