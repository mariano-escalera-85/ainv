'use strict';

function escapeHtml(text) {
    return String(text || '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function renderInlineMarkdown(text) {
    // Proteger código inline antes de aplicar formato y enlaces a #issues
    const codeTokens = [];
    let out = String(text || '').replace(/`([^`]+)`/g, (_, code) => {
        const idx = codeTokens.length;
        codeTokens.push(`<code>${escapeHtml(code)}</code>`);
        return `\u0000CODE${idx}\u0000`;
    });

    out = escapeHtml(out);

    // Enlaces Markdown [texto](https://...)
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, label, url) => {
        return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    });

    // Formato básico
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    out = out.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');

    // Referencias clicables #123 fuera de código inline y atributos HTML
    out = out.replace(/(^|[\s(,[:])#(\d+)\b/g, '$1<button type="button" class="issue-ref" data-action="openIssue" data-number="$2">#$2</button>');

    // Restaurar código inline
    out = out.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)] || '');
    return out;
}

function isTableSeparator(line) {
    const trimmed = String(line || '').trim();
    if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
    const cells = trimmed.replace(/^\||\|$/g, '').split('|');
    return cells.length >= 1 && cells.every((c) => /^\s*:?-{3,}:?\s*$/.test(c));
}

function parseTableRow(line) {
    return String(line || '').trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
}

function parseTableAlignments(sepLine) {
    return parseTableRow(sepLine).map((cell) => {
        const left = cell.startsWith(':');
        const right = cell.endsWith(':');
        if (left && right) return 'center';
        if (right) return 'right';
        return 'left';
    });
}

const ALERT_META = {
    NOTE: {
        cls: 'note',
        label: 'Note',
        icon: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8Zm8-6.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM6.5 7.75A.75.75 0 0 1 7.25 7h1a.75.75 0 0 1 .75.75v2.75h.25a.75.75 0 0 1 0 1.5h-2a.75.75 0 0 1 0-1.5h.25v-2h-.25a.75.75 0 0 1-.75-.75ZM8 6a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z"/></svg>',
    },
    TIP: {
        cls: 'tip',
        label: 'Tip',
        icon: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M8 1.5c-2.363 0-4 1.69-4 3.75 0 .984.424 1.625.984 2.304l.214.253c.223.264.47.556.673.848.284.411.537.896.621 1.49a.75.75 0 0 1-1.484.211c-.04-.282-.163-.547-.37-.847a8.456 8.456 0 0 0-.542-.68c-.084-.1-.173-.205-.268-.32C3.201 7.75 2.5 6.766 2.5 5.25 2.5 2.31 4.863 0 8 0s5.5 2.31 5.5 5.25c0 1.516-.701 2.5-1.328 3.259-.095.115-.184.22-.268.319-.207.245-.383.453-.541.681-.208.3-.33.565-.37.847a.751.751 0 0 1-1.485-.212c.084-.593.337-1.078.621-1.489.203-.292.45-.584.673-.848.075-.088.147-.173.213-.253.561-.679.985-1.32.985-2.304 0-2.06-1.637-3.75-4-3.75ZM5.75 12h4.5a.75.75 0 0 1 0 1.5h-4.5a.75.75 0 0 1 0-1.5ZM6 15.25a.75.75 0 0 1 .75-.75h2.5a.75.75 0 0 1 0 1.5h-2.5a.75.75 0 0 1-.75-.75Z"/></svg>',
    },
    IMPORTANT: {
        cls: 'important',
        label: 'Important',
        icon: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M0 1.75C0 .784.784 0 1.75 0h12.5C15.216 0 16 .784 16 1.75v9.5A1.75 1.75 0 0 1 14.25 13H8.06l-2.573 2.573A1.458 1.458 0 0 1 3 14.543V13H1.75A1.75 1.75 0 0 1 0 11.25Zm1.75-.25a.25.25 0 0 0-.25.25v9.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h6.5a.25.25 0 0 0 .25-.25v-9.5a.25.25 0 0 0-.25-.25Zm7 2.25v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 9a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z"/></svg>',
    },
    WARNING: {
        cls: 'warning',
        label: 'Warning',
        icon: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z"/></svg>',
    },
    CAUTION: {
        cls: 'caution',
        label: 'Caution',
        icon: '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor"><path d="M4.47.22A.749.749 0 0 1 5 0h6c.199 0 .389.079.53.22l4.25 4.25c.141.14.22.331.22.53v6a.749.749 0 0 1-.22.53l-4.25 4.25A.749.749 0 0 1 11 16H5a.749.749 0 0 1-.53-.22L.22 11.53A.749.749 0 0 1 0 11V5c0-.199.079-.389.22-.53Zm.84 1.28L1.5 5.31v5.38l3.81 3.81h5.38l3.81-3.81V5.31L10.69 1.5ZM8 4a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 8 4Zm0 8a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z"/></svg>',
    },
};

function renderMarkdownBody(body) {
    const lines = String(body || '').split(/\r?\n/);
    const html = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];

        // 1. Bloque de código cercado
        const fenceMatch = line.match(/^\s*```([a-zA-Z0-9_+-]*)\s*$/);
        if (fenceMatch) {
            const lang = fenceMatch[1] || '';
            const buf = [];
            i += 1;
            while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
                buf.push(lines[i]);
                i += 1;
            }
            if (i < lines.length) i += 1; // saltar cierre ```
            const langBadge = lang ? `<span class="code-lang">${escapeHtml(lang)}</span>` : '';
            html.push(`<div class="code-block">${langBadge}<pre><code>${escapeHtml(buf.join('\n'))}</code></pre></div>`);
            continue;
        }

        // 2. Línea vacía
        if (line.trim() === '') {
            i += 1;
            continue;
        }

        // 3. Separador horizontal
        if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
            html.push('<hr />');
            i += 1;
            continue;
        }

        // 4. Encabezados H1–H4
        const headMatch = line.match(/^(#{1,4})\s+(.*)$/);
        if (headMatch) {
            const level = headMatch[1].length;
            const cls = level <= 2 ? ' class="md-heading-border"' : '';
            html.push(`<h${level}${cls}>${renderInlineMarkdown(headMatch[2])}</h${level}>`);
            i += 1;
            continue;
        }

        // 5. Tabla GFM
        if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
            const headers = parseTableRow(line);
            const aligns = parseTableAlignments(lines[i + 1]);
            i += 2;
            const rows = [];
            while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
                rows.push(parseTableRow(lines[i]));
                i += 1;
            }
            const thead = headers
                .map((h, idx) => `<th style="text-align:${aligns[idx] || 'left'}">${renderInlineMarkdown(h)}</th>`)
                .join('');
            const tbody = rows
                .map((r) => `<tr>${headers.map((_, idx) => `<td style="text-align:${aligns[idx] || 'left'}">${renderInlineMarkdown(r[idx] || '')}</td>`).join('')}</tr>`)
                .join('');
            html.push(`<div class="table-wrap"><table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`);
            continue;
        }

        // 6. Blockquote o GitHub Alert (> [!NOTE], [!WARNING], ...)
        if (/^\s*>\s?/.test(line)) {
            const quoteLines = [];
            while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
                quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
                i += 1;
            }
            const alertMatch = quoteLines[0].match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i);
            if (alertMatch) {
                const key = alertMatch[1].toUpperCase();
                const meta = ALERT_META[key];
                const inner = renderMarkdownBody(quoteLines.slice(1).join('\n'));
                html.push(
                    `<div class="gh-alert gh-alert-${meta.cls}">` +
                    `<div class="gh-alert-title">${meta.icon}<span>${meta.label}</span></div>` +
                    `<div class="gh-alert-body">${inner}</div></div>`
                );
            } else {
                html.push(`<blockquote>${renderMarkdownBody(quoteLines.join('\n'))}</blockquote>`);
            }
            continue;
        }

        // 7. Checklist (- [ ] / - [x])
        if (/^\s*[-*]\s+\[([ xX])\]\s+/.test(line)) {
            const items = [];
            while (i < lines.length) {
                const cm = lines[i].match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
                if (!cm) break;
                const checked = cm[1].toLowerCase() === 'x';
                items.push(
                    `<li class="check-item ${checked ? 'done' : ''}">` +
                    `<input type="checkbox" ${checked ? 'checked' : ''} data-line="${i}" />` +
                    `<span>${renderInlineMarkdown(cm[2])}</span></li>`
                );
                i += 1;
            }
            html.push(`<ul class="checklist">${items.join('')}</ul>`);
            continue;
        }

        // 8. Lista no ordenada (- / *)
        if (/^\s*[-*]\s+/.test(line)) {
            const items = [];
            while (i < lines.length) {
                const bm = lines[i].match(/^(\s*)[-*]\s+(.*)$/);
                if (!bm || /^\s*[-*]\s+\[([ xX])\]\s+/.test(lines[i])) break;
                const nested = bm[1].length >= 2 ? ' class="nested"' : '';
                items.push(`<li${nested}>${renderInlineMarkdown(bm[2])}</li>`);
                i += 1;
            }
            html.push(`<ul>${items.join('')}</ul>`);
            continue;
        }

        // 9. Lista ordenada (1. ...)
        if (/^\s*\d+\.\s+/.test(line)) {
            const items = [];
            while (i < lines.length) {
                const om = lines[i].match(/^\s*\d+\.\s+(.*)$/);
                if (!om) break;
                items.push(`<li>${renderInlineMarkdown(om[1])}</li>`);
                i += 1;
            }
            html.push(`<ol>${items.join('')}</ol>`);
            continue;
        }

        // 10. Párrafo normal (agrupar líneas consecutivas de texto)
        const pLines = [];
        while (
            i < lines.length &&
            lines[i].trim() !== '' &&
            !/^\s*```/.test(lines[i]) &&
            !/^(#{1,4})\s+/.test(lines[i]) &&
            !/^\s*>\s?/.test(lines[i]) &&
            !/^\s*[-*]\s+/.test(lines[i]) &&
            !/^\s*\d+\.\s+/.test(lines[i]) &&
            !/^\s*([-*_])\1{2,}\s*$/.test(lines[i]) &&
            !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
        ) {
            pLines.push(renderInlineMarkdown(lines[i]));
            i += 1;
        }
        if (pLines.length > 0) {
            html.push(`<p>${pLines.join('<br />')}</p>`);
        } else {
            html.push(`<p>${renderInlineMarkdown(line)}</p>`);
            i += 1;
        }
    }

    return html.join('\n');
}

function parseHexRgb(hex) {
    const clean = String(hex || '').replace(/^#/, '');
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
    return {
        r: parseInt(clean.slice(0, 2), 16),
        g: parseInt(clean.slice(2, 4), 16),
        b: parseInt(clean.slice(4, 6), 16),
    };
}

function labelStyleVars(hex) {
    const rgb = parseHexRgb(hex);
    if (!rgb) return '';
    return `--lr:${rgb.r};--lg:${rgb.g};--lb:${rgb.b};`;
}

module.exports = {
    escapeHtml,
    renderInlineMarkdown,
    renderMarkdownBody,
    labelStyleVars,
};
