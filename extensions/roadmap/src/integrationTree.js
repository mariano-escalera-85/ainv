'use strict';

function formatCommitCount(count) {
    return `${count} commit${count === 1 ? '' : 's'}`;
}

function formatFileCount(count) {
    return `${count} archivo${count === 1 ? '' : 's'} sin commitear`;
}

function formatBranchRelation(summary) {
    const baseRef = summary.baseRef || '';
    const ahead = summary.aheadCount || 0;
    const behind = summary.behindCount || 0;

    if (!baseRef) {
        return 'sin rama base';
    }
    if (ahead === 0 && behind === 0) {
        return `al día con ${baseRef}`;
    }
    const parts = [];
    if (ahead > 0) parts.push(`↑${ahead}`);
    if (behind > 0) parts.push(`↓${behind}`);
    parts.push(`vs ${baseRef}`);
    return parts.join(' ');
}

function buildWorkingTreeChildren(integrationModel) {
    const stages = Array.isArray(integrationModel.stages) ? integrationModel.stages : [];
    const wtStage = stages.find((s) => s && s.stageKind === 'working-tree');
    const wt = wtStage && wtStage.workingTree ? wtStage.workingTree : null;
    if (!wt) return [];

    const items = [];
    const pushFiles = (list, bucketLabel) => {
        if (!Array.isArray(list)) return;
        for (const entry of list) {
            if (!entry || !entry.path) continue;
            const status = entry.status || '';
            items.push({
                id: `wt:${bucketLabel}:${entry.path}`,
                kind: 'file',
                label: entry.path,
                description: status ? `${status} · ${bucketLabel}` : bucketLabel,
                filePath: entry.path,
                status,
                icon: bucketLabel === 'untracked' ? 'diff-added' : (bucketLabel === 'staged' ? 'check' : 'diff-modified'),
                color: bucketLabel === 'staged' ? 'charts.green' : (bucketLabel === 'untracked' ? 'charts.blue' : 'charts.yellow'),
                collapsible: false,
            });
        }
    };

    pushFiles(wt.staged, 'staged');
    pushFiles(wt.unstaged, 'unstaged');
    pushFiles(wt.untracked, 'untracked');
    return items;
}

function buildIntegrationTreeNodes(integrationModel, { loading = false, error = null, isGitRepo = null } = {}) {
    if (loading && !integrationModel) {
        return [
            {
                id: 'loading',
                kind: 'message',
                label: 'Leyendo estado Git...',
                description: '',
                icon: 'loading~spin',
                collapsible: false,
            },
        ];
    }

    if (error && !integrationModel) {
        return [
            {
                id: 'error',
                kind: 'message',
                label: `Error Git: ${error}`,
                description: '',
                icon: 'error',
                color: 'errorForeground',
                collapsible: false,
            },
        ];
    }

    const summary = integrationModel && integrationModel.summary ? integrationModel.summary : null;
    const isEmptyRepoState = !summary || (
        !summary.currentBranch
        && !summary.baseRef
        && !summary.dirty
        && (summary.totalCommits || 0) === 0
    );

    if (isGitRepo === false || isEmptyRepoState) {
        return [
            {
                id: 'no-git',
                kind: 'message',
                label: 'Este workspace no es un repositorio Git',
                description: '',
                icon: 'info',
                collapsible: false,
            },
        ];
    }

    const nodes = [];
    const ahead = summary.aheadCount || 0;
    const behind = summary.behindCount || 0;
    const statusColor = ahead > 0
        ? 'charts.blue'
        : (behind > 0 ? 'charts.yellow' : 'charts.green');

    nodes.push({
        id: 'branch-status',
        kind: 'status',
        label: summary.currentBranch || 'HEAD',
        description: formatBranchRelation(summary),
        currentBranch: summary.currentBranch || '',
        baseBranch: summary.baseBranch || '',
        baseRef: summary.baseRef || '',
        hasRemoteBase: Boolean(summary.hasRemoteBase),
        aheadCount: ahead,
        behindCount: behind,
        icon: 'git-branch',
        color: statusColor,
        collapsible: false,
        command: {
            command: 'roadmap.openIntegrationPanel',
            title: 'Abrir Línea de Integración',
        },
    });

    if (error) {
        nodes.push({
            id: 'git-error-banner',
            kind: 'message',
            label: `Error Git: ${error}`,
            description: 'mostrando último estado',
            icon: 'warning',
            color: 'charts.yellow',
            collapsible: false,
        });
    }

    if (summary.dirty) {
        const count = summary.workingTreeCount || 0;
        const fileChildren = buildWorkingTreeChildren(integrationModel);
        nodes.push({
            id: 'working-tree',
            kind: 'working-tree',
            label: 'Working tree',
            description: count > 0 ? formatFileCount(count) : 'cambios sin commitear',
            count,
            icon: 'edit',
            color: 'charts.yellow',
            collapsible: fileChildren.length > 0,
            defaultExpanded: false,
            children: fileChildren,
        });
    }

    const pendingTickets = Array.isArray(summary.pendingShipTickets) ? summary.pendingShipTickets : [];
    const pendingChildren = pendingTickets.map((ticket) => {
        const commitCount = typeof ticket.commitCount === 'number'
            ? ticket.commitCount
            : (Array.isArray(ticket.commits) ? ticket.commits.length : 0);
        const descParts = [];
        if (commitCount > 0) descParts.push(formatCommitCount(commitCount));
        if (ticket.branchName) descParts.push(ticket.branchName);
        return {
            id: `pending:${ticket.issueNumber}`,
            kind: 'ticket',
            issueNumber: ticket.issueNumber,
            title: ticket.title || '',
            label: ticket.title ? `#${ticket.issueNumber} ${ticket.title}` : `#${ticket.issueNumber}`,
            description: descParts.join(' · '),
            commitCount,
            branchName: ticket.branchName || null,
            milestone: ticket.milestone || null,
            integrationStage: 'local',
            icon: 'git-commit',
            color: 'charts.orange',
            collapsible: false,
            command: {
                command: 'roadmap.viewInIntegration',
                title: 'Ver en Línea de Integración',
                arguments: [{ issueNumber: ticket.issueNumber, branchName: ticket.branchName || null }],
            },
        };
    });

    if (pendingChildren.length === 0) {
        const unlinkedPending = summary.pendingCommitCount || 0;
        pendingChildren.push({
            id: 'pending-empty',
            kind: 'message',
            label: unlinkedPending > 0
                ? `${formatCommitCount(unlinkedPending)} sin ticket vinculado`
                : 'Sin pendientes de /ship',
            description: '',
            icon: unlinkedPending > 0 ? 'git-commit' : 'check',
            color: unlinkedPending > 0 ? 'charts.orange' : 'charts.green',
            collapsible: false,
        });
    }

    nodes.push({
        id: 'pending-ship',
        kind: 'group',
        label: 'Pendientes de /ship',
        description: String(pendingTickets.length),
        icon: 'rocket',
        color: pendingTickets.length > 0 ? 'charts.orange' : 'descriptionForeground',
        collapsible: true,
        defaultExpanded: true,
        children: pendingChildren,
    });

    const recentIntegrated = Array.isArray(summary.recentIntegrated) ? summary.recentIntegrated : [];
    if (recentIntegrated.length > 0) {
        const recentChildren = recentIntegrated.map((item, idx) => {
            if (item.stageKind === 'milestone-marker') {
                const msTitle = item.milestone && item.milestone.title ? item.milestone.title : item.label;
                return {
                    id: `recent:ms:${item.milestone ? item.milestone.number : idx}`,
                    kind: 'ticket',
                    issueNumber: null,
                    milestone: item.milestone || null,
                    label: item.label || `Milestone: ${msTitle}`,
                    description: 'Milestone',
                    icon: 'milestone',
                    color: 'charts.green',
                    collapsible: false,
                    command: {
                        command: 'roadmap.viewInIntegration',
                        title: 'Ver en Línea de Integración',
                        arguments: [{ milestone: msTitle }],
                    },
                };
            }
            if (item.issueNumber !== null && item.issueNumber !== undefined) {
                const count = item.commitCount || 0;
                return {
                    id: `recent:ticket:${item.issueNumber}`,
                    kind: 'ticket',
                    issueNumber: item.issueNumber,
                    title: item.title || '',
                    label: item.title ? `#${item.issueNumber} ${item.title}` : item.label,
                    description: count > 0 ? formatCommitCount(count) : '',
                    milestone: item.milestone || null,
                    integrationStage: 'published',
                    icon: 'pass-filled',
                    color: 'charts.green',
                    collapsible: false,
                    command: {
                        command: 'roadmap.viewInIntegration',
                        title: 'Ver en Línea de Integración',
                        arguments: [{ issueNumber: item.issueNumber }],
                    },
                };
            }
            return {
                id: `recent:msg:${item.headSha ? item.headSha.slice(0, 7) : idx}`,
                kind: 'message',
                label: item.label || 'Mantenimiento / Retro',
                description: item.headSha ? item.headSha.slice(0, 7) : '',
                icon: 'pass-filled',
                color: 'charts.green',
                collapsible: false,
            };
        });

        nodes.push({
            id: 'recent-integrated',
            kind: 'group',
            label: 'Integrados recientes',
            description: String(recentChildren.length),
            icon: 'history',
            color: 'charts.green',
            collapsible: true,
            defaultExpanded: false,
            children: recentChildren,
        });
    }

    nodes.push({
        id: 'open-panel',
        kind: 'action',
        label: 'Abrir Línea de Integración',
        description: summary.truncated
            ? `primeros ${summary.maxCommits} commits`
            : formatCommitCount(summary.totalCommits || 0),
        icon: 'git-branch',
        color: 'charts.blue',
        collapsible: false,
        command: {
            command: 'roadmap.openIntegrationPanel',
            title: 'Abrir Línea de Integración',
        },
    });

    return nodes;
}

const CONTEXT_VALUE_BY_KIND = {
    status: 'integrationStatus',
    'working-tree': 'integrationWorkingTree',
    group: 'integrationGroup',
    ticket: 'integrationTicket',
    action: 'integrationAction',
    file: 'integrationFile',
    message: 'integrationMessage',
};

class IntegrationTreeProvider {
    constructor(getState, vscodeApi) {
        this.getState = getState;
        this._vscodeApi = vscodeApi || null;
        const vscode = this._getVscode();
        this._onDidChangeTreeData = new vscode.EventEmitter();
        this.onDidChangeTreeData = this._onDidChangeTreeData.event;
    }

    _getVscode() {
        if (!this._vscodeApi) {
            this._vscodeApi = require('vscode');
        }
        return this._vscodeApi;
    }

    refresh() {
        this._onDidChangeTreeData.fire();
    }

    getTreeItem(element) {
        const vscode = this._getVscode();
        const hasChildren = Array.isArray(element.children) && element.children.length > 0;
        let collapsibleState = vscode.TreeItemCollapsibleState.None;
        if (hasChildren || element.collapsible) {
            collapsibleState = element.defaultExpanded
                ? vscode.TreeItemCollapsibleState.Expanded
                : vscode.TreeItemCollapsibleState.Collapsed;
        }

        const item = new vscode.TreeItem(element.label, collapsibleState);
        item.description = element.description || '';
        item.contextValue = CONTEXT_VALUE_BY_KIND[element.kind] || 'integrationMessage';
        if (element.icon) {
            item.iconPath = element.color
                ? new vscode.ThemeIcon(element.icon, new vscode.ThemeColor(element.color))
                : new vscode.ThemeIcon(element.icon);
        }
        if (element.command) {
            item.command = element.command;
        }
        if (element.description) {
            item.tooltip = `${element.label} — ${element.description}`;
        }
        return item;
    }

    getChildren(element) {
        if (!element) {
            const state = this.getState() || {};
            return buildIntegrationTreeNodes(state.integrationModel, {
                loading: Boolean(state.gitLoading),
                error: state.integrationError || null,
                isGitRepo: state.gitState ? state.gitState.isGitRepo : null,
            });
        }
        if (Array.isArray(element.children)) {
            return element.children;
        }
        return [];
    }
}

module.exports = {
    buildIntegrationTreeNodes,
    IntegrationTreeProvider,
};
