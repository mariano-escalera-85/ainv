---
name: to-skill
description: "Diseña, crea o deriva a tickets nuevos skills propios dentro del monorepo ainv, verificando solapamiento, convenciones y validación final."
disable-model-invocation: true
---

Diseña y da de alta un nuevo **Skill** dentro del monorepo `ainv`, componiendo `writing-for-agents` y `SKILL-MECHANICS.md` sin duplicar sus reglas ni las de `mattpocock-skills`.

## Pasos

### 1. Verificar alcance y solapamiento

- Confirma que se trabaja en el monorepo `ainv` y que el **Skill** es transversal a varios **Proyectos**. Si solo aplica a un **Proyecto**, detente y sugiere crearlo en `.agents/skills/<nombre>/SKILL.md` de ese **Proyecto**.
- Inspecciona `skills/` y `ainv.skills.json` (`include_only` de `mattpocock-skills`) para detectar solapamientos y decidir si conviene crear un **Skill** nuevo o componer/extender uno existente por nombre.

**Criterio de cierre**: alcance transversal a `ainv` confirmado y nombre libre frente a `skills/` y `mattpocock-skills`.

### 2. Cerrar decisiones propias de `ainv`

- Consulta `writing-for-agents` y `SKILL-MECHANICS.md` para redacción, jerarquía e invocación, y `GLOSSARY.md` para el vocabulario de dominio.
- Confirma con el usuario:
  - **Categoría**: `engineering` o `productivity`.
  - **Invocación**: *user-invoked* (`disable-model-invocation: true`) o *model-invoked*.
  - **Propagación**: *host-only* (`HOST_ONLY_SKILLS` en `scripts/init-ainv.mjs`) o propagable a `.agents/skills/` por `/init-ainv`.
  - **Protocolo compartido**: si dos **Skills** *user-invoked* comparten reglas, ubicarlas en un `PROTOCOL.md` referenciado.
  - **Portabilidad y fuente única**: resolver scripts de `ainv` vía `$SKILL_DIR` para que funcionen desde cualquier **Proyecto**, y entregar salidas de CLIs directamente sin cachear su estructura ni sus defaults en `SKILL.md`.
  - **Vía de salida**: **Vía A** (scaffolding directo) o **Vía B** (spec/tickets).

**Criterio de cierre**: todas las decisiones anteriores aprobadas por el usuario y vía de salida acordada.

### 3. Ejecutar salida híbrida y validar

- **Vía A — Skill puro y acotado** (solo Markdown / composición de **Skills** o comandos existentes):
  - Crea `skills/<categoria>/<nombre>/SKILL.md` (y `PROTOCOL.md` si aplica).
  - Documenta el **Skill** en `skills/README.md`.
  - Si es *host-only*, agrégalo a `HOST_ONLY_SKILLS` en `scripts/init-ainv.mjs` y añade su aserción en `scripts/test/init-ainv.test.mjs`.
  - Ejecuta `npm run sync:skills` y `npm run check`.
- **Vía B — Requiere nuevo script, CLI, paquete o cambios de código**:
  - Deriva el diseño aprobado al flujo `/to-spec` → `/to-tickets` + `issue-grouping` (siguiendo `docs/agents/issue-tracker.md`) y deja el código de implementación para `/implement`.

**Criterio de cierre**: en Vía A, **Skill** creado, documentado, sincronizado y `npm run check` en verde; en Vía B, diseño derivado a specs/tickets sin escribir código aún.
