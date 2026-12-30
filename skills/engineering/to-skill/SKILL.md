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

**Criterio de cierre**: alcance transversal a `ainv` confirmado y nombre libre o decisión acordada de extender/componer un **Skill** existente.

### 2. Cerrar decisiones propias de `ainv`

- Consulta `writing-for-agents` y `SKILL-MECHANICS.md` para redacción, jerarquía e invocación, `CODING_STANDARDS.md` para convenciones de **Skills** (incluido `PROTOCOL.md`), y `GLOSSARY.md` para el vocabulario de dominio.
- **Decisiones a confirmar con el usuario**:
  - **Categoría** (según `local.categories` en `ainv.skills.json`).
  - **Invocación**: *user-invoked* (`disable-model-invocation: true`) o *model-invoked*.
  - **Propagación**: *host-only* (`HOST_ONLY_SKILLS` en `scripts/init-ainv.mjs`) o propagable a `.agents/skills/` por `/init-ainv`.
  - **Protocolo compartido**: si aplica crear o referenciar un `PROTOCOL.md` (conforme a `CODING_STANDARDS.md`).
  - **Vía de salida**: **Vía A** (scaffolding directo) o **Vía B** (spec/tickets).
- **Invariantes al redactar**: resuelve scripts de `ainv` vía `$SKILL_DIR` para que funcionen desde cualquier **Proyecto**, y entrega salidas de CLIs directamente sin cachear su estructura ni sus defaults en `SKILL.md`.

**Criterio de cierre**: decisiones del usuario aprobadas y vía de salida acordada.

### 3. Ejecutar salida híbrida y validar

- **Vía A — Skill puro y acotado** (Markdown / composición de **Skills** o comandos existentes, más el registro opcional en `HOST_ONLY_SKILLS`):
  - Crea `skills/<categoria>/<nombre>/SKILL.md` (y `PROTOCOL.md` si aplica).
  - Documenta el **Skill** en `skills/README.md`.
  - Si es *host-only*, agrégalo a `HOST_ONLY_SKILLS` en `scripts/init-ainv.mjs` y añade su aserción en `scripts/test/init-ainv.test.mjs`.
  - Ejecuta `npm run sync:skills` y `npm run check`.
- **Vía B — Requiere nuevo script, CLI, paquete o cambios de lógica** (más allá del registro en `HOST_ONLY_SKILLS`):
  - Deriva el diseño aprobado al flujo `/to-spec` → `/to-tickets` + `issue-grouping` (siguiendo `docs/agents/issue-tracker.md`), dejando el código de implementación para `/implement`.

**Criterio de cierre**: en Vía A, **Skill** creado, documentado, sincronizado y `npm run check` en verde; en Vía B, diseño derivado a specs/tickets dejando el código de implementación para `/implement`.
