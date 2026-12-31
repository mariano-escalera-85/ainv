'use strict';

const { escapeHtml } = require('./markdownRenderer');
const { validateRef } = require('./loadRoadmapCore');

const WORKING_TREE_REF = 'working-tree';

function isSafeRef(ref) {
    try {
        validateRef(ref);
        return true;
    } catch {
        return false;
    }
}

function collectDistinctRefs(integrationModel) {
    const raw = integrationModel && Array.isArray(integrationModel.refs)
        ? integrationModel.refs
        : [];
    const seen = new Set();
    const list = [];
    for (const item of raw) {
        const ref = item && typeof item.ref === 'string' ? item.ref.trim() : '';
        if (!ref || seen.has(ref) || !isSafeRef(ref)) continue;
        seen.add(ref);
        list.push(ref);
    }
    return list;
}

function buildAllowedRefSet(integrationModel) {
    const allowed = new Set(collectDistinctRefs(integrationModel));
    const stages = integrationModel && Array.isArray(integrationModel.stages)
        ? integrationModel.stages
        : [];
    for (const stage of stages) {
        if (!stage) continue;
        if (typeof stage.headSha === 'string' && isSafeRef(stage.headSha)) {
            allowed.add(stage.headSha.trim());
        }
        if (typeof stage.baseSha === 'string' && isSafeRef(stage.baseSha)) {
            allowed.add(stage.baseSha.trim());
        }
    }
    const summary = integrationModel && integrationModel.summary ? integrationModel.summary : null;
    if (summary) {
        if (summary.baseRef && isSafeRef(summary.baseRef)) {
            allowed.add(summary.baseRef);
        }
        if ((summary.totalCommits || 0) > 0) {
            allowed.add('HEAD');
        }
        if (summary.dirty) {
            allowed.add(WORKING_TREE_REF);
        }
    }
    return allowed;
}

function findLatestStageComparePair(integrationModel) {
    const stages = integrationModel && Array.isArray(integrationModel.stages)
        ? integrationModel.stages
        : [];
    for (const stage of stages) {
        if (!stage || stage.stageKind === 'working-tree' || stage.stageKind === 'milestone-marker') {
            continue;
        }
        const headSha = typeof stage.headSha === 'string' ? stage.headSha.trim() : '';
        let baseSha = typeof stage.baseSha === 'string' ? stage.baseSha.trim() : '';
        if (!baseSha && Array.isArray(stage.commits) && stage.commits.length > 0) {
            const oldest = stage.commits[stage.commits.length - 1];
            if (oldest && Array.isArray(oldest.parents) && oldest.parents[0]) {
                baseSha = String(oldest.parents[0]).trim();
            }
        }
        if (headSha && baseSha && headSha !== baseSha && isSafeRef(baseSha) && isSafeRef(headSha)) {
            return {
                refA: baseSha,
                refB: headSha,
                useWorkingTree: false,
            };
        }
    }
    return null;
}

function resolveDefaultComparePair(integrationModel) {
    if (!integrationModel || typeof integrationModel !== 'object') {
        return null;
    }

    const summary = integrationModel.summary && typeof integrationModel.summary === 'object'
        ? integrationModel.summary
        : {};
    const distinctRefs = collectDistinctRefs(integrationModel);
    const hasHead = distinctRefs.includes('HEAD') || (summary.totalCommits || 0) > 0;

    if ((summary.aheadCount || 0) > 0 && summary.baseRef && isSafeRef(summary.baseRef)) {
        return {
            refA: summary.baseRef,
            refB: 'HEAD',
            useWorkingTree: false,
        };
    }

    if (summary.dirty && (summary.aheadCount || 0) === 0 && hasHead) {
        return {
            refA: 'HEAD',
            refB: WORKING_TREE_REF,
            useWorkingTree: true,
        };
    }

    if ((summary.aheadCount || 0) === 0 && !summary.dirty) {
        const stagePair = findLatestStageComparePair(integrationModel);
        if (stagePair) {
            return stagePair;
        }
    }

    if (distinctRefs.length >= 2) {
        const newer = distinctRefs[0];
        const older = distinctRefs[1];
        if (newer === WORKING_TREE_REF) {
            return {
                refA: older,
                refB: WORKING_TREE_REF,
                useWorkingTree: true,
            };
        }
        if (older === WORKING_TREE_REF) {
            return {
                refA: newer,
                refB: WORKING_TREE_REF,
                useWorkingTree: true,
            };
        }
        return {
            refA: older,
            refB: newer,
            useWorkingTree: false,
        };
    }

    return null;
}

function resolveCompareRequest(integrationModel, { refA, refB } = {}) {
    const cleanA = typeof refA === 'string' ? refA.trim() : '';
    const cleanB = typeof refB === 'string' ? refB.trim() : '';

    if (!cleanA || !cleanB) {
        return {
            ok: false,
            refA: cleanA,
            refB: cleanB,
            gitRefA: '',
            gitRefB: '',
            useWorkingTree: false,
            error: 'Selecciona Paso A y Paso B para comparar.',
        };
    }

    if (!isSafeRef(cleanA)) {
        return {
            ok: false,
            refA: cleanA,
            refB: cleanB,
            gitRefA: '',
            gitRefB: '',
            useWorkingTree: false,
            error: `La referencia de Paso A es inválida: "${cleanA}".`,
        };
    }

    if (!isSafeRef(cleanB)) {
        return {
            ok: false,
            refA: cleanA,
            refB: cleanB,
            gitRefA: '',
            gitRefB: '',
            useWorkingTree: false,
            error: `La referencia de Paso B es inválida: "${cleanB}".`,
        };
    }

    if (cleanA === cleanB) {
        return {
            ok: false,
            refA: cleanA,
            refB: cleanB,
            gitRefA: '',
            gitRefB: '',
            useWorkingTree: cleanB === WORKING_TREE_REF,
            error: 'Paso A y Paso B deben ser referencias distintas.',
        };
    }

    if (cleanA === WORKING_TREE_REF) {
        return {
            ok: false,
            refA: cleanA,
            refB: cleanB,
            gitRefA: '',
            gitRefB: '',
            useWorkingTree: false,
            error: 'Working tree solo puede seleccionarse como Paso B.',
        };
    }

    const allowed = buildAllowedRefSet(integrationModel);
    if (allowed.size > 0) {
        if (!allowed.has(cleanA)) {
            return {
                ok: false,
                refA: cleanA,
                refB: cleanB,
                gitRefA: '',
                gitRefB: '',
                useWorkingTree: false,
                error: `Referencia no permitida para comparar: "${cleanA}".`,
            };
        }
        if (!allowed.has(cleanB)) {
            return {
                ok: false,
                refA: cleanA,
                refB: cleanB,
                gitRefA: '',
                gitRefB: '',
                useWorkingTree: false,
                error: `Referencia no permitida para comparar: "${cleanB}".`,
            };
        }
    }

    const useWorkingTree = cleanB === WORKING_TREE_REF;
    return {
        ok: true,
        refA: cleanA,
        refB: cleanB,
        gitRefA: cleanA,
        gitRefB: useWorkingTree ? 'HEAD' : cleanB,
        useWorkingTree,
        error: null,
    };
}

function buildRefOptions(refs, selectedRef) {
    const list = Array.isArray(refs) ? refs : [];
    const options = ['<option value="">Seleccionar…</option>'];
    const seen = new Set();
    for (const item of list) {
        const ref = item && typeof item.ref === 'string' ? item.ref : '';
        if (!ref || seen.has(ref)) continue;
        seen.add(ref);
        const label = item.label ? String(item.label) : ref;
        const selected = ref === selectedRef ? ' selected' : '';
        options.push(`<option value="${escapeHtml(ref)}"${selected}>${escapeHtml(label)}</option>`);
    }
    if (selectedRef && !seen.has(selectedRef)) {
        options.push(`<option value="${escapeHtml(selectedRef)}" selected>${escapeHtml(selectedRef)}</option>`);
    }
    return options.join('');
}

function renderCompareGroup(group) {
    const safeGroup = group || {};
    const commits = Array.isArray(safeGroup.commits) ? safeGroup.commits : [];
    let headingHtml = '';

    if (safeGroup.kind === 'ticket' && safeGroup.issueNumber !== null && safeGroup.issueNumber !== undefined) {
        const rawTitle = safeGroup.issue && safeGroup.issue.title
            ? safeGroup.issue.title
            : String(safeGroup.label || '').replace(/^#\d+\s*/, '');
        headingHtml = `<button type="button" class="issue-ref" data-action="openIssue" data-number="${escapeHtml(safeGroup.issueNumber)}">#${escapeHtml(safeGroup.issueNumber)}</button>`
            + (rawTitle ? ` <span class="compare-group-title">${escapeHtml(rawTitle)}</span>` : '');
    } else {
        const retroPill = safeGroup.isRetro ? ' <span class="stage-pill is-retro">Retro</span>' : '';
        headingHtml = `<span class="compare-group-title">${escapeHtml(safeGroup.label || 'Mantenimiento / Retro')}</span>${retroPill}`;
    }

    const commitRows = commits.map((c) => {
        const shortSha = c.shortSha || (c.sha ? String(c.sha).slice(0, 7) : '');
        return `<li class="compare-commit">`
            + `<code class="sha-chip">${escapeHtml(shortSha)}</code>`
            + `<span class="compare-commit-subject">${escapeHtml(c.subject || '')}</span>`
            + `</li>`;
    }).join('');

    return `<div class="compare-group">`
        + `<div class="compare-group-header">${headingHtml}<span class="compare-group-count">${commits.length} commit${commits.length === 1 ? '' : 's'}</span></div>`
        + (commitRows ? `<ul class="compare-commit-list">${commitRows}</ul>` : '')
        + `</div>`;
}

function renderCompareFileRow(file, { refA, refB, useWorkingTree }) {
    const status = String((file && file.status) || 'M').toUpperCase();
    const filePath = String((file && file.path) || '');
    const isBinary = Boolean(file && file.isBinary);
    const additions = Number(file && file.additions) || 0;
    const deletions = Number(file && file.deletions) || 0;

    const statHtml = isBinary
        ? '<span class="diff-stat-bin">bin</span>'
        : `<span class="diff-stat-add">+${additions}</span><span class="diff-stat-del">-${deletions}</span>`;

    return `<li>`
        + `<button type="button" class="compare-file-btn" data-action="openDiff"`
        + ` data-path="${escapeHtml(filePath)}"`
        + ` data-status="${escapeHtml(status)}"`
        + ` data-ref-a="${escapeHtml(refA)}"`
        + ` data-ref-b="${escapeHtml(refB)}"`
        + ` data-use-wt="${useWorkingTree ? 'true' : 'false'}">`
        + `<span class="diff-status diff-status-${escapeHtml(status.toLowerCase())}">${escapeHtml(status)}</span>`
        + `<span class="compare-file-path">${escapeHtml(filePath)}</span>`
        + `<span class="compare-file-stats">${statHtml}</span>`
        + `</button>`
        + `</li>`;
}

function buildCompareSectionHtml({
    compareModel = null,
    refs = [],
    refA = '',
    refB = '',
    useWorkingTree = false,
    error = null,
    loading = false,
} = {}) {
    const effectiveRefA = refA || (compareModel && compareModel.refA) || '';
    const effectiveRefB = refB || (compareModel && compareModel.refB) || '';
    const effectiveUseWt = Boolean(useWorkingTree || (compareModel && compareModel.useWorkingTree) || effectiveRefB === WORKING_TREE_REF);

    const optionsA = buildRefOptions(refs, effectiveRefA);
    const optionsB = buildRefOptions(refs, effectiveRefB);

    let bodyHtml = '';
    if (loading) {
        bodyHtml = '<div class="compare-state">Comparando referencias…</div>';
    } else if (error) {
        bodyHtml = `<div class="compare-state is-error" role="alert">${escapeHtml(error)}</div>`;
    } else if (!compareModel) {
        bodyHtml = '<div class="compare-state">Selecciona Paso A y Paso B para inspeccionar commits y archivos modificados.</div>';
    } else {
        const groups = Array.isArray(compareModel.groups) ? compareModel.groups : [];
        const files = Array.isArray(compareModel.files) ? compareModel.files : [];
        const totals = compareModel.totals || { files: files.length, additions: 0, deletions: 0 };
        const fileWord = totals.files === 1 ? 'archivo' : 'archivos';

        if (groups.length === 0 && files.length === 0) {
            bodyHtml = `<div class="compare-summary">`
                + `<span class="stat-pill">${totals.files} ${fileWord}</span>`
                + `<span class="stat-pill diff-stat-add">+${totals.additions || 0}</span>`
                + `<span class="stat-pill diff-stat-del">-${totals.deletions || 0}</span>`
                + `</div>`
                + '<div class="compare-state">Sin cambios entre las referencias seleccionadas.</div>';
        } else {
            const groupsHtml = groups.length > 0
                ? `<div class="compare-column"><h3 class="compare-subtitle">Commits intermedios</h3>${groups.map(renderCompareGroup).join('')}</div>`
                : `<div class="compare-column"><h3 class="compare-subtitle">Commits intermedios</h3><p class="compare-muted">${effectiveUseWt ? 'Cambios sin commitear en el working tree.' : 'Sin commits intermedios.'}</p></div>`;

            const filesHtml = files.length > 0
                ? `<div class="compare-column"><h3 class="compare-subtitle">Archivos modificados</h3><ul class="compare-file-list">${files.map((f) => renderCompareFileRow(f, { refA: effectiveRefA, refB: effectiveRefB, useWorkingTree: effectiveUseWt })).join('')}</ul></div>`
                : '<div class="compare-column"><h3 class="compare-subtitle">Archivos modificados</h3><p class="compare-muted">Sin archivos modificados.</p></div>';

            bodyHtml = `<div class="compare-summary">`
                + `<span class="stat-pill">${totals.files} ${fileWord}</span>`
                + `<span class="stat-pill diff-stat-add">+${totals.additions || 0}</span>`
                + `<span class="stat-pill diff-stat-del">-${totals.deletions || 0}</span>`
                + `</div>`
                + `<div class="compare-grid">${groupsHtml}${filesHtml}</div>`;
        }
    }

    return `<section class="compare-section" aria-label="Comparador histórico Paso A y Paso B">`
        + `<div class="compare-header">`
        + `<h2 class="compare-title">Comparador (Paso A ↔ Paso B)</h2>`
        + `<div class="compare-controls">`
        + `<label class="compare-field"><span>Paso A</span><select id="compareRefA" aria-label="Paso A">${optionsA}</select></label>`
        + `<button type="button" class="btn" data-action="swapCompare" title="Invertir Paso A y Paso B">↔</button>`
        + `<label class="compare-field"><span>Paso B</span><select id="compareRefB" aria-label="Paso B">${optionsB}</select></label>`
        + `<button type="button" class="btn" data-action="compare">Comparar</button>`
        + `</div>`
        + `</div>`
        + bodyHtml
        + `</section>`;
}

module.exports = {
    WORKING_TREE_REF,
    isSafeRef,
    resolveDefaultComparePair,
    resolveCompareRequest,
    buildCompareSectionHtml,
};
