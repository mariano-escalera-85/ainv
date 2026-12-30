# ainv

Taller personal multi-proyecto que centraliza herramientas, convenciones y flujos agénticos para trabajar sobre distintos proyectos desde Antigravity (IDE, CLI e iOS).

## Language

**Proyecto**:
Repositorio independiente de software sobre el que se ejecutan los flujos de **ainv** (como `chc-time-sheet` o el propio `ainv`).
_Avoid_: Cliente, carpeta raíz

**Skill**:
Guía operativa reutilizable que dirige un flujo de trabajo del agente en Antigravity, siempre acotada al **Proyecto** activo.
_Avoid_: Prompt, macro, script de chat

**Extensión**:
Complemento instalado dentro de Antigravity IDE que ofrece vistas y acciones interactivas sobre el **Proyecto** abierto.
_Avoid_: Plugin, complemento genérico

**App**:
Herramienta standalone complementaria que amplía visualizaciones o flujos fuera de Antigravity IDE sin reemplazar el editor de código.
_Avoid_: IDE personalizado, reemplazo del IDE

**Frontera Activa**:
Conjunto de tickets abiertos de un **Proyecto** sin bloqueadores pendientes, sin **Puerta Humana** y ya clasificados, listos para iniciarse ahora.
_Avoid_: Backlog abierto, pendientes generales

**Puerta Humana**:
Ticket abierto que exige una decisión o acción humana explícita antes de continuar y que suele desbloquear otros tickets.
_Avoid_: Puerta contable, bloqueo técnico

**Bandeja de Notas**:
Registro *append-only* de hallazgos de revisión capturados durante exploración o análisis, separado de la fase de diseño y creación de tickets.
_Avoid_: Borrador de ticket, issue temporal

**Línea de Integración**:
Vista viva e histórica que correlaciona ramas, commits y cambios locales de Git con los tickets y Milestones de un **Proyecto** para mostrar cómo avanzan e integran hacia la rama base.
_Avoid_: Cuadro paralelo, historial de git
