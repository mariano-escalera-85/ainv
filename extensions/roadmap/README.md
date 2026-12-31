# Roadmap

Extensión ligera (cero dependencias de runtime) para **Antigravity IDE / VS Code** que muestra en la barra lateral una vista jerárquica viva de **GitHub Issues**, usando el CLI oficial `gh` ya autenticado.

## Qué ofrece

- **Frontera y Acciones** (responde *¿qué sigue hoy?*):
  - **Frontera Activa** (`blocked_by == 0`, sin puerta humana ni triage)
  - **En Progreso** (`in-progress`)
  - **Puertas Humanas** (`ready-for-human`, extensible por proyecto en `.vscode/settings.json`) mostrando qué issues desbloquean
  - **Por Clasificar** (`needs-triage` / `needs-info`)
  - **Bandejas de Notas** (`nota-revision`) con conteo de notas pendientes y acceso rápido para copiar `/tickets-from-notes` (excluidas de la Frontera Activa y Milestones)
- **Roadmap Jerárquico** (`Milestone → Spec Padre → Sub-Specs → Tickets → Checklists`):
  - Conteo real de progreso (`completados/total · % · listos`).
  - Indicadores semánticos por estado (`Frontera`, `Bloqueado`, `En Progreso`, `Puerta Humana`, `Completado`, `Absorbido/Not Planned`).
  - Checklists Markdown (`- [ ]` / `- [x]`) interactivos que se pueden marcar directamente en GitHub.
- **Previsualización integrada** dentro del editor (adaptada a tema oscuro/claro) con relaciones navegables (*Padre*, *Bloqueado por*, *Desbloquea*, *Sub-issues*) y comentarios recientes.
- **Acciones rápidas**:
  - Copiar `/implement #N`, `/grill-with-docs #N`, `/triage #N` o referencia `#N título`.
  - Abrir en GitHub en el navegador.
  - Alternar etiqueta `in-progress`, comentar, cerrar o reabrir issue.
  - Filtrar por texto preservando ancestros y alternar visibilidad de cerrados.
- **Auto-refresco inteligente**:
  - Se actualiza automáticamente al recuperar el foco de la ventana del IDE (`refreshOnWindowFocus`), al detectar commits/merges/cambios de rama en `.git/` (`refreshOnGitChange`, con *debounce* de `1.5 s`) y por intervalo (`autoRefreshMinutes`), respetando un *cooldown* configurable (`refreshCooldownSeconds`, default `30 s`).
  - Protege borradores de comentarios: si estás escribiendo un comentario en el panel, el auto-refresco actualiza los árboles laterales sin borrar tu texto.

## Requisitos

- `gh` CLI autenticado (`gh auth status`).
- Antigravity IDE o VS Code `>= 1.85.0`.
- Node.js `>= 18` y `zip` (solo para empaquetar `.vsix` e instalar).

## Comandos de desarrollo

Desde `extensions/roadmap/`:

```bash
npm test                     # Pruebas unitarias (node:test, 0 deps)
npm run package              # Empaqueta dist/roadmap-0.1.0.vsix
npm run install:antigravity  # Instala en ~/.antigravity-ide/extensions y ~/.antigravity/extensions (limpia github-roadmap-tree legado)
```

Desde la raíz de `ainv`:

```bash
npm test                     # Ejecuta tests de todos los workspaces
npm run package:extensions   # Empaqueta todas las extensiones
npm run install:extensions   # Instala todas las extensiones en Antigravity IDE
```

Después de instalar, recarga la ventana del IDE: `Ctrl+Shift+P` → `Developer: Reload Window`. El ícono **Roadmap** aparecerá en tu barra de actividades (junto a *Explorer* y *Extensions*, respetando `"workbench.sideBar.location"`).
