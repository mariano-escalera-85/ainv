---
name: take-notes
description: "Registra un hallazgo o nota de revisión verificada en la bandeja persistente (nota-revision) sin interrumpir el análisis en curso."
disable-model-invocation: true
---

Captura un hallazgo en la bandeja persistente `nota-revision` mientras continúa la exploración de código, reservando diseño, entrevistas y creación de tickets para `/tickets-from-notes`.

## Pasos

### 1. Verificar hechos en el código

- Lee los archivos, símbolos y líneas involucrados antes de redactar la nota.
- Separa hechos verificados (con `ruta/archivo:línea` y comportamiento observado) de dudas abiertas.

**Criterio de cierre**: cada referencia y afirmación técnica de la nota está respaldada por lectura directa del código actual.

### 2. Resolver la bandeja activa

- Lee `docs/agents/issue-tracker.md` del proyecto si existe y confirma el repositorio objetivo con `gh repo view --json nameWithOwner`.
- Sigue [`PROTOCOL.md`](PROTOCOL.md):
  - Con `gh` autenticado y remoto GitHub: reutiliza el Issue abierto etiquetado `nota-revision` correspondiente a la sesión o iniciativa (si hay varios ambiguos, pide elegir; si no existe, asegura la etiqueta y crea uno nuevo sin Milestone).
  - Sin `gh` autenticado, sin red o sin remoto GitHub: usa el fallback local `.agents/notas-revision.md` y advierte si no está en `.gitignore`.

**Criterio de cierre**: destino único confirmado (número de Issue remoto o ruta local) e ID secuencial `[N-XX]` determinado.

### 3. Publicar la nota y sincronizar la checklist

- Publica el comentario estructurado `[N-XX]` con el formato de [`PROTOCOL.md`](PROTOCOL.md) (o agrega la sección al archivo local).
- Añade la línea `- [ ] [N-XX] <Título breve> ([nota](<url-comentario>))` en `## Checklist de notas` del cuerpo de la bandeja (o al inicio del archivo local).

**Criterio de cierre**: comentario persistido y checklist actualizada con el mismo ID `[N-XX]` y enlace válido.

### 4. Confirmar y devolver el control

- Responde únicamente con: el ID `[N-XX]`, el enlace al comentario creado (o ruta local) y un resumen de una línea.
- Retoma de inmediato el análisis previo; deja entrevistas, diseño y creación de tickets para `/tickets-from-notes`.

**Criterio de cierre**: confirmación concisa entregada con enlace verificable y foco devuelto al análisis en curso.
