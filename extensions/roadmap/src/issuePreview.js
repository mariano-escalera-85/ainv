'use strict';

const { statusLabelForCategory } = require('./issuePresentation');
const { escapeHtml, renderMarkdownBody, labelStyleVars } = require('./markdownRenderer');

const ICONS = {
    open: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z"/><path d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Z"/></svg>',
    closedDone: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M11.28 6.78a.75.75 0 0 0-1.06-1.06L7.25 8.69 5.78 7.22a.75.75 0 0 0-1.06 1.06l2 2a.75.75 0 0 0 1.06 0l3.5-3.5Z"/><path d="M16 8A8 8 0 1 1 0 8a8 8 0 0 1 16 0Zm-1.5 0a6.5 6.5 0 1 0-13 0 6.5 6.5 0 0 0 13 0Z"/></svg>',
    closedSkip: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Zm9.78-2.22-5.5 5.5a.749.749 0 0 1-1.275-.326.749.749 0 0 1 .215-.734l5.5-5.5a.751.751 0 0 1 1.042.018.751.751 0 0 1 .018 1.042Z"/></svg>',
    subIssues: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M5 3.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm0 2.122a2.25 2.25 0 1 0-1.5 0v.878A2.25 2.25 0 0 0 5.75 8.5h1.5v2.128a2.251 2.251 0 1 0 1.5 0V8.5h1.5a2.25 2.25 0 0 0 2.25-2.25v-.878a2.25 2.25 0 1 0-1.5 0v.878a.75.75 0 0 1-.75.75h-4.5A.75.75 0 0 1 5 6.25v-.878Zm3.75 7.378a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm3-8.75a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Z"/></svg>',
    external: '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M3.75 2h3.5a.75.75 0 0 1 0 1.5h-3.5a.25.25 0 0 0-.25.25v8.5c0 .138.112.25.25.25h8.5a.25.25 0 0 0 .25-.25v-3.5a.75.75 0 0 1 1.5 0v3.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25v-8.5C2 2.784 2.784 2 3.75 2Zm6.854-1h4.146a.25.25 0 0 1 .25.25v4.146a.25.25 0 0 1-.427.177L13.03 4.03 9.28 7.78a.751.751 0 0 1-1.042-.018.751.751 0 0 1-.018-1.042l3.75-3.75-1.543-1.543A.25.25 0 0 1 10.604 1Z"/></svg>',
    checklist: '<svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M2.5 1.75v11.5c0 .138.112.25.25.25h3.17a.75.75 0 0 1 0 1.5H2.75A1.75 1.75 0 0 1 1 13.25V1.75C1 .784 1.784 0 2.75 0h8.5C12.216 0 13 .784 13 1.75v7.736a.75.75 0 0 1-1.5 0V1.75a.25.25 0 0 0-.25-.25h-8.5a.25.25 0 0 0-.25.25Zm13.274 9.537v-.001l-4.557 4.45a.75.75 0 0 1-1.055-.008l-1.943-1.95a.75.75 0 0 1 1.062-1.058l1.419 1.425 4.026-3.932a.75.75 0 1 1 1.048 1.074ZM4.75 4h4.5a.75.75 0 0 1 0 1.5h-4.5a.75.75 0 0 1 0-1.5ZM4 7.75A.75.75 0 0 1 4.75 7h2a.75.75 0 0 1 0 1.5h-2A.75.75 0 0 1 4 7.75Z"/></svg>',
};

function initialsFor(login) {
    const clean = String(login || 'gh').replace(/^@/, '').trim();
    if (!clean) return 'GH';
    const parts = clean.split(/[-_.\s]+/).filter(Boolean);
    if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
}

function avatarColor(login) {
    const palette = ['#238636', '#1f6feb', '#8957e5', '#bf8700', '#da3633', '#0969da', '#0e8a16'];
    let hash = 0;
    const str = String(login || '');
    for (let i = 0; i < str.length; i += 1) {
        hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
    }
    return palette[hash % palette.length];
}

function formatDate(iso) {
    if (!iso) return '';
    try {
        return new Date(iso).toLocaleDateString('es-MX', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
        });
    } catch {
        return String(iso).slice(0, 10);
    }
}

function formatDateTime(iso) {
    if (!iso) return '';
    try {
        return new Date(iso).toLocaleString('es-MX', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        });
    } catch {
        return String(iso).slice(0, 16);
    }
}

function statePillFor(issue) {
    if (issue.state === 'OPEN') {
        return `<span class="state-pill is-open">${ICONS.open}<span>Open</span></span>`;
    }
    if (issue.stateReason === 'NOT_PLANNED') {
        return `<span class="state-pill is-skip">${ICONS.closedSkip}<span>Closed</span></span>`;
    }
    return `<span class="state-pill is-closed">${ICONS.closedDone}<span>Closed</span></span>`;
}

function renderProgressBar(done, total, colorClass = '') {
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return `<div class="gh-progress ${colorClass}"><span style="width:${pct}%"></span></div>`;
}

function renderSubIssuesCard(childList) {
    if (!childList || childList.length === 0) return '';
    const done = childList.filter((c) => c.state !== 'OPEN').length;
    const total = childList.length;
    const rows = childList.map((child) => {
        const icon = child.state === 'OPEN'
            ? `<span class="si-icon is-open">${ICONS.open}</span>`
            : (child.stateReason === 'NOT_PLANNED'
                ? `<span class="si-icon is-skip">${ICONS.closedSkip}</span>`
                : `<span class="si-icon is-closed">${ICONS.closedDone}</span>`);
        return `
            <button type="button" class="sub-issue-row" data-action="openIssue" data-number="${child.number}">
                ${icon}
                <span class="si-title">${escapeHtml(child.title)}</span>
                <span class="si-num">#${child.number}</span>
            </button>`;
    }).join('');

    return `
        <section class="sub-issues-box">
            <div class="sub-issues-head">
                <div class="sub-issues-title">${ICONS.subIssues}<span>Sub-issues</span><span class="sub-count">${done}/${total}</span></div>
                ${renderProgressBar(done, total, done === total && total > 0 ? 'is-done' : '')}
            </div>
            <div class="sub-issues-list">${rows}</div>
        </section>`;
}

function renderSidebarRelationships(title, items, issueMap) {
    if (!items || items.length === 0) return '';
    const rows = items.map((ref) => {
        const num = typeof ref === 'number' ? ref : ref.number;
        const known = issueMap ? issueMap.get(num) : null;
        const state = known ? known.state : (ref.state || 'OPEN');
        const reason = known ? known.stateReason : null;
        const label = known ? known.title : (ref.title || `Issue #${num}`);
        const icon = state === 'OPEN'
            ? `<span class="si-icon is-open">${ICONS.open}</span>`
            : (reason === 'NOT_PLANNED'
                ? `<span class="si-icon is-skip">${ICONS.closedSkip}</span>`
                : `<span class="si-icon is-closed">${ICONS.closedDone}</span>`);
        return `
            <button type="button" class="rel-row" data-action="openIssue" data-number="${num}" title="${escapeHtml(label)}">
                ${icon}
                <span class="rel-num">#${num}</span>
                <span class="rel-text">${escapeHtml(label)}</span>
            </button>`;
    }).join('');

    return `
        <div class="sb-sub">
            <div class="sb-sub-label">${escapeHtml(title)}</div>
            <div class="rel-list">${rows}</div>
        </div>`;
}

function renderCommentCard({ author, createdAt, body, isAuthor = false, isOp = false, checklistMeta = null }) {
    const login = author || 'github';
    const bg = avatarColor(login);
    const taskBar = (isOp && checklistMeta && checklistMeta.total > 0)
        ? `<div class="task-summary">${ICONS.checklist}<span>${checklistMeta.done} of ${checklistMeta.total} tasks</span>${renderProgressBar(checklistMeta.done, checklistMeta.total)}</div>`
        : '';

    return `
        <div class="timeline-item">
            <div class="avatar" style="background:${bg}">${escapeHtml(initialsFor(login))}</div>
            <article class="gh-comment ${isOp ? 'is-op' : ''}">
                <header class="gh-comment-head">
                    <div class="gh-comment-meta">
                        <strong>${escapeHtml(login)}</strong>
                        <span>commented on ${escapeHtml(formatDateTime(createdAt))}</span>
                    </div>
                    <div class="gh-comment-badges">
                        ${taskBar}
                        ${isAuthor ? '<span class="role-badge">Author</span>' : ''}
                    </div>
                </header>
                <div class="gh-comment-body markdown-body">
                    ${body ? renderMarkdownBody(body) : '<p class="muted"><em>No description provided.</em></p>'}
                </div>
            </article>
        </div>`;
}

function buildPreviewHtml({ issue, meta, details, model }) {
    const issueMap = model ? model.issueMap : null;
    const parentList = issue.parentNumber ? [issue.parentNumber] : [];
    const childList = model && model.childrenMap && model.childrenMap.get(issue.number)
        ? model.childrenMap.get(issue.number)
        : [];
    const allComments = (details && Array.isArray(details.comments)) ? details.comments : [];
    const comments = allComments.slice(-30);
    const body = (details && typeof details.body === 'string') ? details.body : (issue.body || '');
    const opAuthor = (details && details.author && details.author.login) ? details.author.login : 'author';
    const opCreated = (details && details.createdAt) ? details.createdAt : issue.updatedAt;

    const labelsHtml = (issue.labels || []).map((l) => {
        const name = typeof l === 'string' ? l : l.name;
        const hex = (typeof l === 'object' && l.color) ? l.color : '6e7681';
        return `<span class="gh-label" style="${labelStyleVars(hex)}">${escapeHtml(name)}</span>`;
    }).join('');

    const assignees = (details && Array.isArray(details.assignees) && details.assignees.length > 0)
        ? details.assignees.map((a) => a.login || a)
        : (issue.assignees || []);
    const assigneesHtml = assignees.length === 0
        ? '<span class="sb-empty">No one assigned</span>'
        : assignees.map((login) => `
            <div class="assignee-row">
                <span class="mini-avatar" style="background:${avatarColor(login)}">${escapeHtml(initialsFor(login))}</span>
                <span>@${escapeHtml(login)}</span>
            </div>`).join('');

    const milestoneNode = (issue.milestone && model && Array.isArray(model.milestoneNodes))
        ? model.milestoneNodes.find((m) => m.milestone.number === issue.milestone.number)
        : null;
    const milestoneHtml = !issue.milestone
        ? '<span class="sb-empty">No milestone</span>'
        : `<div class="ms-card">
                ${milestoneNode ? renderProgressBar(milestoneNode.closedCount, milestoneNode.totalCount, milestoneNode.openCount === 0 ? 'is-done' : '') : ''}
                <div class="ms-title">${escapeHtml(issue.milestone.title)}</div>
                ${milestoneNode ? `<div class="ms-stats">${milestoneNode.percent}% complete · ${milestoneNode.closedCount}/${milestoneNode.totalCount}</div>` : ''}
           </div>`;

    const hasRelationships = parentList.length > 0
        || (meta && (meta.openBlockers.length > 0 || meta.openBlocking.length > 0));
    const relationshipsHtml = !hasRelationships
        ? '<span class="sb-empty">None yet</span>'
        : [
            renderSidebarRelationships('Parent', parentList, issueMap),
            renderSidebarRelationships('Blocked by (open)', meta ? meta.openBlockers : [], issueMap),
            renderSidebarRelationships('Blocking (open)', meta ? meta.openBlocking : [], issueMap),
        ].join('');

    const commentsHtml = comments.map((c) => {
        const login = c.author ? c.author.login : 'github';
        return renderCommentCard({
            author: login,
            createdAt: c.createdAt,
            body: c.body || '',
            isAuthor: login === opAuthor,
            isOp: false,
        });
    }).join('\n');

    const isOpen = issue.state === 'OPEN';
    const stateActionBtn = isOpen
        ? `<button type="button" class="gh-btn" data-action="closeIssue">${ICONS.closedDone}<span>Close issue</span></button>`
        : `<button type="button" class="gh-btn" data-action="reopenIssue">${ICONS.open}<span>Reopen issue</span></button>`;

    const checklistMeta = meta && meta.checklistTotal > 0
        ? { done: meta.checklistDone, total: meta.checklistTotal }
        : null;

    const categoryBadge = meta
        ? `<span class="roadmap-pill cat-${escapeHtml(meta.category)}">${escapeHtml(statusLabelForCategory(meta.category))}</span>`
        : '';

    return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
    :root {
        --gh-bg: #0d1117;
        --gh-canvas-subtle: #161b22;
        --gh-border: #30363d;
        --gh-border-muted: #21262d;
        --gh-fg: #e6edf3;
        --gh-fg-muted: #8b949e;
        --gh-accent: #58a6ff;
        --gh-open: #238636;
        --gh-open-fg: #3fb950;
        --gh-closed: #8957e5;
        --gh-closed-fg: #a371f7;
        --gh-skip: #6e7681;
        --gh-op-head: rgba(56, 139, 253, 0.12);
        --gh-op-border: rgba(56, 139, 253, 0.38);
        --gh-btn-bg: #21262d;
        --gh-btn-border: #363b42;
        --gh-btn-hover: #30363d;
        --gh-code-bg: rgba(110, 118, 129, 0.2);
        --gh-pre-bg: #161b22;
        --gh-row-hover: rgba(177, 186, 196, 0.08);
    }
    body.vscode-light, body.vscode-high-contrast-light {
        --gh-bg: #ffffff;
        --gh-canvas-subtle: #f6f8fa;
        --gh-border: #d0d7de;
        --gh-border-muted: #e5e9ee;
        --gh-fg: #1f2328;
        --gh-fg-muted: #656d76;
        --gh-accent: #0969da;
        --gh-open: #1f883d;
        --gh-open-fg: #1a7f37;
        --gh-closed: #8250df;
        --gh-closed-fg: #8250df;
        --gh-skip: #6e7681;
        --gh-op-head: #ddf4ff;
        --gh-op-border: rgba(9, 105, 218, 0.32);
        --gh-btn-bg: #f6f8fa;
        --gh-btn-border: #d0d7de;
        --gh-btn-hover: #ebeff3;
        --gh-code-bg: rgba(175, 184, 193, 0.25);
        --gh-pre-bg: #f6f8fa;
        --gh-row-hover: rgba(208, 215, 222, 0.32);
    }
    * { box-sizing: border-box; }
    body {
        margin: 0;
        padding: 20px 26px 40px 26px;
        background: var(--gh-bg);
        color: var(--gh-fg);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
        font-size: 14px;
        line-height: 1.5;
    }
    .gh-page { max-width: 1180px; margin: 0 auto; }

    /* Header */
    .gh-header {
        border-bottom: 1px solid var(--gh-border-muted);
        padding-bottom: 14px;
        margin-bottom: 20px;
    }
    .gh-title-row {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 16px;
    }
    .gh-title {
        margin: 0;
        font-size: 26px;
        font-weight: 400;
        line-height: 1.25;
        color: var(--gh-fg);
    }
    .gh-title-num {
        color: var(--gh-fg-muted);
        font-weight: 300;
        margin-left: 6px;
    }
    .gh-header-actions {
        display: flex;
        gap: 8px;
        flex-shrink: 0;
        margin-top: 2px;
    }
    .gh-meta-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        margin-top: 10px;
        color: var(--gh-fg-muted);
        font-size: 13.5px;
    }
    .state-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 12px;
        border-radius: 999px;
        font-size: 13px;
        font-weight: 600;
        color: #ffffff;
    }
    .state-pill.is-open { background: var(--gh-open); }
    .state-pill.is-closed { background: var(--gh-closed); }
    .state-pill.is-skip { background: var(--gh-skip); }
    .roadmap-pill {
        font-size: 11.5px;
        font-weight: 600;
        padding: 2px 9px;
        border-radius: 999px;
        border: 1px solid var(--gh-border);
        background: var(--gh-canvas-subtle);
        color: var(--gh-fg-muted);
    }
    .roadmap-pill.cat-frontier { border-color: rgba(245,158,11,0.55); color: #f59e0b; }
    .roadmap-pill.cat-human-gate { border-color: rgba(244,63,94,0.55); color: #fb7185; }
    .roadmap-pill.cat-in-progress { border-color: rgba(56,189,248,0.55); color: #38bdf8; }
    .roadmap-pill.cat-blocked { border-color: rgba(210,153,34,0.55); color: #d29922; }
    .roadmap-pill.cat-review-notes { border-color: rgba(251,202,4,0.6); color: #fbca04; }

    /* Buttons */
    .gh-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        cursor: pointer;
        border: 1px solid var(--gh-btn-border);
        background: var(--gh-btn-bg);
        color: var(--gh-fg);
        padding: 5px 12px;
        border-radius: 6px;
        font-size: 12.5px;
        font-weight: 500;
        line-height: 20px;
    }
    .gh-btn:hover { background: var(--gh-btn-hover); }
    .gh-btn.primary {
        background: var(--gh-open);
        border-color: rgba(240,246,252,0.1);
        color: #ffffff;
        font-weight: 600;
    }
    .gh-btn.primary:hover { filter: brightness(1.08); }
    .gh-btn.full { width: 100%; justify-content: center; }

    /* Main 2-column layout */
    .gh-layout {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 265px;
        gap: 24px;
        align-items: start;
    }
    @media (max-width: 780px) {
        .gh-layout { grid-template-columns: 1fr; }
    }

    /* Timeline */
    .timeline {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 16px;
    }
    .timeline::before {
        content: "";
        position: absolute;
        left: 71px;
        top: 20px;
        bottom: 60px;
        width: 2px;
        background: var(--gh-border-muted);
        z-index: 0;
    }
    .timeline-item {
        position: relative;
        z-index: 1;
        display: grid;
        grid-template-columns: 40px minmax(0, 1fr);
        gap: 14px;
        align-items: start;
    }
    .avatar {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        color: #ffffff;
        font-weight: 700;
        font-size: 13px;
        display: flex;
        align-items: center;
        justify-content: center;
        border: 1px solid var(--gh-border);
        flex-shrink: 0;
    }
    .gh-comment {
        border: 1px solid var(--gh-border);
        border-radius: 6px;
        background: var(--gh-bg);
        overflow: hidden;
    }
    .gh-comment.is-op { border-color: var(--gh-op-border); }
    .gh-comment-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 14px;
        background: var(--gh-canvas-subtle);
        border-bottom: 1px solid var(--gh-border);
        font-size: 13px;
    }
    .gh-comment.is-op .gh-comment-head {
        background: var(--gh-op-head);
        border-bottom-color: var(--gh-op-border);
    }
    .gh-comment-meta { display: flex; gap: 6px; align-items: baseline; color: var(--gh-fg-muted); }
    .gh-comment-meta strong { color: var(--gh-fg); font-weight: 600; }
    .gh-comment-badges { display: flex; align-items: center; gap: 10px; }
    .role-badge {
        font-size: 11px;
        font-weight: 500;
        padding: 1px 7px;
        border-radius: 999px;
        border: 1px solid var(--gh-border);
        color: var(--gh-fg-muted);
    }
    .task-summary {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 11.5px;
        color: var(--gh-fg-muted);
    }
    .task-summary .gh-progress { width: 58px; }
    .gh-comment-body { padding: 14px 16px; }

    /* Sub-issues widget */
    .sub-issues-box {
        position: relative;
        z-index: 1;
        margin-left: 54px;
        border: 1px solid var(--gh-border);
        border-radius: 6px;
        background: var(--gh-bg);
        overflow: hidden;
    }
    .sub-issues-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 9px 14px;
        background: var(--gh-canvas-subtle);
        border-bottom: 1px solid var(--gh-border);
    }
    .sub-issues-title {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        font-weight: 600;
        font-size: 13px;
    }
    .sub-count {
        font-weight: 500;
        font-size: 12px;
        color: var(--gh-fg-muted);
        padding: 0 6px;
        border-radius: 999px;
        background: var(--gh-code-bg);
    }
    .sub-issues-head .gh-progress { width: 120px; }
    .sub-issues-list { display: flex; flex-direction: column; }
    .sub-issue-row {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        text-align: left;
        background: transparent;
        border: 0;
        border-bottom: 1px solid var(--gh-border-muted);
        padding: 8px 14px;
        color: var(--gh-fg);
        cursor: pointer;
        font-size: 13px;
    }
    .sub-issue-row:last-child { border-bottom: 0; }
    .sub-issue-row:hover { background: var(--gh-row-hover); }
    .si-icon { display: inline-flex; flex-shrink: 0; }
    .si-icon.is-open { color: var(--gh-open-fg); }
    .si-icon.is-closed { color: var(--gh-closed-fg); }
    .si-icon.is-skip { color: var(--gh-skip); }
    .si-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .si-num { color: var(--gh-fg-muted); font-size: 12px; flex-shrink: 0; }

    /* Progress bar */
    .gh-progress {
        height: 6px;
        border-radius: 999px;
        background: var(--gh-border-muted);
        overflow: hidden;
    }
    .gh-progress > span {
        display: block;
        height: 100%;
        background: var(--gh-open);
        border-radius: 999px;
    }
    .gh-progress.is-done > span { background: var(--gh-closed); }

    /* Comment composer */
    .composer-wrap {
        position: relative;
        z-index: 1;
        display: grid;
        grid-template-columns: 40px minmax(0, 1fr);
        gap: 14px;
        border-top: 2px solid var(--gh-border-muted);
        padding-top: 16px;
    }
    .composer-box {
        border: 1px solid var(--gh-border);
        border-radius: 6px;
        background: var(--gh-canvas-subtle);
        overflow: hidden;
    }
    .composer-head {
        padding: 7px 12px;
        font-size: 12.5px;
        font-weight: 600;
        border-bottom: 1px solid var(--gh-border);
        color: var(--gh-fg);
    }
    .composer-body { padding: 10px 12px; background: var(--gh-bg); }
    .composer-body textarea {
        width: 100%;
        min-height: 82px;
        resize: vertical;
        padding: 8px 10px;
        border: 1px solid var(--gh-border);
        border-radius: 6px;
        background: var(--gh-canvas-subtle);
        color: var(--gh-fg);
        font-family: inherit;
        font-size: 13.5px;
        line-height: 1.45;
    }
    .composer-body textarea:focus { outline: 2px solid var(--gh-accent); outline-offset: -1px; }
    .composer-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        margin-top: 8px;
    }

    /* Sidebar */
    .gh-sidebar { display: flex; flex-direction: column; }
    .sb-section {
        padding: 12px 0;
        border-bottom: 1px solid var(--gh-border-muted);
    }
    .sb-section:first-child { padding-top: 0; }
    .sb-section:last-child { border-bottom: 0; }
    .sb-heading {
        font-size: 12px;
        font-weight: 600;
        color: var(--gh-fg-muted);
        margin-bottom: 8px;
    }
    .sb-empty { font-size: 12.5px; color: var(--gh-fg-muted); }
    .assignee-row {
        display: flex;
        align-items: center;
        gap: 7px;
        font-size: 12.5px;
        margin-bottom: 5px;
        font-weight: 500;
    }
    .mini-avatar {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        color: #fff;
        font-size: 9px;
        font-weight: 700;
        display: inline-flex;
        align-items: center;
        justify-content: center;
    }
    .sb-labels { display: flex; flex-wrap: wrap; gap: 5px; }
    .gh-label {
        --lr: 110; --lg: 118; --lb: 129;
        font-size: 11.5px;
        font-weight: 600;
        line-height: 18px;
        padding: 1px 8px;
        border-radius: 999px;
        border: 1px solid rgba(var(--lr), var(--lg), var(--lb), 0.5);
        background: rgba(var(--lr), var(--lg), var(--lb), 0.18);
        color: rgb(var(--lr), var(--lg), var(--lb));
    }
    body.vscode-light .gh-label, body.vscode-high-contrast-light .gh-label {
        background: rgba(var(--lr), var(--lg), var(--lb), 0.14);
        color: #1f2328;
        border-color: rgba(var(--lr), var(--lg), var(--lb), 0.65);
    }
    .ms-card { display: flex; flex-direction: column; gap: 5px; }
    .ms-title { font-size: 12.5px; font-weight: 600; }
    .ms-stats { font-size: 11.5px; color: var(--gh-fg-muted); }
    .sb-sub { margin-bottom: 9px; }
    .sb-sub:last-child { margin-bottom: 0; }
    .sb-sub-label { font-size: 11px; color: var(--gh-fg-muted); margin-bottom: 4px; font-weight: 600; }
    .rel-list { display: flex; flex-direction: column; gap: 3px; }
    .rel-row {
        display: flex;
        align-items: center;
        gap: 6px;
        width: 100%;
        text-align: left;
        background: transparent;
        border: 1px solid transparent;
        border-radius: 5px;
        padding: 4px 5px;
        color: var(--gh-fg);
        cursor: pointer;
        font-size: 12px;
    }
    .rel-row:hover { background: var(--gh-row-hover); border-color: var(--gh-border-muted); }
    .rel-num { color: var(--gh-fg-muted); flex-shrink: 0; }
    .rel-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .agent-actions { display: flex; flex-direction: column; gap: 6px; }

    /* Markdown body (GFM) */
    .markdown-body > :first-child { margin-top: 0; }
    .markdown-body > :last-child { margin-bottom: 0; }
    .markdown-body h1, .markdown-body h2, .markdown-body h3, .markdown-body h4 {
        margin: 18px 0 10px 0;
        font-weight: 600;
        line-height: 1.25;
    }
    .markdown-body h1 { font-size: 1.45em; }
    .markdown-body h2 { font-size: 1.25em; }
    .markdown-body h3 { font-size: 1.08em; }
    .markdown-body .md-heading-border {
        padding-bottom: 5px;
        border-bottom: 1px solid var(--gh-border-muted);
    }
    .markdown-body p { margin: 0 0 12px 0; }
    .markdown-body a { color: var(--gh-accent); text-decoration: none; }
    .markdown-body a:hover { text-decoration: underline; }
    .markdown-body code {
        font-family: var(--vscode-editor-font-family, ui-monospace, SFMono-Regular, monospace);
        font-size: 86%;
        padding: 0.16em 0.4em;
        border-radius: 5px;
        background: var(--gh-code-bg);
    }
    .code-block {
        position: relative;
        margin: 0 0 14px 0;
        border: 1px solid var(--gh-border-muted);
        border-radius: 6px;
        background: var(--gh-pre-bg);
        overflow: hidden;
    }
    .code-lang {
        position: absolute;
        top: 5px;
        right: 8px;
        font-size: 10.5px;
        color: var(--gh-fg-muted);
        text-transform: uppercase;
    }
    .code-block pre {
        margin: 0;
        padding: 12px 14px;
        overflow-x: auto;
        font-size: 12.5px;
        line-height: 1.45;
    }
    .code-block pre code { background: transparent; padding: 0; font-size: inherit; }
    .markdown-body ul, .markdown-body ol { margin: 0 0 12px 0; padding-left: 22px; }
    .markdown-body li { margin: 3px 0; }
    .markdown-body li.nested { margin-left: 18px; }
    .markdown-body ul.checklist { list-style: none; padding-left: 2px; }
    .markdown-body li.check-item { display: flex; align-items: flex-start; gap: 8px; }
    .markdown-body li.check-item input { cursor: pointer; margin-top: 3px; accent-color: var(--gh-open); }
    .markdown-body li.check-item.done span { text-decoration: line-through; color: var(--gh-fg-muted); }
    .markdown-body blockquote {
        margin: 0 0 12px 0;
        padding: 2px 14px;
        border-left: 3.5px solid var(--gh-border);
        color: var(--gh-fg-muted);
    }
    .markdown-body hr { border: 0; border-top: 1px solid var(--gh-border-muted); margin: 16px 0; }
    .table-wrap { overflow-x: auto; margin: 0 0 14px 0; }
    .markdown-body table { border-collapse: collapse; width: max-content; max-width: 100%; }
    .markdown-body th, .markdown-body td {
        border: 1px solid var(--gh-border);
        padding: 6px 12px;
        font-size: 13px;
    }
    .markdown-body th { background: var(--gh-canvas-subtle); font-weight: 600; }
    .markdown-body tbody tr:nth-child(even) { background: rgba(110, 118, 129, 0.06); }
    .issue-ref {
        background: transparent;
        border: 0;
        padding: 0;
        color: var(--gh-accent);
        cursor: pointer;
        font: inherit;
    }
    .issue-ref:hover { text-decoration: underline; }
    .gh-alert {
        margin: 0 0 12px 0;
        padding: 9px 14px;
        border-left: 4px solid var(--gh-accent);
        border-radius: 0 6px 6px 0;
        background: var(--gh-canvas-subtle);
    }
    .gh-alert-title {
        display: flex;
        align-items: center;
        gap: 6px;
        font-weight: 600;
        font-size: 13px;
        margin-bottom: 4px;
    }
    .gh-alert-note { border-left-color: #2f81f7; }
    .gh-alert-note .gh-alert-title { color: #2f81f7; }
    .gh-alert-tip { border-left-color: #3fb950; }
    .gh-alert-tip .gh-alert-title { color: #3fb950; }
    .gh-alert-important { border-left-color: #a371f7; }
    .gh-alert-important .gh-alert-title { color: #a371f7; }
    .gh-alert-warning { border-left-color: #d29922; }
    .gh-alert-warning .gh-alert-title { color: #d29922; }
    .gh-alert-caution { border-left-color: #f85149; }
    .gh-alert-caution .gh-alert-title { color: #f85149; }
    .muted { color: var(--gh-fg-muted); }
</style>
</head>
<body>
<div class="gh-page">
    <header class="gh-header">
        <div class="gh-title-row">
            <h1 class="gh-title">${escapeHtml(issue.title)}<span class="gh-title-num">#${issue.number}</span></h1>
            <div class="gh-header-actions">
                ${meta && meta.category === 'review-notes'
                    ? '<button type="button" class="gh-btn primary" data-action="copyNotesToTickets">Copiar /notas-a-tickets</button>'
                    : `<button type="button" class="gh-btn primary" data-action="copyImplement">Copiar /implement #${issue.number}</button>`}
                <button type="button" class="gh-btn" data-action="openBrowser">${ICONS.external}<span>GitHub</span></button>
            </div>
        </div>
        <div class="gh-meta-bar">
            ${statePillFor(issue)}
            <span><strong>${escapeHtml(opAuthor)}</strong> opened this issue on ${escapeHtml(formatDate(opCreated))} · ${allComments.length} comment${allComments.length === 1 ? '' : 's'}</span>
            ${categoryBadge}
        </div>
    </header>

    <div class="gh-layout">
        <main class="timeline">
            ${renderCommentCard({
                author: opAuthor,
                createdAt: opCreated,
                body,
                isAuthor: true,
                isOp: true,
                checklistMeta,
            })}
            ${renderSubIssuesCard(childList)}
            ${commentsHtml}
            <div class="composer-wrap">
                <div class="avatar" style="background:#30363d">YO</div>
                <div class="composer-box">
                    <div class="composer-head">Add a comment</div>
                    <div class="composer-body">
                        <textarea id="commentInput" placeholder="Write a comment (Markdown supported)…"></textarea>
                        <div class="composer-actions">
                            ${stateActionBtn}
                            <button type="button" class="gh-btn primary" id="submitCommentBtn">Comment</button>
                        </div>
                    </div>
                </div>
            </div>
        </main>

        <aside class="gh-sidebar">
            <div class="sb-section">
                <div class="sb-heading">Assignees</div>
                ${assigneesHtml}
            </div>
            <div class="sb-section">
                <div class="sb-heading">Labels</div>
                ${labelsHtml ? `<div class="sb-labels">${labelsHtml}</div>` : '<span class="sb-empty">None yet</span>'}
            </div>
            <div class="sb-section">
                <div class="sb-heading">Milestone</div>
                ${milestoneHtml}
            </div>
            <div class="sb-section">
                <div class="sb-heading">Relationships</div>
                ${relationshipsHtml}
            </div>
            <div class="sb-section">
                <div class="sb-heading">Acciones del Agente</div>
                <div class="agent-actions">
                    ${meta && meta.category === 'review-notes'
                        ? '<button type="button" class="gh-btn full" data-action="copyNotesToTickets">Copiar /notas-a-tickets</button>'
                        : `<button type="button" class="gh-btn full" data-action="copyImplement">Copiar /implement #${issue.number}</button>
                    <button type="button" class="gh-btn full" data-action="copyGrill">Copiar /grill-with-docs #${issue.number}</button>
                    <button type="button" class="gh-btn full" data-action="copyTriage">Copiar /triage #${issue.number}</button>
                    <button type="button" class="gh-btn full" data-action="toggleInProgress">${meta && meta.isInProgress ? 'Quitar in-progress' : 'Marcar in-progress'}</button>`}
                </div>
            </div>
        </aside>
    </div>
</div>

<script>
    const vscode = acquireVsCodeApi();
    document.querySelectorAll('button[data-action]').forEach((btn) => {
        btn.addEventListener('click', () => {
            vscode.postMessage({
                action: btn.dataset.action,
                number: btn.dataset.number ? Number(btn.dataset.number) : ${issue.number},
            });
        });
    });
    document.querySelectorAll('input[type="checkbox"][data-line]').forEach((cb) => {
        cb.addEventListener('change', () => {
            vscode.postMessage({
                action: 'toggleChecklist',
                number: ${issue.number},
                lineIndex: Number(cb.dataset.line),
                checked: cb.checked,
            });
        });
    });
    const submitBtn = document.getElementById('submitCommentBtn');
    const commentInput = document.getElementById('commentInput');
    if (submitBtn && commentInput) {
        commentInput.addEventListener('input', () => {
            vscode.postMessage({
                action: 'draftState',
                number: ${issue.number},
                hasDraft: commentInput.value.trim().length > 0,
            });
        });
        submitBtn.addEventListener('click', () => {
            const text = commentInput.value.trim();
            if (!text) return;
            submitBtn.disabled = true;
            submitBtn.textContent = 'Posting…';
            vscode.postMessage({
                action: 'draftState',
                number: ${issue.number},
                hasDraft: false,
            });
            vscode.postMessage({
                action: 'submitComment',
                number: ${issue.number},
                body: text,
            });
        });
    }
</script>
</body>
</html>`;
}

class IssuePreviewManager {
    constructor(handlers) {
        this.handlers = handlers;
        this.panel = null;
        this.currentNumber = null;
        this.hasDraft = false;
    }

    setDraftState(hasDraft) {
        this.hasDraft = Boolean(hasDraft);
    }

    isDraftActive() {
        return this.hasDraft;
    }

    async show(issueNumber) {
        if (this.currentNumber !== issueNumber) {
            this.hasDraft = false;
        }
        this.currentNumber = issueNumber;
        if (!this.panel) {
            const vscode = require('vscode');
            this.panel = vscode.window.createWebviewPanel(
                'roadmap.preview',
                `Issue #${issueNumber}`,
                vscode.ViewColumn.Active,
                { enableScripts: true, retainContextWhenHidden: true }
            );
            this.panel.onDidDispose(() => {
                this.panel = null;
                this.currentNumber = null;
                this.hasDraft = false;
            });
            this.panel.webview.onDidReceiveMessage(async (msg) => {
                await this.handlers.onMessage(msg, this.currentNumber);
            });
        } else {
            const vscode = require('vscode');
            this.panel.reveal(vscode.ViewColumn.Active);
        }

        await this.refreshCurrent({ silent: false });
    }

    async refreshCurrent({ silent = false } = {}) {
        if (!this.panel || this.currentNumber === null) return;
        if (silent && this.hasDraft) return;
        const data = await this.handlers.loadPreviewData(this.currentNumber);
        if (!data || !this.panel) return;
        if (silent && this.hasDraft) return;
        this.panel.title = `#${data.issue.number} ${data.issue.title.slice(0, 32)}`;
        this.panel.webview.html = buildPreviewHtml(data);
    }

    dispose() {
        if (this.panel) {
            this.panel.dispose();
            this.panel = null;
        }
    }
}

module.exports = {
    IssuePreviewManager,
    buildPreviewHtml,
};
