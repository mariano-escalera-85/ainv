'use strict';

const crypto = require('node:crypto');
const { escapeHtml } = require('./markdownRenderer');
const { statusLabelForCategory } = require('./issuePresentation');
const { assignBranchLanes, renderIntegrationSvg, DEFAULT_ROW_HEIGHT } = require('./integrationGraph');
const { buildCompareSectionHtml } = require('./integrationCompare');

function generateNonce() {
    return crypto.randomBytes(16).toString('base64');
}

function normalizeFilter(filter = {}) {
    const raw = filter && typeof filter === 'object' ? filter : {};
    const milestone = typeof raw.milestone === 'string' ? raw.milestone.trim() : '';
    let issueNumber = null;
    if (typeof raw.issueNumber === 'number' && Number.isInteger(raw.issueNumber) && raw.issueNumber > 0) {
        issueNumber = raw.issueNumber;
    } else if (typeof raw.issueNumber === 'string' && raw.issueNumber.trim() !== '') {
        const parsed = Number.parseInt(raw.issueNumber.replace(/^#/, ''), 10);
        if (Number.isInteger(parsed) && parsed > 0) {
            issueNumber = parsed;
        }
    }
    const onlyPending = Boolean(raw.onlyPending);
    return { milestone, issueNumber, onlyPending };
}

function stageMatchesIssue(stage, issueNumber) {
    if (!stage) return false;
    if (stage.issueNumber === issueNumber) return true;
    if (Array.isArray(stage.commits)) {
        for (const commit of stage.commits) {
            if (!commit) continue;
            if (commit.issueNumber === issueNumber) return true;
            if (Array.isArray(commit.issueRefs) && commit.issueRefs.includes(issueNumber)) {
                return true;
            }
        }
    }
    return false;
}

function filterIntegrationStages(integrationModel, { milestone = '', issueNumber = null, onlyPending = false } = {}) {
    const stages = integrationModel && Array.isArray(integrationModel.stages)
        ? integrationModel.stages
        : [];
    if (stages.length === 0) return [];

    const norm = normalizeFilter({ milestone, issueNumber, onlyPending });
    const msLower = norm.milestone.toLowerCase();

    return stages.filter((stage) => {
        if (!stage) return false;
        if (norm.onlyPending && stage.integrationStage === 'published') {
            return false;
        }
        if (msLower) {
            const stageMs = stage.milestone && stage.milestone.title
                ? String(stage.milestone.title).trim().toLowerCase()
                : '';
            if (stageMs !== msLower) {
                return false;
            }
        }
        if (norm.issueNumber !== null && !stageMatchesIssue(stage, norm.issueNumber)) {
            return false;
        }
        return true;
    });
}

function collectMilestoneOptions(integrationModel, activeMilestone) {
    const stages = integrationModel && Array.isArray(integrationModel.stages)
        ? integrationModel.stages
        : [];
    const seen = new Set();
    const list = [];
    const add = (title) => {
        const clean = String(title || '').trim();
        if (!clean || seen.has(clean.toLowerCase())) return;
        seen.add(clean.toLowerCase());
        list.push(clean);
    };
    for (const stage of stages) {
        if (stage && stage.milestone && stage.milestone.title) {
            add(stage.milestone.title);
        }
    }
    if (activeMilestone) {
        add(activeMilestone);
    }
    return list;
}

function renderTextWithIssueRefs(text) {
    const escaped = escapeHtml(text);
    return escaped.replace(/(^|[\s(,[:])#(\d+)\b/g, '$1<button type="button" class="issue-ref" data-action="openIssue" data-number="$2">#$2</button>');
}

function integrationStageBadge(integrationStage) {
    if (integrationStage === 'in-work') {
        return '<span class="stage-pill is-in-work">En trabajo</span>';
    }
    if (integrationStage === 'local') {
        return '<span class="stage-pill is-local">Pendiente /ship</span>';
    }
    if (integrationStage === 'branch') {
        return '<span class="stage-pill is-branch">En rama</span>';
    }
    return '<span class="stage-pill is-published">Publicado</span>';
}

function renderStageCard(stage, rowHeight) {
    const safeStage = stage || {};
    const kind = safeStage.stageKind || 'maintenance';
    const isRetro = Boolean(safeStage.isRetro);
    const shortSha = safeStage.headSha ? String(safeStage.headSha).slice(0, 7) : '';
    const branchBadge = safeStage.branchName
        ? `<span class="meta-chip branch-chip">${escapeHtml(safeStage.branchName)}</span>`
        : '';
    const msBadge = safeStage.milestone && safeStage.milestone.title
        ? `<span class="meta-chip ms-chip">${escapeHtml(safeStage.milestone.title)}</span>`
        : '';
    const shaBadge = shortSha
        ? `<code class="sha-chip">${escapeHtml(shortSha)}</code>`
        : '';
    const retroBadge = isRetro
        ? '<span class="stage-pill is-retro">Retro</span>'
        : '';
    const categoryBadge = safeStage.meta && safeStage.meta.category
        ? `<span class="meta-chip cat-chip cat-${escapeHtml(safeStage.meta.category)}">${escapeHtml(statusLabelForCategory(safeStage.meta.category))}</span>`
        : '';

    let headingHtml = '';
    let sublineHtml = '';

    if (kind === 'working-tree') {
        const wt = safeStage.workingTree || {};
        const counts = [];
        if (Array.isArray(wt.staged) && wt.staged.length > 0) counts.push(`${wt.staged.length} staged`);
        if (Array.isArray(wt.unstaged) && wt.unstaged.length > 0) counts.push(`${wt.unstaged.length} sin stage`);
        if (Array.isArray(wt.untracked) && wt.untracked.length > 0) counts.push(`${wt.untracked.length} sin seguimiento`);
        headingHtml = `<span class="card-title">${escapeHtml(safeStage.label || 'Working tree (cambios sin commitear)')}</span>`;
        if (safeStage.issueNumber !== null && safeStage.issueNumber !== undefined) {
            headingHtml = `<button type="button" class="issue-ref card-issue-btn" data-action="openIssue" data-number="${safeStage.issueNumber}">#${safeStage.issueNumber}</button> ` + headingHtml;
        }
        sublineHtml = escapeHtml([safeStage.summary || '', counts.join(' · ')].filter(Boolean).join(' — '));
    } else if (kind === 'milestone-marker') {
        headingHtml = `<span class="card-title milestone-title">${escapeHtml(safeStage.label || 'Milestone')}</span>`;
        sublineHtml = escapeHtml(safeStage.summary || 'Cerrado');
    } else if (kind === 'ticket') {
        const issueNum = safeStage.issueNumber;
        const rawTitle = safeStage.issue && safeStage.issue.title
            ? safeStage.issue.title
            : String(safeStage.label || '').replace(/^#\d+\s*/, '');
        headingHtml = `<button type="button" class="issue-ref card-issue-btn" data-action="openIssue" data-number="${issueNum}">#${issueNum}</button>`
            + `<span class="card-title">${escapeHtml(rawTitle || safeStage.label || '')}</span>`;
        const firstSubject = Array.isArray(safeStage.commits) && safeStage.commits[0] && safeStage.commits[0].subject
            ? safeStage.commits[0].subject
            : '';
        sublineHtml = [
            safeStage.summary ? escapeHtml(safeStage.summary) : '',
            firstSubject ? renderTextWithIssueRefs(firstSubject) : '',
        ].filter(Boolean).join(' · ');
    } else if (kind === 'merge') {
        headingHtml = `<span class="card-title">${renderTextWithIssueRefs(safeStage.label || 'Merge')}</span>`;
        sublineHtml = 'Integración por merge';
    } else {
        headingHtml = `<span class="card-title">${escapeHtml(safeStage.label || 'Mantenimiento / Retro')}</span>`;
        const firstSubject = Array.isArray(safeStage.commits) && safeStage.commits[0] && safeStage.commits[0].subject
            ? safeStage.commits[0].subject
            : '';
        sublineHtml = [
            safeStage.summary ? escapeHtml(safeStage.summary) : '',
            firstSubject ? renderTextWithIssueRefs(firstSubject) : '',
        ].filter(Boolean).join(' · ');
    }

    return `<article class="stage-card kind-${escapeHtml(kind)} stage-${escapeHtml(safeStage.integrationStage || 'published')}${isRetro ? ' is-retro' : ''}" data-stage-id="${escapeHtml(safeStage.id || '')}" data-stage-kind="${escapeHtml(kind)}" style="height:${rowHeight}px">`
        + `<div class="card-top">`
        + `<div class="card-heading">${headingHtml}</div>`
        + `<div class="card-badges">${retroBadge}${integrationStageBadge(safeStage.integrationStage)}</div>`
        + `</div>`
        + `<div class="card-subline">${sublineHtml || '&nbsp;'}</div>`
        + `<div class="card-meta">${branchBadge}${msBadge}${categoryBadge}${shaBadge}</div>`
        + `</article>`;
}

function isNonGitModel(integrationModel, state) {
    if (state && state.gitState && state.gitState.isGitRepo === false) {
        return true;
    }
    const summary = integrationModel && integrationModel.summary ? integrationModel.summary : null;
    if (!summary) return true;
    return !summary.currentBranch
        && !summary.baseRef
        && !summary.dirty
        && (summary.totalCommits || 0) === 0;
}

function buildIntegrationPanelHtml({ integrationModel = null, filter = {}, state = {}, nonce = '' } = {}) {
    const safeNonce = nonce ? String(nonce) : generateNonce();
    const safeState = state && typeof state === 'object' ? state : {};
    const normFilter = normalizeFilter(filter);
    const hasActiveFilter = Boolean(normFilter.milestone || normFilter.issueNumber !== null || normFilter.onlyPending);
    const summary = integrationModel && integrationModel.summary ? integrationModel.summary : null;
    const repoName = safeState.repo && safeState.repo.nameWithOwner ? String(safeState.repo.nameWithOwner) : '';

    const isLoading = Boolean(safeState.gitLoading) && !integrationModel;
    const fatalError = safeState.integrationError && !integrationModel ? String(safeState.integrationError) : '';
    const staleError = safeState.integrationError && integrationModel ? String(safeState.integrationError) : '';
    const nonGit = !isLoading && !fatalError && isNonGitModel(integrationModel, safeState);

    const milestoneOptions = collectMilestoneOptions(integrationModel, normFilter.milestone);
    const milestoneSelectHtml = [
        '<option value="">Todos los Milestones</option>',
        ...milestoneOptions.map((ms) => {
            const selected = ms.toLowerCase() === normFilter.milestone.toLowerCase() ? ' selected' : '';
            return `<option value="${escapeHtml(ms)}"${selected}>${escapeHtml(ms)}</option>`;
        }),
    ].join('');

    const activeChips = [];
    if (normFilter.milestone) {
        activeChips.push(`<span class="filter-chip">Milestone: ${escapeHtml(normFilter.milestone)}</span>`);
    }
    if (normFilter.issueNumber !== null) {
        activeChips.push(`<span class="filter-chip">Ticket: #${normFilter.issueNumber}</span>`);
    }
    if (normFilter.onlyPending) {
        activeChips.push('<span class="filter-chip">Solo pendientes de /ship</span>');
    }

    let headerStatsHtml = '';
    if (summary && !nonGit) {
        const wtCount = summary.workingTreeCount || 0;
        const pendingTickets = Array.isArray(summary.pendingShipTickets) ? summary.pendingShipTickets.length : 0;
        const statPills = [
            repoName ? `<span class="stat-pill is-repo">${escapeHtml(repoName)}</span>` : '',
            `<span class="stat-pill is-branch">${escapeHtml(summary.currentBranch || 'HEAD')}</span>`,
            summary.baseRef ? `<span class="stat-pill">base: ${escapeHtml(summary.baseRef)}</span>` : '',
            `<span class="stat-pill ${(summary.aheadCount || 0) > 0 ? 'is-ahead' : ''}">↑${summary.aheadCount || 0}</span>`,
            `<span class="stat-pill ${(summary.behindCount || 0) > 0 ? 'is-behind' : ''}">↓${summary.behindCount || 0}</span>`,
            `<span class="stat-pill ${wtCount > 0 ? 'is-dirty' : ''}">${wtCount} ${wtCount === 1 ? 'cambio' : 'cambios'}</span>`,
            `<span class="stat-pill ${pendingTickets > 0 ? 'is-pending' : ''}">${pendingTickets} pend. /ship</span>`,
        ];
        headerStatsHtml = statPills.filter(Boolean).join('');
    } else if (repoName) {
        headerStatsHtml = `<span class="stat-pill is-repo">${escapeHtml(repoName)}</span>`;
    }

    const rowHeight = DEFAULT_ROW_HEIGHT;
    let bodyContentHtml = '';

    if (isLoading) {
        bodyContentHtml = `<section class="empty-state"><p class="empty-title">Leyendo estado Git…</p><p class="empty-desc">Sincronizando commits y ramas locales para la Línea de Integración.</p></section>`;
    } else if (fatalError) {
        bodyContentHtml = `<section class="empty-state is-error"><p class="empty-title">No se pudo leer el estado Git</p><p class="empty-desc">${escapeHtml(fatalError)}</p></section>`;
    } else if (nonGit) {
        bodyContentHtml = `<section class="empty-state"><p class="empty-title">Este workspace no es un repositorio Git</p><p class="empty-desc">Abre un repositorio Git para visualizar carriles de ramas, pendientes de /ship y marcadores de integración.</p></section>`;
    } else {
        const filteredStages = filterIntegrationStages(integrationModel, normFilter);
        if (filteredStages.length === 0) {
            const desc = hasActiveFilter
                ? `No hay etapas que coincidan con ${normFilter.issueNumber !== null ? `#${normFilter.issueNumber}` : (normFilter.milestone ? `Milestone "${escapeHtml(normFilter.milestone)}"` : 'el filtro activo')}.`
                : 'Aún no hay commits o cambios locales en este repositorio.';
            bodyContentHtml = `<section class="empty-state">`
                + `<p class="empty-title">${hasActiveFilter ? 'No hay etapas que coincidan con el filtro' : 'Línea de Integración vacía'}</p>`
                + `<p class="empty-desc">${desc}</p>`
                + (hasActiveFilter ? '<button type="button" class="btn" data-action="clearFilters">Limpiar filtros</button>' : '')
                + `</section>`;
        } else {
            const layout = assignBranchLanes(filteredStages, {
                baseBranch: (safeState.gitState && safeState.gitState.baseBranch) || (summary && summary.baseBranch) || '',
            }, { rowHeight });
            const svgHtml = renderIntegrationSvg(filteredStages, layout);
            const laneLegend = layout.lanes.map((lane) => (
                `<span class="lane-legend-item">`
                + `<span class="lane-dot" style="background:${lane.color}"></span>`
                + `<span>${escapeHtml(lane.name)}${lane.isBase ? ' (base)' : ''}</span>`
                + `</span>`
            )).join('');
            const cardsHtml = filteredStages.map((stage) => renderStageCard(stage, rowHeight)).join('');

            bodyContentHtml = `<div class="lane-legend">${laneLegend}</div>`
                + `<div class="timeline-grid" style="grid-template-columns:${layout.width}px minmax(0, 1fr)">`
                + `<div class="svg-column">${svgHtml}</div>`
                + `<div class="cards-column">${cardsHtml}</div>`
                + `</div>`;
        }
    }

    const compareState = safeState.compare && typeof safeState.compare === 'object'
        ? safeState.compare
        : {};
    const compareSectionHtml = (!isLoading && !fatalError && !nonGit)
        ? buildCompareSectionHtml({
            compareModel: compareState.model || null,
            refs: integrationModel && Array.isArray(integrationModel.refs) ? integrationModel.refs : [],
            refA: compareState.refA || '',
            refB: compareState.refB || '',
            useWorkingTree: Boolean(compareState.useWorkingTree),
            error: compareState.error || null,
            loading: Boolean(compareState.loading),
        })
        : '';

    const totalCommits = summary ? (summary.totalCommits || 0) : 0;
    const maxCommits = summary ? (summary.maxCommits || 100) : 100;
    const isTruncated = Boolean(summary && summary.truncated);
    const footerHtml = (!isLoading && !fatalError && !nonGit)
        ? `<footer class="panel-footer">`
            + `<span class="footer-info">${isTruncated ? `Mostrando los últimos ${maxCommits} commits (ventana truncada).` : `${totalCommits} commit${totalCommits === 1 ? '' : 's'} cargados (ventana: ${maxCommits}).`}</span>`
            + `<button type="button" class="btn ${isTruncated ? 'primary' : ''}" data-action="loadMore">Cargar +100 commits</button>`
            + `</footer>`
        : '';

    const staleBannerHtml = staleError
        ? `<div class="warning-banner" role="alert">Error al refrescar Git: ${escapeHtml(staleError)} (mostrando último estado disponible).</div>`
        : '';

    const initFilterJson = escapeHtml(JSON.stringify(normFilter));

    return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${escapeHtml(safeNonce)}';" />
<title>Línea de Integración</title>
<style>
    :root {
        --ig-bg: var(--vscode-editor-background, #0d1117);
        --ig-surface: var(--vscode-sideBar-background, #161b22);
        --ig-surface-hover: var(--vscode-list-hoverBackground, rgba(177, 186, 196, 0.08));
        --ig-fg: var(--vscode-editor-foreground, #e6edf3);
        --ig-muted: var(--vscode-descriptionForeground, #8b949e);
        --ig-border: var(--vscode-panel-border, #30363d);
        --ig-accent: var(--vscode-textLink-foreground, #58a6ff);
        --ig-btn-bg: var(--vscode-button-secondaryBackground, #21262d);
        --ig-btn-fg: var(--vscode-button-secondaryForeground, #e6edf3);
        --ig-btn-hover: var(--vscode-button-secondaryHoverBackground, #30363d);
        --ig-btn-primary-bg: var(--vscode-button-background, #238636);
        --ig-btn-primary-fg: var(--vscode-button-foreground, #ffffff);
        --ig-input-bg: var(--vscode-input-background, #0d1117);
        --ig-input-fg: var(--vscode-input-foreground, #e6edf3);
        --ig-input-border: var(--vscode-input-border, #30363d);
        --ig-node-ring: var(--ig-bg);
        --ig-lane-0: var(--vscode-charts-green, #3fb950);
        --ig-lane-1: var(--vscode-charts-blue, #58a6ff);
        --ig-lane-2: var(--vscode-charts-purple, #a371f7);
        --ig-lane-3: var(--vscode-charts-orange, #d29922);
        --ig-lane-4: var(--vscode-charts-yellow, #e3b341);
        --ig-lane-5: var(--vscode-charts-red, #f85149);
        --ig-lane-6: #2ec4b6;
        --ig-working-tree: var(--vscode-charts-yellow, #e3b341);
        --ig-pending: var(--vscode-charts-orange, #f0883e);
        --ig-merge: var(--vscode-charts-blue, #58a6ff);
        --ig-milestone: var(--vscode-charts-purple, #a371f7);
        --ig-retro: var(--vscode-charts-blue, #38bdf8);
    }
    body.vscode-light, body.vscode-high-contrast-light {
        --ig-bg: var(--vscode-editor-background, #ffffff);
        --ig-surface: var(--vscode-sideBar-background, #f6f8fa);
        --ig-surface-hover: var(--vscode-list-hoverBackground, rgba(208, 215, 222, 0.35));
        --ig-fg: var(--vscode-editor-foreground, #1f2328);
        --ig-muted: var(--vscode-descriptionForeground, #656d76);
        --ig-border: var(--vscode-panel-border, #d0d7de);
        --ig-accent: var(--vscode-textLink-foreground, #0969da);
        --ig-btn-bg: var(--vscode-button-secondaryBackground, #f6f8fa);
        --ig-btn-fg: var(--vscode-button-secondaryForeground, #1f2328);
        --ig-btn-hover: var(--vscode-button-secondaryHoverBackground, #ebeff3);
        --ig-input-bg: var(--vscode-input-background, #ffffff);
        --ig-input-fg: var(--vscode-input-foreground, #1f2328);
        --ig-input-border: var(--vscode-input-border, #d0d7de);
    }
    * { box-sizing: border-box; }
    body {
        margin: 0;
        padding: 16px 20px 28px;
        background: var(--ig-bg);
        color: var(--ig-fg);
        font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
        font-size: 13px;
        line-height: 1.4;
    }
    .panel-wrap { max-width: 1080px; margin: 0 auto; }
    .panel-header {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;
        padding-bottom: 12px;
        border-bottom: 1px solid var(--ig-border);
    }
    .panel-title { margin: 0; font-size: 18px; font-weight: 600; }
    .header-stats { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
    .stat-pill {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: 999px;
        border: 1px solid var(--ig-border);
        background: var(--ig-surface);
        color: var(--ig-muted);
        font-size: 11.5px;
    }
    .stat-pill.is-branch, .stat-pill.is-repo { color: var(--ig-fg); font-weight: 600; }
    .stat-pill.is-ahead { color: var(--ig-lane-1); border-color: var(--ig-lane-1); }
    .stat-pill.is-behind { color: var(--ig-lane-4); border-color: var(--ig-lane-4); }
    .stat-pill.is-dirty { color: var(--ig-working-tree); border-color: var(--ig-working-tree); }
    .stat-pill.is-pending { color: var(--ig-pending); border-color: var(--ig-pending); }

    .btn {
        cursor: pointer;
        border: 1px solid var(--ig-border);
        background: var(--ig-btn-bg);
        color: var(--ig-btn-fg);
        border-radius: 5px;
        padding: 4px 10px;
        font-size: 12px;
        font-weight: 500;
    }
    .btn:hover { background: var(--ig-btn-hover); }
    .btn.primary {
        background: var(--ig-btn-primary-bg);
        color: var(--ig-btn-primary-fg);
        border-color: transparent;
    }

    .filters-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        padding: 10px 0;
        border-bottom: 1px solid var(--ig-border);
        margin-bottom: 12px;
    }
    .filters-bar select, .filters-bar input[type="text"] {
        background: var(--ig-input-bg);
        color: var(--ig-input-fg);
        border: 1px solid var(--ig-input-border);
        border-radius: 5px;
        padding: 4px 8px;
        font-size: 12px;
    }
    .filters-bar input[type="text"] { width: 112px; }
    .toggle-label {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 12px;
        cursor: pointer;
        user-select: none;
    }
    .active-chips { display: flex; flex-wrap: wrap; gap: 6px; width: 100%; margin-top: 2px; }
    .filter-chip {
        font-size: 11px;
        padding: 2px 7px;
        border-radius: 999px;
        background: var(--ig-surface);
        border: 1px solid var(--ig-accent);
        color: var(--ig-accent);
    }

    .warning-banner {
        margin-bottom: 12px;
        padding: 8px 12px;
        border: 1px solid var(--ig-working-tree);
        border-radius: 6px;
        background: var(--ig-surface);
        color: var(--ig-working-tree);
        font-size: 12px;
    }

    .lane-legend {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
        margin-bottom: 8px;
        font-size: 11.5px;
        color: var(--ig-muted);
    }
    .lane-legend-item { display: inline-flex; align-items: center; gap: 5px; }
    .lane-dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }

    .timeline-grid {
        display: grid;
        gap: 8px;
        align-items: start;
    }
    .svg-column { line-height: 0; }
    .ig-svg { display: block; }
    .cards-column { display: flex; flex-direction: column; }

    .stage-card {
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 4px;
        padding: 8px 12px;
        border-bottom: 1px solid var(--ig-border);
        border-left: 3px solid transparent;
        overflow: hidden;
    }
    .stage-card:hover { background: var(--ig-surface-hover); }
    .stage-card.kind-working-tree { border-left-color: var(--ig-working-tree); }
    .stage-card.stage-local, .stage-card.stage-branch { border-left-color: var(--ig-pending); }
    .stage-card.kind-milestone-marker {
        border-left-color: var(--ig-milestone);
        background: var(--ig-surface);
    }
    .stage-card.kind-merge { border-left-color: var(--ig-merge); }
    .stage-card.is-retro { border-left-color: var(--ig-retro); }

    .card-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        min-width: 0;
    }
    .card-heading {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        overflow: hidden;
    }
    .card-title {
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .milestone-title { color: var(--ig-milestone); }
    .card-badges { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
    .card-subline {
        font-size: 12px;
        color: var(--ig-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
    }
    .card-meta {
        display: flex;
        align-items: center;
        gap: 5px;
        overflow: hidden;
    }
    .stage-pill {
        font-size: 10.5px;
        font-weight: 600;
        padding: 1px 7px;
        border-radius: 999px;
        border: 1px solid var(--ig-border);
        white-space: nowrap;
    }
    .stage-pill.is-in-work { color: var(--ig-working-tree); border-color: var(--ig-working-tree); }
    .stage-pill.is-local, .stage-pill.is-branch { color: var(--ig-pending); border-color: var(--ig-pending); }
    .stage-pill.is-published { color: var(--ig-lane-0); border-color: var(--ig-lane-0); }
    .stage-pill.is-retro { color: var(--ig-retro); border-color: var(--ig-retro); }

    .meta-chip {
        font-size: 10.5px;
        padding: 0 6px;
        border-radius: 4px;
        background: var(--ig-surface);
        border: 1px solid var(--ig-border);
        color: var(--ig-muted);
        white-space: nowrap;
    }
    .sha-chip {
        font-family: var(--vscode-editor-font-family, ui-monospace, monospace);
        font-size: 10.5px;
        color: var(--ig-muted);
        margin-left: auto;
    }
    .issue-ref {
        background: transparent;
        border: 0;
        padding: 0;
        color: var(--ig-accent);
        font: inherit;
        font-weight: 600;
        cursor: pointer;
    }
    .issue-ref:hover { text-decoration: underline; }
    .card-issue-btn { flex-shrink: 0; }

    .empty-state {
        padding: 28px 20px;
        border: 1px dashed var(--ig-border);
        border-radius: 8px;
        text-align: center;
        background: var(--ig-surface);
    }
    .empty-state.is-error { border-color: var(--ig-lane-5); }
    .empty-title { margin: 0 0 6px; font-weight: 600; font-size: 14px; }
    .empty-desc { margin: 0 0 12px; color: var(--ig-muted); }

    .panel-footer {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-top: 14px;
        padding-top: 10px;
        border-top: 1px solid var(--ig-border);
    }
    .footer-info { font-size: 12px; color: var(--ig-muted); }

    .compare-section {
        margin-top: 18px;
        padding: 14px;
        border: 1px solid var(--ig-border);
        border-radius: 8px;
        background: var(--ig-surface);
    }
    .compare-header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding-bottom: 10px;
        border-bottom: 1px solid var(--ig-border);
    }
    .compare-title { margin: 0; font-size: 14px; font-weight: 600; }
    .compare-controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
    }
    .compare-field {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 12px;
        color: var(--ig-muted);
    }
    .compare-field select {
        max-width: 240px;
        background: var(--ig-input-bg);
        color: var(--ig-input-fg);
        border: 1px solid var(--ig-input-border);
        border-radius: 5px;
        padding: 4px 8px;
        font-size: 12px;
    }
    .compare-summary {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin: 10px 0;
    }
    .compare-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
        gap: 14px;
        margin-top: 6px;
    }
    .compare-subtitle {
        margin: 0 0 8px;
        font-size: 12px;
        font-weight: 600;
        color: var(--ig-muted);
        text-transform: uppercase;
        letter-spacing: 0.03em;
    }
    .compare-group {
        margin-bottom: 10px;
        padding: 8px 10px;
        border: 1px solid var(--ig-border);
        border-radius: 6px;
        background: var(--ig-bg);
    }
    .compare-group-header {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        font-size: 12.5px;
        font-weight: 600;
    }
    .compare-group-title { min-width: 0; }
    .compare-group-count {
        margin-left: auto;
        font-size: 11px;
        font-weight: 500;
        color: var(--ig-muted);
    }
    .compare-commit-list, .compare-file-list {
        list-style: none;
        margin: 6px 0 0;
        padding: 0;
    }
    .compare-commit {
        display: flex;
        align-items: baseline;
        gap: 6px;
        padding: 2px 0;
        font-size: 12px;
        color: var(--ig-muted);
    }
    .compare-commit .sha-chip { margin-left: 0; flex-shrink: 0; }
    .compare-commit-subject { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .compare-file-btn {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        text-align: left;
        background: var(--ig-bg);
        color: var(--ig-fg);
        border: 1px solid var(--ig-border);
        border-radius: 5px;
        padding: 5px 8px;
        margin-bottom: 5px;
        cursor: pointer;
        font-size: 12px;
    }
    .compare-file-btn:hover { background: var(--ig-surface-hover); border-color: var(--ig-accent); }
    .compare-file-path {
        flex: 1 1 auto;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-family: var(--vscode-editor-font-family, ui-monospace, monospace);
        font-size: 11.5px;
    }
    .compare-file-stats { display: inline-flex; gap: 6px; flex-shrink: 0; font-size: 11.5px; font-weight: 600; }
    .diff-status {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 18px;
        border-radius: 4px;
        font-size: 10.5px;
        font-weight: 700;
        border: 1px solid var(--ig-border);
        flex-shrink: 0;
    }
    .diff-status-a { color: var(--ig-lane-0); border-color: var(--ig-lane-0); }
    .diff-status-m { color: var(--ig-lane-4); border-color: var(--ig-lane-4); }
    .diff-status-d { color: var(--ig-lane-5); border-color: var(--ig-lane-5); }
    .diff-status-r { color: var(--ig-lane-1); border-color: var(--ig-lane-1); }
    .diff-stat-add { color: var(--ig-lane-0); }
    .diff-stat-del { color: var(--ig-lane-5); }
    .diff-stat-bin { color: var(--ig-muted); font-style: italic; }
    .compare-state {
        padding: 14px 8px 4px;
        font-size: 12px;
        color: var(--ig-muted);
    }
    .compare-state.is-error { color: var(--ig-lane-5); }
    .compare-muted { margin: 0; font-size: 12px; color: var(--ig-muted); }
</style>
</head>
<body>
<div class="panel-wrap" data-initial-filter="${initFilterJson}">
    <header class="panel-header">
        <div>
            <h1 class="panel-title">Línea de Integración</h1>
            <div class="header-stats">${headerStatsHtml}</div>
        </div>
        <div>
            <button type="button" class="btn" data-action="refresh">Refrescar</button>
        </div>
    </header>

    <section class="filters-bar" aria-label="Filtros de Línea de Integración">
        <select id="milestoneFilter" aria-label="Filtrar por Milestone">${milestoneSelectHtml}</select>
        <input id="issueFilter" type="text" inputmode="numeric" placeholder="Ticket #N" value="${normFilter.issueNumber !== null ? `#${normFilter.issueNumber}` : ''}" aria-label="Filtrar por número de ticket" />
        <label class="toggle-label">
            <input id="pendingFilter" type="checkbox"${normFilter.onlyPending ? ' checked' : ''} />
            <span>Solo pendientes de /ship</span>
        </label>
        <button type="button" class="btn" data-action="clearFilters">Limpiar</button>
        ${activeChips.length > 0 ? `<div class="active-chips">${activeChips.join('')}</div>` : ''}
    </section>

    ${staleBannerHtml}
    <main>${bodyContentHtml}</main>
    ${compareSectionHtml}
    ${footerHtml}
</div>

<script nonce="${escapeHtml(safeNonce)}">
    const vscode = acquireVsCodeApi();
    const milestoneSelect = document.getElementById('milestoneFilter');
    const issueInput = document.getElementById('issueFilter');
    const pendingCheck = document.getElementById('pendingFilter');
    const compareRefASelect = document.getElementById('compareRefA');
    const compareRefBSelect = document.getElementById('compareRefB');

    function emitFilter() {
        const rawIssue = issueInput ? issueInput.value.trim().replace(/^#/, '') : '';
        const parsed = /^\\d+$/.test(rawIssue) ? Number.parseInt(rawIssue, 10) : null;
        vscode.postMessage({
            action: 'filterChange',
            filter: {
                milestone: milestoneSelect ? milestoneSelect.value : '',
                issueNumber: parsed && parsed > 0 ? parsed : null,
                onlyPending: Boolean(pendingCheck && pendingCheck.checked),
            },
        });
    }

    function emitCompare(action) {
        vscode.postMessage({
            action: action || 'compare',
            refA: compareRefASelect ? compareRefASelect.value : '',
            refB: compareRefBSelect ? compareRefBSelect.value : '',
        });
    }

    if (milestoneSelect) milestoneSelect.addEventListener('change', emitFilter);
    if (pendingCheck) pendingCheck.addEventListener('change', emitFilter);
    if (compareRefASelect) compareRefASelect.addEventListener('change', () => emitCompare('compare'));
    if (compareRefBSelect) compareRefBSelect.addEventListener('change', () => emitCompare('compare'));
    if (issueInput) {
        issueInput.addEventListener('change', emitFilter);
        issueInput.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') {
                ev.preventDefault();
                emitFilter();
            }
        });
    }

    document.addEventListener('click', (ev) => {
        const target = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
        if (!target) return;
        const action = target.dataset.action;
        if (action === 'openIssue') {
            const num = Number(target.dataset.number);
            if (Number.isInteger(num) && num > 0) {
                vscode.postMessage({ action: 'openIssue', number: num });
            }
        } else if (action === 'loadMore') {
            vscode.postMessage({ action: 'loadMore' });
        } else if (action === 'refresh') {
            vscode.postMessage({ action: 'refresh' });
        } else if (action === 'compare') {
            emitCompare('compare');
        } else if (action === 'swapCompare') {
            emitCompare('swapCompare');
        } else if (action === 'openDiff') {
            vscode.postMessage({
                action: 'openDiff',
                filePath: target.dataset.path || '',
                status: target.dataset.status || 'M',
                refA: target.dataset.refA || '',
                refB: target.dataset.refB || '',
                useWorkingTree: target.dataset.useWt === 'true',
            });
        } else if (action === 'clearFilters') {
            vscode.postMessage({
                action: 'filterChange',
                filter: { milestone: '', issueNumber: null, onlyPending: false },
            });
        }
    });
</script>
</body>
</html>`;
}

class IntegrationPanelManager {
    constructor(handlers, vscodeApi) {
        this.handlers = handlers || {};
        this._vscodeApi = vscodeApi || null;
        this.panel = null;
    }

    _getVscode() {
        if (!this._vscodeApi) {
            this._vscodeApi = require('vscode');
        }
        return this._vscodeApi;
    }

    async show({ filter } = {}) {
        if (filter && typeof this.handlers.setFilter === 'function') {
            this.handlers.setFilter(normalizeFilter(filter));
        }

        const vscode = this._getVscode();
        if (!this.panel) {
            this.panel = vscode.window.createWebviewPanel(
                'roadmap.integrationPanel',
                'Línea de Integración',
                vscode.ViewColumn.Beside,
                { enableScripts: true, retainContextWhenHidden: true }
            );
            this.panel.onDidDispose(() => {
                this.panel = null;
            });
            this.panel.webview.onDidReceiveMessage(async (msg) => {
                if (typeof this.handlers.onMessage === 'function') {
                    await this.handlers.onMessage(msg);
                }
            });
        } else {
            this.panel.reveal(vscode.ViewColumn.Beside);
        }

        this.refresh();
    }

    refresh() {
        if (!this.panel) return;
        const state = typeof this.handlers.getState === 'function'
            ? (this.handlers.getState() || {})
            : {};
        this.panel.webview.html = buildIntegrationPanelHtml({
            integrationModel: state.integrationModel || null,
            filter: state.integrationFilter || {},
            state,
            nonce: generateNonce(),
        });
    }

    dispose() {
        if (this.panel) {
            this.panel.dispose();
            this.panel = null;
        }
    }
}

module.exports = {
    filterIntegrationStages,
    buildIntegrationPanelHtml,
    IntegrationPanelManager,
};
