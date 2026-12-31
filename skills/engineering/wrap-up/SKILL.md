---
name: wrap-up
description: "Audita el cierre de la conversación (Git, tracker y tangentes), envía pendientes aprobados a la Bandeja de Notas y marca o archiva el hilo como finalizado."
disable-model-invocation: true
---

# wrap-up

Cierra la conversación actual sin dejar pendientes huérfanos, tangentes abiertas ni dudas sobre si el trabajo sigue activo.

## Paso 1 — Auditar la sesión, Git y el tracker

1. Recorre toda la conversación (si hubo compactación, apóyate en el resumen y en el historial disponible) e inventaría lo completado, las tareas inconclusas, las dudas abiertas y las tangentes no cerradas.
2. Verifica en modo solo lectura el estado real de Git (`git status --short`, rama activa y `git log @{u}..HEAD --oneline` si existe upstream) y el estado en el tracker (`docs/agents/issue-tracker.md` / `gh`) de cada issue `#N` tocado en la sesión.
3. Clasifica cada hallazgo en tres grupos:
   - **Cerrado:** trabajo integrado/publicado y tickets cerrados.
   - **Bloqueadores de cierre:** cambios sin commitear, commits sin publicar o issues tocados que siguen abiertos.
   - **Pendientes/tangentes diferibles:** ideas, mejoras o frentes laterales que quedaron abiertos fuera del alcance actual.

*Criterio de cierre:* inventario completo y verificado contra Git y el tracker.

## Paso 2 — Resolver bloqueadores o capturar pendientes en la Bandeja de Notas

1. Si hay **bloqueadores de cierre**, repórtalos y pregunta si el usuario desea resolverlos ahora (p. ej., con `/ship`) o diferirlos como nota antes de cerrar el hilo.
2. Lista los **pendientes/tangentes diferibles** numerados y pide aprobación explícita antes de escribir nada externo.
3. Registra únicamente los ítems aprobados en la **Bandeja de Notas** (`nota-revision`) siguiendo [`../registrar-nota/PROTOCOL.md`](../registrar-nota/PROTOCOL.md) (incluido el fallback `.agents/notas-revision.md` si no hay acceso a GitHub), listos para retomarse después con `/notas-a-tickets`.

*Criterio de cierre:* cada ítem quedó cerrado, registrado como `[N-XX]` o descartado explícitamente por el usuario.

## Paso 3 — Marcar la conversación como finalizada

1. Comprueba si `$ANTIGRAVITY_LS_ADDRESS`, `$ANTIGRAVITY_CSRF_TOKEN` y `$ANTIGRAVITY_CONVERSATION_ID` están disponibles en el entorno:
   - **Disponible (entorno local):** tras una única confirmación explícita de cierre (si aún no la dio el usuario en el Paso 2), lee la conversación con `GetConversation` usando el skill `conversations` (`annotations.title`, `annotations.tags`, `state.summary`). Construye el título con prefijo `[Cerrada] ` (sin duplicarlo si ya lo tiene, usando `state.summary` si `annotations.title` está vacío), fusiona `"cerrada"` con `annotations.tags` sin descartar etiquetas previas y aplica una sola llamada `UpdateConversation` con `title`, `tags`, `pinned: false` y `archived: true`. Nunca uses `DeleteConversation`.
   - **No disponible (entorno cloud/web):** incluye en el cierre el título listo para copiar (`[Cerrada] <resumen breve>`) y el recordatorio manual para renombrar, desfijar (si aplica) y archivar el hilo desde el menú contextual lateral o `Ctrl+Shift+P` (*Rename Conversation* / *Archive Conversation*).
2. Emite el bloque final de cierre:
   - Estado: `CERRADA — SIN PENDIENTES`
   - **Proyecto**, rama y `HEAD`
   - Issues cerrados en la sesión
   - Notas registradas (`[N-XX]` o `Ninguna`)
   - Siguiente paso sugerido (`/notas-a-tickets` o nueva conversación)

*Criterio de cierre:* anotaciones/archivado aplicados (si se aprobaron y la API está disponible) o título listo para copiar entregado en cloud/web, y bloque final emitido sin pendientes sin dueño.
