---
name: ship
description: "Publica los commits locales de uno o varios tickets (con filtro opcional por Milestone), verifica checks y code-review si faltan, y cierra los issues en el tracker."
disable-model-invocation: true
---

Publica el trabajo ya commiteado de uno o varios tickets y los cierra siguiendo el protocolo del proyecto. Reutiliza checks y revisiones ya ejecutados sobre el mismo `HEAD` para evitar trabajo duplicado después de `/implement`.

## Pasos

### 1. Resolver tickets y estado de Git

- Lee la configuración del tracker del proyecto (`docs/agents/issue-tracker.md` o `AGENTS.md`) y confirma el repositorio objetivo antes de ejecutar acciones remotas.
- Verifica que el árbol esté limpio (`git status --porcelain` vacío) y que existan commits por publicar (`git rev-list --count @{u}..HEAD > 0`, o rama nueva sin upstream). Si hay cambios sin commitear o nada que publicar, detente e informa.
- Fija `BASE`: `git rev-parse @{u}` si existe upstream, o `git merge-base HEAD <rama-base>` en una rama nueva.
- Resuelve el lote de tickets objetivo `TICKETS` (uno o varios `#N` abiertos):
  - **Ticket único** (`/ship #N`): funciona igual que el flujo habitual.
  - **Lista explícita** (`/ship #6 #7` o `/ship #6,#7`): usa los `#N` indicados.
  - **Lote completo** (`/ship --all`): selecciona todos los `#N` abiertos referenciados en los mensajes de commit de `BASE..HEAD`.
  - **Filtro por Milestone** (`/ship --milestone "<título-o-prefijo>"`): selecciona los `#N` abiertos referenciados en `BASE..HEAD` que pertenezcan a ese Milestone.
  - **Sin argumentos**: si `BASE..HEAD` referencia exactamente un `#N` abierto, úsalo; si referencia varios, lista los candidatos con su Milestone y pide confirmación antes de publicar o cerrar; si no referencia ninguno, pregunta.
- Fija `LOTE_BASE` como el padre del primer commit perteneciente a `TICKETS` dentro de `BASE..HEAD` (para aislar el review cuando hay commits previos ajenos al lote). Si `BASE..HEAD` incluye commits de otros `#M` abiertos fuera de `TICKETS`, advierte explícitamente (ya que `git push` publica la rama completa hasta `HEAD`) y confirma si deben incluirse o si solo se cerrarán los elegidos.

**Criterio de cierre**: `TICKETS`, repositorio objetivo, `HEAD`, `BASE` y `LOTE_BASE` confirmados, con árbol limpio y al menos un commit por publicar.

### 2. Compuerta de verificación (sin duplicar trabajo)

- Si los checks mínimos del repo (formateador/linter, análisis estático y suite de pruebas indicados en `AGENTS.md`, `composer.json` o `package.json`) **ya pasaron sobre este mismo `HEAD` en la conversación actual** sin cambios posteriores, reutiliza esa evidencia.
- En cualquier otro caso (sesión nueva, cambios manuales o commits nuevos tras la última corrida), ejecuta una única corrida de los checks del repo cubriendo todo el lote. Si alguno falla, detente y reporta el fallo antes de continuar.

**Criterio de cierre**: evidencia verde (reutilizada o recién ejecutada) correspondiente al `HEAD` actual.

### 3. Revisión final condicional (`code-review`)

- Si ya se ejecutó `code-review` en esta conversación cubriendo el rango del lote hasta `HEAD` y el usuario no pasó `--review`, omite repetirla.
- Si ya se ejecutó `code-review` en esta conversación hasta un commit `R` y `R..HEAD` contiene únicamente los fixes mecánicos de ese mismo `code-review` (sin cambios funcionales nuevos) y el usuario no pasó `--review`, omite repetirla.
- Si ya se ejecutó `code-review` hasta un commit `R` y hubo cambios funcionales o refactors posteriores (`R..HEAD`), invoca `code-review` únicamente sobre el delta `R` (salvo que el usuario pase `--review`).
- De lo contrario (sin review previo o con `--review`), invoca el skill `code-review` usando `LOTE_BASE` (o `BASE` si coincide) como punto fijo:
  - Si no hay violaciones duras ni faltantes/errores de spec, avanza.
  - Si el ajuste es mecánico y acotado, corrige, re-ejecuta los checks afectados y commitea el fix sobre la rama actual.
  - Si requiere una decisión de producto o arquitectura, detente y consulta al usuario.

**Criterio de cierre**: rango del lote (`LOTE_BASE..HEAD` o `BASE..HEAD`) revisado y sin bloqueadores pendientes.

### 4. Publicar cambios

- En la rama principal (`main`/`master`) cuando el flujo del repo permite push directo: ejecuta un único `git push` y verifica que `git rev-parse HEAD` coincida con `git rev-parse @{u}`.
- En una rama de feature o cuando el tracker/usuario exige Pull Request: ejecuta `git push -u origin <rama>`, invoca el skill `pr` para redactar el cuerpo incluyendo `Closes #N` para **cada** ticket en `TICKETS`, abre o actualiza un único PR y detente aquí (los issues se cerrarán al fusionar el PR).
- Usa siempre push normal, preservando la historia publicada (sin `--force`).

**Criterio de cierre**: cambios publicados en el remoto y URL/SHAs confirmados.

### 5. Cerrar los tickets y reportar la siguiente frontera

*(Solo si el flujo publicó directo en la rama principal y no quedó abierto un PR.)*

- Para cada `#N` en `TICKETS` (en orden cronológico de commits): comenta primero un resumen conciso (SHAs específicos de `#N`, cambios clave y evidencia de verificación/review), y luego ciérralo como completado. Confirma que cada `#N` quedó cerrado.
- Para cada Milestone involucrado en `TICKETS`: consulta su avance actualizado (`closed_issues` / `open_issues`) y repórtalo (por ejemplo, `02 · Dispositivos y ADMS: 2/3 — 67%`). Si algún Milestone quedó sin issues abiertos (`open_issues == 0` y `closed_issues > 0`), ciérralo en el tracker y anúncialo explícitamente.
- Consulta los issues que dependían de cualquiera de los `#N` cerrados (si el tracker soporta dependencias) y reporta de forma deduplicada cuáles quedaron desbloqueados (`blocked_by == 0`), indicando el Milestone de cada uno y el comando sugerido para la siguiente sesión (por ejemplo, `/implement #<siguiente>`).

**Criterio de cierre**: cada `#N` de `TICKETS` en estado cerrado con su comentario de cierre, progreso de cada Milestone afectado reportado (y cerrados los que alcanzaron 100 %) y lista deduplicada de tickets desbloqueados (o confirmación de que no hay ninguno).
