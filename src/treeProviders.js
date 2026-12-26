'use strict';

const vscode = require('vscode');

function iconForCategory(category) {
    switch (category) {
        case 'frontier':
            return new vscode.ThemeIcon('flame', new vscode.ThemeColor('charts.orange'));
        case 'in-progress':
            return new vscode.ThemeIcon('sync', new vscode.ThemeColor('charts.blue'));
        case 'human-gate':
            return new vscode.ThemeIcon('lock', new vscode.ThemeColor('charts.red'));
        case 'blocked':
            return new vscode.ThemeIcon('watch', new vscode.ThemeColor('charts.yellow'));
        case 'needs-triage':
            return new vscode.ThemeIcon('tag', new vscode.ThemeColor('descriptionForeground'));
        case 'container':
            return new vscode.ThemeIcon('folder-opened', new vscode.ThemeColor('charts.blue'));
        case 'closed':
            return new vscode.ThemeIcon('pass-filled', new vscode.ThemeColor('charts.green'));
        case 'closed-not-planned':
            return new vscode.ThemeIcon('circle-slash', new vscode.ThemeColor('charts.purple'));
        default:
            return new vscode.ThemeIcon('circle-outline');
    }
}

function statusLabelForCategory(category) {
    switch (category) {
        case 'frontier':
            return 'Frontera (listo hoy)';
        case 'in-progress':
            return 'En progreso';
        case 'human-gate':
            return 'Puerta humana / contable';
        case 'blocked':
            return 'Bloqueado';
        case 'needs-triage':
            return 'Por clasificar (triage)';
        case 'container':
            return 'Spec / Contenedor';
        case 'closed':
            return 'Completado';
        case 'closed-not-planned':
            return 'Cerrado (no planeado / absorbido)';
        default:
            return 'Abierto';
    }
}

function buildIssueTooltip(issue, meta) {
    const md = new vscode.MarkdownString();
    md.isTrusted = false;
    md.appendMarkdown(`**#${issue.number} — ${issue.title}**\n\n`);
    md.appendMarkdown(`- **Estado:** ${statusLabelForCategory(meta.category)}\n`);
    if (issue.milestone) {
        md.appendMarkdown(`- **Milestone:** ${issue.milestone.title}\n`);
    }
    if (meta.labels.length > 0) {
        md.appendMarkdown(`- **Etiquetas:** ${meta.labels.map((l) => `\`${l}\``).join(', ')}\n`);
    }
    if (meta.subTotal > 0) {
        md.appendMarkdown(`- **Sub-issues:** ${meta.subDone}/${meta.subTotal}\n`);
    }
    if (meta.checklistTotal > 0) {
        md.appendMarkdown(`- **Checklist:** ${meta.checklistDone}/${meta.checklistTotal}\n`);
    }
    if (meta.openBlockers.length > 0) {
        md.appendMarkdown(`- **Bloqueado por:** ${meta.openBlockers.map((b) => `#${b.number}`).join(', ')}\n`);
    }
    if (meta.openBlocking.length > 0) {
        md.appendMarkdown(`- **Desbloquea:** ${meta.openBlocking.map((b) => `#${b.number}`).join(', ')}\n`);
    }
    md.appendMarkdown('\n_Clic para ver detalle · Clic derecho para acciones rápidas_');
    return md;
}

function buildIssueDescription(node, { compact = false } = {}) {
    const { meta } = node;
    const parts = [];

    if (meta.category === 'frontier') {
        parts.push('Listo');
    } else if (meta.category === 'human-gate' && meta.openBlocking.length > 0) {
        parts.push(`desbloquea: ${meta.openBlocking.map((b) => `#${b.number}`).join(', ')}`);
    } else if (meta.category === 'blocked' && meta.openBlockers.length > 0) {
        parts.push(`bloq: ${meta.openBlockers.map((b) => `#${b.number}`).join(', ')}`);
    } else if (meta.category === 'closed-not-planned') {
        parts.push('absorbido');
    }

    if (meta.subTotal > 0) {
        parts.push(`${meta.subDone}/${meta.subTotal}`);
    }
    if (meta.checklistTotal > 0) {
        parts.push(`${meta.checklistDone}/${meta.checklistTotal} tareas`);
    }

    if (compact && node.issue.milestone) {
        parts.push(node.issue.milestone.title.split('—')[0].trim());
    }

    return parts.join(' · ');
}

function makeIssueTreeItem(node, { showChecklists = true, compact = false, defaultExpanded = false } = {}) {
    const { issue, meta, children } = node;
    const hasSubChildren = Array.isArray(children) && children.length > 0;
    const hasChecklistChildren = showChecklists && meta.checklistTotal > 0 && !compact;
    const hasAnyChild = hasSubChildren || hasChecklistChildren;

    let collapsible = vscode.TreeItemCollapsibleState.None;
    if (hasAnyChild) {
        collapsible = defaultExpanded || meta.category === 'container'
            ? vscode.TreeItemCollapsibleState.Expanded
            : vscode.TreeItemCollapsibleState.Collapsed;
    }

    const item = new vscode.TreeItem(`#${issue.number} ${issue.title}`, collapsible);
    item.iconPath = iconForCategory(meta.category);
    item.description = buildIssueDescription(node, { compact });
    item.tooltip = buildIssueTooltip(issue, meta);
    item.command = {
        command: 'githubRoadmapTree.openPreview',
        title: 'Ver Detalle en Editor',
        arguments: [node],
    };

    if (issue.state !== 'OPEN') {
        item.contextValue = 'issueClosed';
    } else if (meta.isInProgress) {
        item.contextValue = 'issueOpenInProgress';
    } else {
        item.contextValue = 'issueOpen';
    }

    return item;
}

class FrontierTreeProvider {
    constructor(getState) {
        this.getState = getState;
        this._onDidChangeTreeData = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._onDidChangeTreeData.event;
    }

    refresh() {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element) {
        if (element.kind === 'message') {
            const item = new vscode.TreeItem(element.label, vscode.TreeItemCollapsibleState.None);
            item.iconPath = element.icon || new vscode.ThemeIcon('info');
            item.description = element.description || '';
            return item;
        }

        if (element.kind === 'group') {
            const hasItems = element.items.length > 0;
            const item = new vscode.TreeItem(
                element.label,
                hasItems ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None
            );
            item.description = String(element.items.length);
            item.contextValue = 'groupNode';
            item.iconPath = iconForCategory(element.id);
            return item;
        }

        return makeIssueTreeItem(element, { showChecklists: false, compact: true });
    }

    getChildren(element) {
        const { model, loading, error } = this.getState();

        if (!element) {
            if (loading && !model) {
                return [{ kind: 'message', label: 'Cargando roadmap desde GitHub...', icon: new vscode.ThemeIcon('loading~spin') }];
            }
            if (error && !model) {
                return [{ kind: 'message', label: `Error: ${error}`, icon: new vscode.ThemeIcon('error', new vscode.ThemeColor('errorForeground')) }];
            }
            if (!model) {
                return [{ kind: 'message', label: 'Haz clic en Refrescar para cargar issues' }];
            }
            return model.frontierGroups.filter((g) => g.items.length > 0 || g.id === 'frontier');
        }

        if (element.kind === 'group') {
            if (element.items.length === 0) {
                return [{ kind: 'message', label: 'Sin issues en esta categoría', icon: new vscode.ThemeIcon('check') }];
            }
            return element.items;
        }

        return [];
    }
}

class RoadmapTreeProvider {
    constructor(getState) {
        this.getState = getState;
        this._onDidChangeTreeData = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._onDidChangeTreeData.event;
    }

    refresh() {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element) {
        if (element.kind === 'message') {
            const item = new vscode.TreeItem(element.label, vscode.TreeItemCollapsibleState.None);
            item.iconPath = element.icon || new vscode.ThemeIcon('info');
            return item;
        }

        if (element.kind === 'milestone') {
            const ms = element.milestone;
            const collapsible = element.openCount > 0
                ? vscode.TreeItemCollapsibleState.Expanded
                : vscode.TreeItemCollapsibleState.Collapsed;
            const item = new vscode.TreeItem(ms.title, collapsible);
            const parts = [`${element.closedCount}/${element.totalCount} · ${element.percent}%`];
            if (element.frontierCount > 0) {
                parts.push(`${element.frontierCount} listo${element.frontierCount === 1 ? '' : 's'}`);
            }
            if (element.blockedCount > 0) {
                parts.push(`${element.blockedCount} bloq.`);
            }
            item.description = parts.join(' · ');
            item.iconPath = element.openCount === 0
                ? new vscode.ThemeIcon('pass-filled', new vscode.ThemeColor('charts.green'))
                : new vscode.ThemeIcon('milestone', new vscode.ThemeColor('charts.blue'));
            item.contextValue = 'milestoneNode';
            return item;
        }

        if (element.kind === 'checklist') {
            const c = element.item;
            const item = new vscode.TreeItem(c.text, vscode.TreeItemCollapsibleState.None);
            item.iconPath = c.checked
                ? new vscode.ThemeIcon('check', new vscode.ThemeColor('charts.green'))
                : new vscode.ThemeIcon('circle-large-outline', new vscode.ThemeColor('descriptionForeground'));
            item.tooltip = c.checked ? 'Completado — clic para desmarcar en GitHub' : 'Pendiente — clic para marcar en GitHub';
            item.contextValue = 'checklistItem';
            item.command = {
                command: 'githubRoadmapTree.toggleChecklistItem',
                title: 'Alternar Checklist',
                arguments: [element],
            };
            return item;
        }

        const { showChecklists } = this.getState();
        return makeIssueTreeItem(element, { showChecklists, compact: false });
    }

    getChildren(element) {
        const { model, loading, error, showChecklists } = this.getState();

        if (!element) {
            if (loading && !model) {
                return [{ kind: 'message', label: 'Cargando jerarquía...', icon: new vscode.ThemeIcon('loading~spin') }];
            }
            if (error && !model) {
                return [{ kind: 'message', label: `Error: ${error}`, icon: new vscode.ThemeIcon('error', new vscode.ThemeColor('errorForeground')) }];
            }
            if (!model) {
                return [];
            }
            if (model.milestoneNodes.length === 0) {
                return [{ kind: 'message', label: 'No hay issues que coincidan con el filtro actual' }];
            }
            return model.milestoneNodes;
        }

        if (element.kind === 'milestone') {
            return element.children;
        }

        if (element.kind === 'issue') {
            const list = [...(element.children || [])];
            if (showChecklists && element.meta.checklist && element.meta.checklist.length > 0) {
                for (const c of element.meta.checklist) {
                    list.push({
                        kind: 'checklist',
                        issue: element.issue,
                        item: c,
                    });
                }
            }
            return list;
        }

        return [];
    }
}

module.exports = {
    FrontierTreeProvider,
    RoadmapTreeProvider,
    statusLabelForCategory,
};
