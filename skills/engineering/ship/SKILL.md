---
name: ship
description: "Publica los commits locales de un ticket, verifica checks y code-review si faltan, y cierra el issue en el tracker."
disable-model-invocation: true
---

Publica el trabajo ya commiteado de un ticket y lo cierra siguiendo el protocolo del proyecto. Reutiliza checks y revisiones ya ejecutados sobre el mismo `HEAD` para evitar trabajo duplicado después de `/implement`.

## Pasos

### 1. Resolver ticket y estado de Git

- Identifica `#N` desde el argumento del usuario o desde los mensajes de commit pendientes por publicar; si falta o es ambiguo, pregunta.
- Lee la configuración del tracker del proyecto (`docs/agents/issue-tracker.md` o `AGENTS.md`) y confirma el repositorio objetivo antes de ejecutar acciones remotas.
- Verifica que el árbol esté limpio (`git status --porcelain` vacío) y que existan commits por publicar (`git rev-list --count @{u}..HEAD > 0`, o rama nueva sin upstream). Si hay cambios sin commitear o nada que publicar, detente e informa.
- Fija `BASE`: `git rev-parse @{u}` si existe upstream, o `git merge-base HEAD <rama-base>` en una rama nueva. Si entre `BASE` y `HEAD` hay commits previos ajenos a `#N`, fija también `TICKET_BASE` (el padre del primer commit de `#N`) para no mezclar ruido en `code-review`.

**Criterio de cierre**: `#N`, repositorio objetivo, `HEAD` y `BASE` confirmados, con árbol limpio y al menos un commit por publicar.

### 2. Compuerta de verificación (sin duplicar trabajo)

- Si los checks mínimos del repo (formateador/linter, análisis estático y suite de pruebas indicados en `AGENTS.md`, `composer.json` o `package.json`) **ya pasaron sobre este mismo `HEAD` en la conversación actual** sin cambios posteriores, reutiliza esa evidencia.
- En cualquier otro caso (sesión nueva, cambios manuales o commits nuevos tras la última corrida), ejecuta los checks del repo. Si alguno falla, detente y reporta el fallo antes de continuar.

**Criterio de cierre**: evidencia verde (reutilizada o recién ejecutada) correspondiente al `HEAD` actual.

### 3. Revisión final condicional (`code-review`)

- Si ya se ejecutó `code-review` en esta conversación cubriendo el rango del ticket hasta `HEAD` y el usuario no pasó `--review`, omite repetirla.
- Si ya se ejecutó `code-review` hasta un commit `R` y solo hubo fixes o refactors acotados posteriores (`R..HEAD`), invoca `code-review` únicamente sobre el delta `R` (salvo que el usuario pase `--review`).
- De lo contrario, invoca el skill `code-review` usando `TICKET_BASE` (o `BASE` si no aplica) como punto fijo:
  - Si no hay violaciones duras ni faltantes/errores de spec, avanza.
  - Si el ajuste es mecánico y acotado, corrige, re-ejecuta los checks afectados y commitea el fix sobre la rama actual.
  - Si requiere una decisión de producto o arquitectura, detente y consulta al usuario.

**Criterio de cierre**: rango `BASE..HEAD` revisado y sin bloqueadores pendientes.

### 4. Publicar cambios

- En la rama principal (`main`/`master`) cuando el flujo del repo permite push directo: ejecuta `git push` y verifica que `git rev-parse HEAD` coincida con `git rev-parse @{u}`.
- En una rama de feature o cuando el tracker/usuario exige Pull Request: ejecuta `git push -u origin <rama>`, invoca el skill `pr` para redactar el cuerpo incluyendo `Closes #N`, abre o actualiza el PR y detente aquí (el issue se cerrará al fusionar el PR).
- Usa siempre push normal, preservando la historia publicada (sin `--force`).

**Criterio de cierre**: cambios publicados en el remoto y URL/SHAs confirmados.

### 5. Cerrar el ticket y reportar la siguiente frontera

*(Solo si el flujo publicó directo en la rama principal y no quedó abierto un PR.)*

- Sigue el protocolo del tracker del repo: primero comenta en `#N` un resumen conciso (SHAs publicados, cambios clave y evidencia de verificación/review), luego ciérralo como completado.
- Confirma que `#N` quedó cerrado.
- Consulta los issues que dependían de `#N` (si el tracker soporta dependencias) y reporta cuáles quedaron desbloqueados (`blocked_by == 0`) junto con el comando sugerido para la siguiente sesión (por ejemplo, `/implement #<siguiente>`).

**Criterio de cierre**: `#N` en estado cerrado, enlace al comentario de cierre y lista de tickets desbloqueados (o confirmación de que no hay ninguno).
