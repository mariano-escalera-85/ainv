# Protocolo de bandeja `nota-revision`

Fuente única del almacén persistente *append-only* usado por `/take-notes`, `/tickets-from-notes` y `/wrap-up` en cualquier repositorio.

## Etiqueta

- Nombre: `nota-revision`
- Color: `fbca04`
- Descripción: `Bandeja append-only de notas de revisión pendientes de elevar a tickets`

Crear bajo demanda con `--force` antes de abrir una bandeja si aún no existe en el repositorio objetivo.

## Bandeja remota (GitHub Issues, por defecto)

Usar cuando `gh` esté autenticado y el repositorio tenga remoto GitHub.

- Un Issue abierto etiquetado `nota-revision`, **sin Milestone**.
- Título sugerido: `Notas de revisión: <sesión o iniciativa>`.
- Cuerpo inicial del Issue:

```markdown
Bandeja persistente *append-only* de notas de revisión pendientes de elevar a specs o tickets con `/tickets-from-notes`.

## Checklist de notas
```

- Cada nota nueva agrega al cuerpo del Issue una línea de checklist con el siguiente ID secuencial (`N-01`, `N-02`, ...):

```markdown
- [ ] [N-01] <Título breve> ([nota](<url-comentario>))
```

- El contenido de cada nota se publica como comentario (`gh issue comment`) con esta estructura:

```markdown
### [N-XX] <Título breve>

**Contexto / hallazgo:** <resumen verificable>

**Referencias verificadas:**
- `ruta/archivo:línea` — <símbolo o comportamiento observado>

**Dudas abiertas:** <lista breve o "Ninguna">
```

- Al procesar una nota en `/tickets-from-notes`, actualizar su línea en la checklist del cuerpo:
  - Elevada: `- [x] [N-XX] <Título breve> ([nota](<url-comentario>)) → #AA, #BB`
  - Descartada: `- [x] [N-XX] <Título breve> ([nota](<url-comentario>)) → descartada (<motivo>)`
- Cuando no queden ítems `- [ ]`, publicar un comentario resumen final (issues creados y notas descartadas) y cerrar el Issue como completado.

## Fallback offline

Cuando `gh` no esté autenticado, no haya red o el repositorio no tenga remoto GitHub, usar `.agents/notas-revision.md` en la raíz del proyecto activo con la misma checklist arriba y las secciones `### [N-XX] <Título breve>` debajo.

Si `.agents/notas-revision.md` no está cubierto por `.gitignore`, advertirlo explícitamente para que no se commitee por accidente en ramas de trabajo.

## Referencia rápida (`gh` CLI)

```bash
# 1. Asegurar etiqueta nota-revision
gh label create nota-revision --color fbca04 \
  --description "Bandeja append-only de notas de revisión pendientes de elevar a tickets" --force

# 2. Listar bandejas abiertas
gh issue list --label nota-revision --state open --json number,title,url,body

# 3. Crear bandeja nueva (sin Milestone)
gh issue create --label nota-revision \
  --title "Notas de revisión: <sesión o iniciativa>" \
  --body-file <archivo-cuerpo.md>

# 4. Publicar nota como comentario (devuelve la URL del comentario)
gh issue comment <n> --body-file <archivo-nota.md>

# 5. Leer comentarios de una bandeja
gh issue view <n> --json number,title,url,body,comments

# 6. Actualizar el cuerpo (checklist)
gh issue edit <n> --body-file <archivo-cuerpo-actualizado.md>

# 7. Cerrar bandeja al completar la checklist
gh issue comment <n> --body "<resumen de cierre>"
gh issue close <n> --reason completed
```
