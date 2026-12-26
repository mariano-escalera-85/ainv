'use strict';

const vscode = require('vscode');
const { statusLabelForCategory } = require('./treeProviders');

function escapeHtml(text) {
    return String(text || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function renderInlineMarkdown(text) {
    let out = escapeHtml(text);
    out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    return out;
}

function renderMarkdownBody(body) {
    const lines = String(body || '').split(/\r?\n/);
    const html = [];
    let inFence = false;
    let fenceBuf = [];
    let inList = false;

    const closeList = () => {
        if (inList) {
            html.push('</ul>');
            inList = false;
        }
    };

    for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        if (/^\s*```/.test(line)) {
            closeList();
            if (inFence) {
                html.push(`<pre><code>${escapeHtml(fenceBuf.join('\n'))}</code></pre>`);
                fenceBuf = [];
                inFence = false;
            } else {
                inFence = true;
            }
            continue;
        }
        if (inFence) {
            fenceBuf.push(line);
            continue;
        }

        const checkMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
        if (checkMatch) {
            if (!inList) {
                html.push('<ul class="checklist">');
                inList = true;
            }
            const checked = checkMatch[1].toLowerCase() === 'x';
            html.push(
                `<li class="check-item ${checked ? 'done' : ''}">` +
                `<input type="checkbox" ${checked ? 'checked' : ''} data-line="${i}" />` +
                `<span>${renderInlineMarkdown(checkMatch[2])}</span></li>`
            );
            continue;
        }

        const bulletMatch = line.match(/^\s*[-*]\s+(.*)$/);
        if (bulletMatch) {
            if (!inList) {
                html.push('<ul>');
                inList = true;
            }
            html.push(`<li>${renderInlineMarkdown(bulletMatch[1])}</li>`);
            continue;
        }

        closeList();

        if (/^#{1,4}\s+/.test(line)) {
            const level = Math.min(4, line.match(/^(#+)/)[1].length);
            const content = line.replace(/^#+\s+/, '');
            html.push(`<h${level + 1}>${renderInlineMarkdown(content)}</h${level + 1}>`);
            continue;
        }

        if (/^>\s?/.test(line)) {
            html.push(`<blockquote>${renderInlineMarkdown(line.replace(/^>\s?/, ''))}</blockquote>`);
            continue;
        }

        if (/^---+$/.test(line.trim())) {
            html.push('<hr />');
            continue;
        }

        if (line.trim() === '') {
            continue;
        }

        html.push(`<p>${renderInlineMarkdown(line)}</p>`);
    }

    closeList();
    if (inFence && fenceBuf.length > 0) {
        html.push(`<pre><code>${escapeHtml(fenceBuf.join('\n'))}</code></pre>`);
    }
    return html.join('\n');
}

function renderPillList(title, items, issueMap) {
    if (!items || items.length === 0) return '';
    const pills = items.map((ref) => {
        const num = typeof ref === 'number' ? ref : ref.number;
        const known = issueMap ? issueMap.get(num) : null;
        const state = known ? known.state : (ref.state || 'OPEN');
        const label = known ? known.title : (ref.title || '');
        const cls = state === 'OPEN' ? 'pill open' : 'pill closed';
        return `<button class="${cls}" data-action="openIssue" data-number="${num}" title="${escapeHtml(label)}">#${num} ${escapeHtml(label.slice(0, 42))}${label.length > 42 ? '…' : ''}</button>`;
    }).join('');
    return `<div class="rel-group"><span class="rel-label">${escapeHtml(title)}</span><div class="pills">${pills}</div></div>`;
}

function buildPreviewHtml({ issue, meta, details, model }) {
    const issueMap = model ? model.issueMap : null;
    const parentList = issue.parentNumber ? [issue.parentNumber] : [];
    const childList = model && model.childrenMap && model.childrenMap.get(issue.number)
        ? model.childrenMap.get(issue.number)
        : [];
    const comments = (details && Array.isArray(details.comments)) ? details.comments.slice(-6).reverse() : [];
    const body = (details && typeof details.body === 'string') ? details.body : (issue.body || '');

    const labelsHtml = (issue.labels || []).map((l) => {
        const name = typeof l === 'string' ? l : l.name;
        const color = (typeof l === 'object' && l.color) ? `#${l.color}` : 'var(--vscode-badge-background)';
        return `<span class="label-chip" style="border-color:${escapeHtml(color)}">${escapeHtml(name)}</span>`;
    }).join('');

    const commentsHtml = comments.length === 0
        ? '<p class="muted">Sin comentarios todavía.</p>'
        : comments.map((c) => {
            const author = c.author ? c.author.login : 'desconocido';
            const date = c.createdAt ? new Date(c.createdAt).toLocaleString() : '';
            return `<div class="comment"><div class="comment-meta"><strong>@${escapeHtml(author)}</strong><span>${escapeHtml(date)}</span></div><div class="comment-body">${renderMarkdownBody(c.body || '')}</div></div>`;
        }).join('');

    const isOpen = issue.state === 'OPEN';
    const stateBtn = isOpen
        ? `<button class="btn danger" data-action="closeIssue">Cerrar Issue</button>`
        : `<button class="btn ok" data-action="reopenIssue">Reabrir Issue</button>`;

    const progress = meta && meta.checklistTotal > 0
        ? `<span class="stat">Checklist: <strong>${meta.checklistDone}/${meta.checklistTotal}</strong></span>`
        : '';
    const subStat = meta && meta.subTotal > 0
        ? `<span class="stat">Sub-issues: <strong>${meta.subDone}/${meta.subTotal}</strong></span>`
        : '';

    return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style>
    body {
        font-family: var(--vscode-font-family);
        color: var(--vscode-editor-foreground);
        background: var(--vscode-editor-background);
        padding: 18px 24px;
        line-height: 1.5;
        max-width: 960px;
    }
    .header {
        border-bottom: 1px solid var(--vscode-widget-border, rgba(128,128,128,0.28));
        padding-bottom: 12px;
        margin-bottom: 14px;
    }
    .meta-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
        margin-bottom: 8px;
        font-size: 12px;
    }
    .state-badge {
        padding: 2px 9px;
        border-radius: 999px;
        font-weight: 700;
        background: var(--vscode-badge-background);
        color: var(--vscode-badge-foreground);
    }
    .stat { color: var(--vscode-descriptionForeground); }
    h1 { font-size: 20px; margin: 4px 0 10px 0; line-height: 1.3; }
    .labels { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
    .label-chip {
        font-size: 11px;
        padding: 2px 8px;
        border-radius: 999px;
        border: 1px solid;
        background: var(--vscode-editorWidget-background);
    }
    .actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 10px;
    }
    .btn {
        cursor: pointer;
        border: 1px solid var(--vscode-button-border, transparent);
        background: var(--vscode-button-secondaryBackground);
        color: var(--vscode-button-secondaryForeground);
        padding: 5px 11px;
        border-radius: 5px;
        font-size: 12px;
        font-weight: 600;
    }
    .btn.primary {
        background: var(--vscode-button-background);
        color: var(--vscode-button-foreground);
    }
    .btn.danger { border-color: rgba(244, 63, 94, 0.55); }
    .btn.ok { border-color: rgba(34, 197, 94, 0.55); }
    .btn:hover { opacity: 0.9; }
    .relations {
        display: flex;
        flex-direction: column;
        gap: 8px;
        background: var(--vscode-editorWidget-background);
        border: 1px solid var(--vscode-widget-border, rgba(128,128,128,0.22));
        border-radius: 8px;
        padding: 10px 12px;
        margin-bottom: 16px;
    }
    .rel-group { display: flex; flex-direction: column; gap: 4px; }
    .rel-label { font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--vscode-descriptionForeground); }
    .pills { display: flex; flex-wrap: wrap; gap: 6px; }
    .pill {
        cursor: pointer;
        font-size: 11.5px;
        padding: 3px 8px;
        border-radius: 6px;
        border: 1px solid var(--vscode-widget-border, rgba(128,128,128,0.35));
        background: var(--vscode-editor-background);
        color: var(--vscode-editor-foreground);
    }
    .pill.open { border-left: 3px solid #f59e0b; }
    .pill.closed { border-left: 3px solid #22c55e; opacity: 0.85; }
    .body-box { margin-bottom: 20px; }
    ul.checklist { list-style: none; padding-left: 4px; }
    li.check-item { display: flex; align-items: flex-start; gap: 8px; margin: 4px 0; }
    li.check-item.done span { text-decoration: line-through; opacity: 0.72; }
    li.check-item input { cursor: pointer; margin-top: 3px; }
    pre {
        background: var(--vscode-textCodeBlock-background);
        padding: 10px;
        border-radius: 6px;
        overflow-x: auto;
    }
    code {
        font-family: var(--vscode-editor-font-family);
        background: var(--vscode-textCodeBlock-background);
        padding: 1px 4px;
        border-radius: 4px;
    }
    blockquote {
        border-left: 3px solid var(--vscode-textLink-foreground);
        margin: 8px 0;
        padding: 2px 10px;
        color: var(--vscode-descriptionForeground);
    }
    .comment {
        border: 1px solid var(--vscode-widget-border, rgba(128,128,128,0.22));
        border-radius: 8px;
        padding: 9px 12px;
        margin-bottom: 10px;
        background: var(--vscode-editorWidget-background);
    }
    .comment-meta {
        display: flex;
        justify-content: space-between;
        font-size: 11.5px;
        color: var(--vscode-descriptionForeground);
        margin-bottom: 6px;
    }
    .muted { color: var(--vscode-descriptionForeground); font-style: italic; }
</style>
</head>
<body>
    <div class="header">
        <div class="meta-row">
            <span class="state-badge">${escapeHtml(statusLabelForCategory(meta ? meta.category : 'frontier'))}</span>
            ${issue.milestone ? `<span class="stat">Milestone: <strong>${escapeHtml(issue.milestone.title)}</strong></span>` : ''}
            ${subStat}
            ${progress}
        </div>
        <h1>#${issue.number} — ${escapeHtml(issue.title)}</h1>
        ${labelsHtml ? `<div class="labels">${labelsHtml}</div>` : ''}
        <div class="actions">
            <button class="btn primary" data-action="copyImplement">Copiar /implement #${issue.number}</button>
            <button class="btn" data-action="copyGrill">Copiar /grill-with-docs #${issue.number}</button>
            <button class="btn" data-action="openBrowser">Abrir en GitHub</button>
            <button class="btn" data-action="toggleInProgress">${meta && meta.isInProgress ? 'Quitar in-progress' : 'Marcar in-progress'}</button>
            <button class="btn" data-action="comment">Comentar…</button>
            ${stateBtn}
        </div>
    </div>

    ${(parentList.length || (meta && (meta.openBlockers.length || meta.openBlocking.length)) || childList.length) ? `
    <section class="relations">
        ${renderPillList('Issue Padre', parentList, issueMap)}
        ${renderPillList('Bloqueado por (abiertos)', meta ? meta.openBlockers : [], issueMap)}
        ${renderPillList('Desbloquea (abiertos)', meta ? meta.openBlocking : [], issueMap)}
        ${renderPillList('Sub-issues', childList, issueMap)}
    </section>` : ''}

    <section class="body-box">
        ${body ? renderMarkdownBody(body) : '<p class="muted">Sin descripción.</p>'}
    </section>

    <section>
        <h2>Comentarios recientes (${comments.length})</h2>
        ${commentsHtml}
    </section>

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
</script>
</body>
</html>`;
}

class IssuePreviewManager {
    constructor(handlers) {
        this.handlers = handlers;
        this.panel = null;
        this.currentNumber = null;
    }

    async show(issueNumber) {
        this.currentNumber = issueNumber;
        if (!this.panel) {
            this.panel = vscode.window.createWebviewPanel(
                'githubRoadmapTree.preview',
                `Issue #${issueNumber}`,
                vscode.ViewColumn.Active,
                { enableScripts: true, retainContextWhenHidden: true }
            );
            this.panel.onDidDispose(() => {
                this.panel = null;
                this.currentNumber = null;
            });
            this.panel.webview.onDidReceiveMessage(async (msg) => {
                await this.handlers.onMessage(msg, this.currentNumber);
            });
        } else {
            this.panel.reveal(vscode.ViewColumn.Active);
        }

        await this.refreshCurrent();
    }

    async refreshCurrent() {
        if (!this.panel || this.currentNumber === null) return;
        const data = await this.handlers.loadPreviewData(this.currentNumber);
        if (!data || !this.panel) return;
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
