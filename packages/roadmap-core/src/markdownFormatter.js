'use strict';

const { DEFAULT_CONFIG, matchesSearch } = require('./treeModel');

/**
 * Sustituye placeholders ({number}, {title}, {url}) en una plantilla de comando.
 */
function applyCommandTemplate(template, issue = {}, fallback = DEFAULT_CONFIG.implementCommandTemplate) {
    const raw = (typeof template === 'string' && template.trim().length > 0)
        ? template.trim()
        : (fallback || DEFAULT_CONFIG.implementCommandTemplate);
    const num = issue && issue.number !== undefined && issue.number !== null ? String(issue.number) : '';
    return raw
        .replaceAll('{number}', num)
        .replaceAll('{title}', String((issue && issue.title) || ''))
        .replaceAll('{url}', String((issue && issue.url) || ''));
}

function pluralize(count, singular, plural) {
    return `${count} ${count === 1 ? singular : plural}`;
}

function escapeTableCell(value) {
    return String(value ?? '').replace(/\r?\n/g, ' ').replaceAll('|', '\\|').trim();
}

function milestoneTitleOf(issue) {
    return issue && issue.milestone ? issue.milestone.title : '';
}

function formatBlocking(openBlocking) {
    if (!openBlocking || openBlocking.length === 0) return '';
    return `desbloquea ${openBlocking.map((b) => `#${b.number}`).join(', ')}`;
}

function formatChecklistProgress(meta) {
    return meta.checklistTotal > 0 ? `${meta.checklistDone}/${meta.checklistTotal} tareas` : '';
}

function formatIssueLine(issue, details) {
    const filtered = details.filter(Boolean);
    const suffix = filtered.length > 0 ? ` — ${filtered.join(' · ')}` : '';
    return `- **#${issue.number}** ${issue.title}${suffix}`;
}

function formatReviewNoteDetail(meta) {
    if (meta.checklistTotal > 0) {
        return `${pluralize(meta.checklistPending, 'pendiente', 'pendientes')} (${meta.checklistDone}/${meta.checklistTotal})`;
    }
    return 'sin notas en checklist';
}

function formatSuggestedCommand(template, fallback, item, detailSuffix = '') {
    const cmd = applyCommandTemplate(template, item.issue, fallback);
    return `- \`${cmd}\` — ${item.issue.title}${detailSuffix}`;
}

function collectClosedIssues(model, searchText) {
    if (!model || !(model.issueMap instanceof Map)) {
        return [];
    }
    const metaMap = model.metaMap instanceof Map ? model.metaMap : new Map();
    const closed = [];

    for (const issue of model.issueMap.values()) {
        if (!issue || issue.state === 'OPEN') continue;
        const meta = metaMap.get(issue.number);
        if (meta && meta.isReviewNotes) continue;
        if (!matchesSearch(issue, searchText)) continue;
        closed.push({ issue, meta: meta || { category: 'closed' } });
    }

    closed.sort((a, b) => a.issue.number - b.issue.number);
    return closed;
}

function buildSummaryLine(summary) {
    const parts = [
        `${pluralize(summary.open, 'abierto', 'abiertos')} (${summary.closed}/${summary.total} cerrados)`,
        pluralize(summary.frontierCount, 'listo', 'listos'),
        `${summary.inProgressCount} en progreso`,
        pluralize(summary.humanGatesCount, 'puerta humana', 'puertas humanas'),
    ];
    if (summary.triageCount > 0) {
        parts.push(`${summary.triageCount} por clasificar`);
    }
    parts.push(pluralize(summary.reviewNotesPendingCount, 'nota pendiente', 'notas pendientes'));
    return `**Resumen:** ${parts.join(' · ')}`;
}

function buildSuggestedCommands(frontier, humanGates, reviewNotes, triage, summary, options) {
    const suggestions = [];

    for (const item of frontier.slice(0, 5)) {
        suggestions.push(
            formatSuggestedCommand(options.implementCommandTemplate, DEFAULT_CONFIG.implementCommandTemplate, item)
        );
    }

    for (const item of humanGates.slice(0, 3)) {
        const unblocks = formatBlocking(item.meta.openBlocking);
        const suffix = unblocks ? ` (${unblocks})` : '';
        suggestions.push(
            formatSuggestedCommand(options.grillCommandTemplate, DEFAULT_CONFIG.grillCommandTemplate, item, suffix)
        );
    }

    const traysWithPending = reviewNotes.filter((item) => item.meta.checklistPending > 0);
    const pendingCount = traysWithPending.length > 0
        ? traysWithPending.reduce((sum, item) => sum + item.meta.checklistPending, 0)
        : (summary.reviewNotesPendingCount || 0);

    if (pendingCount > 0) {
        const cmd = applyCommandTemplate(
            options.notesToTicketsCommandTemplate,
            traysWithPending[0] ? traysWithPending[0].issue : {},
            DEFAULT_CONFIG.notesToTicketsCommandTemplate
        );
        const trayRefs = traysWithPending.map((item) => `#${item.issue.number}`).join(', ');
        const refSuffix = trayRefs ? ` (${trayRefs})` : '';
        suggestions.push(
            `- \`${cmd}\` — procesar ${pluralize(pendingCount, 'nota pendiente', 'notas pendientes')}${refSuffix}`
        );
    }

    for (const item of triage.slice(0, 3)) {
        suggestions.push(
            formatSuggestedCommand(options.triageCommandTemplate, DEFAULT_CONFIG.triageCommandTemplate, item)
        );
    }

    return suggestions;
}

/**
 * Formatea un modelo de roadmap en Markdown compacto y determinista de solo lectura.
 */
function formatRoadmapMarkdown(model, rawOptions = {}) {
    const options = { ...DEFAULT_CONFIG, ...rawOptions };
    const repoName = (model && model.repository && model.repository.nameWithOwner) || '(repositorio)';
    const summary = (model && model.summary) || {
        total: 0,
        open: 0,
        closed: 0,
        frontierCount: 0,
        inProgressCount: 0,
        humanGatesCount: 0,
        triageCount: 0,
        reviewNotesCount: 0,
        reviewNotesPendingCount: 0,
    };

    const groupsById = new Map(
        (model && Array.isArray(model.frontierGroups) ? model.frontierGroups : []).map((g) => [g.id, g.items || []])
    );
    const frontier = groupsById.get('frontier') || [];
    const inProgress = groupsById.get('in-progress') || [];
    const humanGates = groupsById.get('human-gate') || [];
    const triage = groupsById.get('needs-triage') || [];
    const reviewNotes = groupsById.get('review-notes') || [];
    const milestones = (model && Array.isArray(model.milestoneNodes)) ? model.milestoneNodes : [];

    const lines = [];
    lines.push(`# Roadmap · ${repoName}`);
    lines.push('');
    lines.push(buildSummaryLine(summary));
    if (options.searchText && String(options.searchText).trim()) {
        lines.push(`**Filtro:** \`${String(options.searchText).trim()}\``);
    }

    lines.push('');
    lines.push('## Frontera Activa');
    if (frontier.length === 0) {
        lines.push('- _(Sin tickets listos en la Frontera Activa)_');
    } else {
        for (const { issue, meta } of frontier) {
            const readyTag = meta.isReadyForAgent && options.readyForAgentLabel
                ? `\`${options.readyForAgentLabel}\``
                : '';
            lines.push(formatIssueLine(issue, [
                milestoneTitleOf(issue),
                readyTag,
                formatChecklistProgress(meta),
                formatBlocking(meta.openBlocking),
            ]));
        }
    }

    lines.push('');
    lines.push('## En Progreso');
    if (inProgress.length === 0) {
        lines.push('- _(Ninguno)_');
    } else {
        for (const { issue, meta } of inProgress) {
            lines.push(formatIssueLine(issue, [
                milestoneTitleOf(issue),
                formatChecklistProgress(meta),
                formatBlocking(meta.openBlocking),
            ]));
        }
    }

    lines.push('');
    lines.push('## Puertas Humanas');
    if (humanGates.length === 0) {
        lines.push('- _(Ninguna)_');
    } else {
        for (const { issue, meta } of humanGates) {
            lines.push(formatIssueLine(issue, [
                formatBlocking(meta.openBlocking),
                milestoneTitleOf(issue),
                formatChecklistProgress(meta),
            ]));
        }
    }

    if (triage.length > 0) {
        lines.push('');
        lines.push('## Por Clasificar (Triage)');
        const triageSet = new Set(options.triageLabels || []);
        for (const { issue, meta } of triage) {
            const matchedLabels = (meta.labels || [])
                .filter((lbl) => triageSet.has(lbl))
                .map((lbl) => `\`${lbl}\``)
                .join(', ');
            lines.push(formatIssueLine(issue, [milestoneTitleOf(issue), matchedLabels]));
        }
    }

    lines.push('');
    lines.push('## Bandejas de Notas');
    if (reviewNotes.length === 0) {
        lines.push('- _(Ninguna)_');
    } else {
        for (const { issue, meta } of reviewNotes) {
            lines.push(formatIssueLine(issue, [formatReviewNoteDetail(meta)]));
        }
    }

    if (options.showClosed) {
        const closedIssues = collectClosedIssues(model, options.searchText);
        lines.push('');
        lines.push('## Cerrados');
        if (closedIssues.length === 0) {
            lines.push('- _(Ninguno)_');
        } else {
            for (const { issue, meta } of closedIssues) {
                const stateLabel = meta.category === 'closed-not-planned'
                    ? 'Cerrado (no planeado)'
                    : 'Completado';
                lines.push(formatIssueLine(issue, [milestoneTitleOf(issue), stateLabel]));
            }
        }
    }

    lines.push('');
    lines.push('## Progreso por Milestone');
    if (milestones.length === 0) {
        lines.push('- _(Sin milestones activos)_');
    } else {
        lines.push('| Milestone | Avance | Listos | Bloqueados |');
        lines.push('| --- | --- | --- | --- |');
        for (const ms of milestones) {
            const title = escapeTableCell(ms.milestone ? ms.milestone.title : '');
            const progress = `${ms.closedCount}/${ms.totalCount} (${ms.percent}%)`;
            lines.push(`| ${title} | ${progress} | ${ms.frontierCount} | ${ms.blockedCount} |`);
        }
    }

    lines.push('');
    lines.push('## Próximos comandos sugeridos');
    const suggestions = buildSuggestedCommands(frontier, humanGates, reviewNotes, triage, summary, options);
    if (suggestions.length === 0) {
        lines.push('- _(Sin comandos sugeridos por ahora)_');
    } else {
        lines.push(...suggestions);
    }

    return `${lines.join('\n')}\n`;
}

function formatIntegrationWorkingTree(summary, stages) {
    const wtStage = Array.isArray(stages)
        ? stages.find((s) => s && s.stageKind === 'working-tree')
        : null;
    const wt = wtStage && wtStage.workingTree ? wtStage.workingTree : null;
    const count = summary.workingTreeCount || (wt && wt.totalCount) || 0;

    const lines = ['### Working tree'];
    const baseText = pluralize(count, 'archivo modificado', 'archivos modificados');
    if (wt) {
        const parts = [];
        if (Array.isArray(wt.staged) && wt.staged.length > 0) {
            parts.push(`${wt.staged.length} staged`);
        }
        if (Array.isArray(wt.unstaged) && wt.unstaged.length > 0) {
            parts.push(`${wt.unstaged.length} unstaged`);
        }
        if (Array.isArray(wt.untracked) && wt.untracked.length > 0) {
            parts.push(`${wt.untracked.length} untracked`);
        }
        lines.push(parts.length > 0 ? `- ${baseText} (${parts.join(', ')})` : `- ${baseText}`);
    } else {
        lines.push(`- ${baseText}`);
    }
    return lines;
}

function formatIntegrationPendingTickets(summary) {
    const lines = ['### Pendientes de /ship'];
    const pendingTickets = Array.isArray(summary.pendingShipTickets) ? summary.pendingShipTickets : [];
    const pendingCommitCount = summary.pendingCommitCount || 0;

    if (pendingTickets.length === 0) {
        if (pendingCommitCount > 0) {
            lines.push(`- _(Ninguno)_ · ${pluralize(pendingCommitCount, 'commit sin #N', 'commits sin #N')}`);
        } else {
            lines.push('- _(Ninguno)_');
        }
        return lines;
    }

    for (const ticket of pendingTickets) {
        const details = [];
        if (ticket.milestone && ticket.milestone.title) {
            details.push(ticket.milestone.title);
        }
        if (ticket.branchName) {
            details.push(`\`${ticket.branchName}\``);
        }
        details.push(pluralize(ticket.commitCount || 0, 'commit', 'commits'));
        const titlePart = ticket.title ? ` ${ticket.title}` : '';
        lines.push(`- **#${ticket.issueNumber}**${titlePart} — ${details.join(' · ')}`);
    }

    return lines;
}

function formatIntegrationRecent(summary) {
    const lines = ['### Últimos hitos integrados'];
    const recent = Array.isArray(summary.recentIntegrated) ? summary.recentIntegrated : [];
    if (recent.length === 0) {
        lines.push('- _(Ninguno)_');
        return lines;
    }

    for (const item of recent) {
        const shortSha = item.headSha ? `\`${String(item.headSha).slice(0, 7)}\`` : '';
        if (item.stageKind === 'milestone-marker') {
            const stateSuffix = item.milestone && item.milestone.state === 'CLOSED' ? ' — Cerrado' : '';
            lines.push(`- **${item.label}**${stateSuffix}`);
            continue;
        }

        const details = [];
        if (item.milestone && item.milestone.title) {
            details.push(item.milestone.title);
        }
        if (item.commitCount > 0) {
            details.push(pluralize(item.commitCount, 'commit', 'commits'));
        }
        if (shortSha) {
            details.push(shortSha);
        }
        const suffix = details.length > 0 ? ` — ${details.join(' · ')}` : '';
        if (item.issueNumber !== null && item.issueNumber !== undefined) {
            const titlePart = item.title ? ` ${item.title}` : '';
            lines.push(`- **#${item.issueNumber}**${titlePart}${suffix}`);
        } else {
            lines.push(`- ${item.label}${suffix}`);
        }
    }

    return lines;
}

/**
 * Formatea el modelo de la Línea de Integración en Markdown compacto y determinista.
 */
function formatIntegrationMarkdown(integrationModel, options = {}) {
    const lines = ['## Línea de Integración'];

    if (options && options.error) {
        const message = options.error instanceof Error ? options.error.message : String(options.error);
        lines.push(`- _Aviso: no se pudo leer el estado de Git (${message})_`);
        return `${lines.join('\n')}\n`;
    }

    const summary = integrationModel && integrationModel.summary ? integrationModel.summary : null;
    const isMissingRepo = options.isGitRepo === false
        || !summary
        || (!summary.currentBranch && !summary.baseBranch && !summary.baseRef && !summary.dirty && !summary.totalCommits);

    if (isMissingRepo) {
        lines.push('- _(El directorio actual no es un repositorio Git o no tiene estado legible)_');
        return `${lines.join('\n')}\n`;
    }

    const branchLabel = `\`${summary.currentBranch || 'HEAD'}\``;
    const baseTarget = summary.baseRef || summary.baseBranch;
    const baseLabel = baseTarget
        ? `\`${baseTarget}\`${summary.hasRemoteBase ? '' : ' (base local)'}`
        : 'sin rama base';
    const metaParts = [
        `${branchLabel} vs ${baseLabel}`,
        `${summary.aheadCount || 0} adelante`,
        `${summary.behindCount || 0} atrás`,
    ];
    if (summary.truncated) {
        metaParts.push(`ventana: últimos ${summary.maxCommits || 100} commits`);
    }

    lines.push('');
    lines.push(`**Rama:** ${metaParts.join(' · ')}`);

    if (summary.dirty) {
        lines.push('');
        lines.push(...formatIntegrationWorkingTree(summary, integrationModel.stages));
    }

    lines.push('');
    lines.push(...formatIntegrationPendingTickets(summary));

    lines.push('');
    lines.push(...formatIntegrationRecent(summary));

    return `${lines.join('\n')}\n`;
}

module.exports = {
    applyCommandTemplate,
    formatRoadmapMarkdown,
    formatIntegrationMarkdown,
};
