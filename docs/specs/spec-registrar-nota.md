# E2: Convención persistente de notas de revisión (nota-revision) y skill user-invoked /registrar-nota

> Origen: `mariano-escalera-85/chc-time-sheet#37` (migrado a `ainv` para reutilización multi-proyecto).

## What to build

Establecer el mecanismo formal y persistente para capturar notas de revisión conforme surgen durante análisis o exploración de código en cualquier proyecto, junto con el skill *user-invoked* `/registrar-nota`:

- Definir la etiqueta `nota-revision` (creada bajo demanda en el repositorio GitHub objetivo).
- Documentar en un protocolo compartido (`skills/engineering/registrar-nota/PROTOCOL.md`) y referenciar desde `docs/agents/` el almacén persistente *append-only*: un GitHub Issue «Notas de revisión: `<sesión o iniciativa>`» etiquetado `nota-revision`, donde cada hallazgo se añade como comentario estructurado (`gh issue comment`) y se referencia en la checklist del cuerpo (con *fallback* local en `.agents/notas-revision.md` en caso de no contar con `gh` autenticado o remoto GitHub), evitando contaminar ramas git o inflar la numeración de issues con borradores.
- Crear el skill *user-invoked* (`disable-model-invocation: true`, cero *context load*, siguiendo `writing-for-agents`) `skills/engineering/registrar-nota/SKILL.md` que:
  1. Verifique archivos, símbolos y comportamiento real en el código antes de escribir la nota.
  2. Reutilice el Issue abierto `nota-revision` de la sesión/iniciativa (o cree uno si no existe).
  3. Registre la nota de forma estructurada y concisa (título, contexto/hallazgo, referencias verificadas y dudas abiertas) y actualice la checklist del cuerpo.
  4. Devuelva el enlace del comentario creado (o ruta local), el ID `[N-XX]` y un resumen breve sin interrumpir el análisis ni empezar a diseñar o entrevistar prematuramente.

## Acceptance criteria

- [x] El protocolo `nota-revision` (etiqueta, formato, checklist y *fallback* offline) vive en `skills/engineering/registrar-nota/PROTOCOL.md`.
- [x] Las guías de `docs/agents/` referencian la convención `nota-revision` y el *fallback* offline sin duplicar contenido.
- [x] `skills/engineering/registrar-nota/SKILL.md` declara `disable-model-invocation: true`, sigue `writing-for-agents` y separa estrictamente la captura de la fase de diseño/entrevista.
- [x] `npm run sync:skills` y `npm run check` en `ainv` pasan en verde.

## Blocked by

None (puede iniciar de inmediato).
