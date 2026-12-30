'use strict';

const { DEFAULT_CONFIG } = require('./treeModel');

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
        const cmd = applyCommandTemplate(
            options.implementCommandTemplate,
            item.issue,
            DEFAULT_CONFIG.implementCommandTemplate
        );
        suggestions.push(`- \`${cmd}\` — ${item.issue.title}`);
    }

    for (const item of humanGates.slice(0, 3)) {
        const cmd = applyCommandTemplate(
            options.grillCommandTemplate,
            item.issue,
            DEFAULT_CONFIG.grillCommandTemplate
        );
        const unblocks = formatBlocking(item.meta.openBlocking);
        const unblocksSuffix = unblocks ? ` (${unblocks})` : '';
        suggestions.push(`- \`${cmd}\` — ${item.issue.title}${unblocksSuffix}`);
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
        const cmd = applyCommandTemplate(
            options.triageCommandTemplate,
            item.issue,
            DEFAULT_CONFIG.triageCommandTemplate
        );
        suggestions.push(`- \`${cmd}\` — ${item.issue.title}`);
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
            const msTitle = issue.milestone ? issue.milestone.title : '';
            const readyTag = meta.isReadyForAgent && options.readyForAgentLabel
                ? `\`${options.readyForAgentLabel}\``
                : '';
            lines.push(formatIssueLine(issue, [
                msTitle,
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
            const msTitle = issue.milestone ? issue.milestone.title : '';
            lines.push(formatIssueLine(issue, [
                msTitle,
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
            const msTitle = issue.milestone ? issue.milestone.title : '';
            lines.push(formatIssueLine(issue, [
                formatBlocking(meta.openBlocking),
                msTitle,
                formatChecklistProgress(meta),
            ]));
        }
    }

    if (triage.length > 0) {
        lines.push('');
        lines.push('## Por Clasificar (Triage)');
        const triageSet = new Set(options.triageLabels || []);
        for (const { issue, meta } of triage) {
            const msTitle = issue.milestone ? issue.milestone.title : '';
            const matchedLabels = (meta.labels || [])
                .filter((lbl) => triageSet.has(lbl))
                .map((lbl) => `\`${lbl}\``)
                .join(', ');
            lines.push(formatIssueLine(issue, [msTitle, matchedLabels]));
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

module.exports = {
    applyCommandTemplate,
    formatRoadmapMarkdown,
};
