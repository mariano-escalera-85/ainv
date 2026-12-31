'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');
const gh = require('./githubClient');
const {
    buildRoadmapModel,
    buildIntegrationModel,
    buildComparisonModel,
    readGitState,
    readGitDiffBetween,
    readGitFileAtRef,
    DEFAULT_CONFIG,
    applyCommandTemplate,
} = require('./loadRoadmapCore');
const { FrontierTreeProvider, RoadmapTreeProvider } = require('./treeProviders');
const { IntegrationTreeProvider } = require('./integrationTree');
const { IntegrationPanelManager } = require('./integrationPanel');
const { resolveDefaultComparePair, resolveCompareRequest } = require('./integrationCompare');
const {
    GIT_SCHEME,
    normalizeVirtualFilePath,
    formatGitVirtualUriString,
    createGitContentProvider,
} = require('./gitContentProvider');
const { IssuePreviewManager } = require('./issuePreview');
const { createRefreshScheduler } = require('./refreshScheduler');

function getWorkspaceCwd() {
    const folders = vscode.workspace.workspaceFolders;
    if (folders && folders.length > 0) {
        return folders[0].uri.fsPath;
    }
    return process.cwd();
}

function normalizeMaxCommits(value) {
    const num = Number(value);
    if (Number.isInteger(num) && num >= 1) {
        return num;
    }
    return DEFAULT_CONFIG.integrationMaxCommits;
}

function getConfig() {
    const cfg = vscode.workspace.getConfiguration('roadmap');
    return {
        repository: (cfg.get('repository') || '').trim(),
        baseBranch: String(cfg.get('baseBranch', DEFAULT_CONFIG.baseBranch) || '').trim(),
        integrationMaxCommits: normalizeMaxCommits(
            cfg.get('integrationMaxCommits', DEFAULT_CONFIG.integrationMaxCommits)
        ),
        showChecklists: cfg.get('showChecklists', DEFAULT_CONFIG.showChecklists),
        autoRefreshMinutes: Number(cfg.get('autoRefreshMinutes', 5)),
        refreshOnWindowFocus: cfg.get('refreshOnWindowFocus', true),
        refreshOnGitChange: cfg.get('refreshOnGitChange', true),
        refreshCooldownSeconds: Number(cfg.get('refreshCooldownSeconds', 30)),
        implementCommandTemplate: cfg.get('implementCommandTemplate', DEFAULT_CONFIG.implementCommandTemplate),
        grillCommandTemplate: cfg.get('grillCommandTemplate', DEFAULT_CONFIG.grillCommandTemplate),
        triageCommandTemplate: cfg.get('triageCommandTemplate', DEFAULT_CONFIG.triageCommandTemplate),
        notesToTicketsCommandTemplate: cfg.get('notesToTicketsCommandTemplate', DEFAULT_CONFIG.notesToTicketsCommandTemplate),
        humanGateLabels: cfg.get('humanGateLabels', DEFAULT_CONFIG.humanGateLabels),
        inProgressLabel: cfg.get('inProgressLabel', DEFAULT_CONFIG.inProgressLabel),
        blockedLabel: cfg.get('blockedLabel', DEFAULT_CONFIG.blockedLabel),
        triageLabels: cfg.get('triageLabels', DEFAULT_CONFIG.triageLabels),
        readyForAgentLabel: cfg.get('readyForAgentLabel', DEFAULT_CONFIG.readyForAgentLabel),
        reviewNotesLabel: cfg.get('reviewNotesLabel', DEFAULT_CONFIG.reviewNotesLabel),
    };
}

function resolveIssueFromArg(arg, state) {
    if (!arg) return null;
    if (arg.issue) return arg.issue;
    if (typeof arg === 'number' && state.model) {
        return state.model.issueMap.get(arg) || null;
    }
    if (typeof arg.number === 'number') return arg;
    return null;
}

function resolveIntegrationFilter(arg) {
    if (!arg) {
        return { milestone: '', issueNumber: null, branchName: null, onlyPending: false };
    }
    if (typeof arg === 'number') {
        return { milestone: '', issueNumber: arg, branchName: null, onlyPending: false };
    }
    if (arg.kind === 'milestone' && arg.milestone) {
        return {
            milestone: arg.milestone.title || '',
            issueNumber: null,
            branchName: null,
            onlyPending: false,
        };
    }
    if (arg.issue && typeof arg.issue.number === 'number') {
        return {
            milestone: '',
            issueNumber: arg.issue.number,
            branchName: null,
            onlyPending: false,
        };
    }
    if (typeof arg.issueNumber === 'number') {
        return {
            milestone: arg.milestone && typeof arg.milestone === 'string' ? arg.milestone : '',
            issueNumber: arg.issueNumber,
            branchName: arg.branchName || null,
            onlyPending: Boolean(arg.onlyPending),
        };
    }
    return {
        milestone: typeof arg.milestone === 'string'
            ? arg.milestone
            : (arg.milestone && arg.milestone.title ? arg.milestone.title : ''),
        issueNumber: null,
        branchName: arg.branchName || null,
        onlyPending: Boolean(arg.onlyPending),
    };
}

function formatIntegrationPulseDescription(state) {
    const model = state.integrationModel;
    if (model && model.summary && (model.summary.currentBranch || model.summary.baseRef)) {
        const s = model.summary;
        const parts = [s.currentBranch || 'HEAD'];
        if (s.aheadCount > 0) parts.push(`↑${s.aheadCount}`);
        if (s.behindCount > 0) parts.push(`↓${s.behindCount}`);
        if (s.aheadCount === 0 && s.behindCount === 0 && s.baseRef) parts.push('al día');
        if (s.dirty && s.workingTreeCount > 0) parts.push(`${s.workingTreeCount} mod.`);
        if (s.pendingShipTickets.length > 0) parts.push(`${s.pendingShipTickets.length} pend.`);
        return parts.join(' · ');
    }
    if (state.integrationError) {
        return 'Git no disponible';
    }
    if (state.gitState && !state.gitState.isGitRepo) {
        return 'Sin repo Git';
    }
    return '';
}

function activate(context) {
    const state = {
        rawData: null,
        model: null,
        repo: null,
        loading: false,
        error: null,
        gitState: null,
        gitLoading: false,
        integrationModel: null,
        integrationError: null,
        integrationMaxCommits: null,
        integrationFilter: { milestone: '', issueNumber: null, branchName: null, onlyPending: false },
        compare: {
            refA: '',
            refB: '',
            useWorkingTree: false,
            model: null,
            loading: false,
            error: null,
        },
        showClosed: context.workspaceState.get('roadmap.showClosed', vscode.workspace.getConfiguration('roadmap').get('showClosed', false)),
        searchText: context.workspaceState.get('roadmap.searchText', ''),
        showChecklists: getConfig().showChecklists,
    };

    const frontierProvider = new FrontierTreeProvider(() => state);
    const roadmapProvider = new RoadmapTreeProvider(() => state);
    const integrationProvider = new IntegrationTreeProvider(() => state);

    const frontierView = vscode.window.createTreeView('roadmap.frontier', {
        treeDataProvider: frontierProvider,
        showCollapseAll: true,
    });
    const roadmapView = vscode.window.createTreeView('roadmap.roadmap', {
        treeDataProvider: roadmapProvider,
        showCollapseAll: true,
    });
    const integrationView = vscode.window.createTreeView('roadmap.integration', {
        treeDataProvider: integrationProvider,
        showCollapseAll: true,
    });

    const updateContextKeys = () => {
        vscode.commands.executeCommand('setContext', 'roadmap.hasFilter', Boolean(state.searchText));
        if (state.model) {
            const s = state.model.summary;
            const repoName = state.repo ? state.repo.nameWithOwner : '';
            const notesSuffix = s.reviewNotesPendingCount > 0 ? ` · ${s.reviewNotesPendingCount} notas` : '';
            frontierView.description = `${repoName} · ${s.frontierCount} listos · ${s.humanGatesCount} puertas${notesSuffix}`;
            roadmapView.description = state.searchText
                ? `Filtro: "${state.searchText}"`
                : `${s.closed}/${s.total} cerrados`;
        }
        integrationView.description = formatIntegrationPulseDescription(state);
    };

    let integrationPanelManager = null;
    let compareSeq = 0;

    const refreshCompare = async ({ refA, refB, useDefault = false, fallbackToDefault = false } = {}) => {
        const seq = ++compareSeq;
        if (!state.integrationModel || !state.gitState || !state.gitState.isGitRepo) {
            state.compare = {
                refA: '',
                refB: '',
                useWorkingTree: false,
                model: null,
                loading: false,
                error: null,
            };
            if (integrationPanelManager) integrationPanelManager.refresh();
            return;
        }

        let pair;
        if (refA !== undefined || refB !== undefined) {
            pair = { refA, refB };
        } else if (!useDefault && state.compare.refA && state.compare.refB) {
            pair = { refA: state.compare.refA, refB: state.compare.refB };
        } else {
            pair = resolveDefaultComparePair(state.integrationModel);
        }

        if (!pair) {
            state.compare = {
                refA: '',
                refB: '',
                useWorkingTree: false,
                model: null,
                loading: false,
                error: null,
            };
            if (integrationPanelManager) integrationPanelManager.refresh();
            return;
        }

        let resolved = resolveCompareRequest(state.integrationModel, pair);
        if (!resolved.ok && fallbackToDefault) {
            const defPair = resolveDefaultComparePair(state.integrationModel);
            if (defPair) {
                resolved = resolveCompareRequest(state.integrationModel, defPair);
            }
        }

        if (!resolved.ok) {
            state.compare = {
                refA: resolved.refA,
                refB: resolved.refB,
                useWorkingTree: resolved.useWorkingTree,
                model: null,
                loading: false,
                error: resolved.error,
            };
            if (integrationPanelManager) integrationPanelManager.refresh();
            return;
        }

        state.compare = {
            ...state.compare,
            refA: resolved.refA,
            refB: resolved.refB,
            useWorkingTree: resolved.useWorkingTree,
            loading: true,
            error: null,
        };
        if (integrationPanelManager) integrationPanelManager.refresh();

        try {
            const cwd = state.gitState.repoRoot || getWorkspaceCwd();
            const diffResult = await readGitDiffBetween({
                cwd,
                refA: resolved.gitRefA,
                refB: resolved.gitRefB,
                useWorkingTree: resolved.useWorkingTree,
            });
            if (seq !== compareSeq) return;
            const model = buildComparisonModel({
                diffResult,
                roadmapModel: state.model,
            });
            state.compare = {
                refA: resolved.refA,
                refB: resolved.refB,
                useWorkingTree: resolved.useWorkingTree,
                model,
                loading: false,
                error: null,
            };
        } catch (err) {
            if (seq !== compareSeq) return;
            state.compare = {
                refA: resolved.refA,
                refB: resolved.refB,
                useWorkingTree: resolved.useWorkingTree,
                model: null,
                loading: false,
                error: err.message || String(err),
            };
        }
        if (integrationPanelManager) integrationPanelManager.refresh();
    };

    const openCompareDiff = async (msg) => {
        if (!state.gitState || !state.gitState.isGitRepo) return;
        const resolved = resolveCompareRequest(state.integrationModel, {
            refA: msg.refA,
            refB: msg.refB,
        });
        if (!resolved.ok) {
            vscode.window.showErrorMessage(`Roadmap (diff): ${resolved.error}`);
            return;
        }
        let cleanPath;
        try {
            cleanPath = normalizeVirtualFilePath(msg.filePath);
        } catch (err) {
            vscode.window.showErrorMessage(`Roadmap (diff): ${err.message || err}`);
            return;
        }

        const repoRoot = state.gitState.repoRoot || getWorkspaceCwd();
        const leftUri = vscode.Uri.parse(formatGitVirtualUriString({
            ref: resolved.gitRefA,
            filePath: cleanPath,
            repoRoot,
        }));

        let rightUri;
        if (resolved.useWorkingTree) {
            const rootResolved = path.resolve(repoRoot);
            const diskPath = path.resolve(rootResolved, cleanPath);
            const insideRepo = diskPath.startsWith(rootResolved + path.sep);
            if (insideRepo && msg.status !== 'D' && fs.existsSync(diskPath)) {
                rightUri = vscode.Uri.file(diskPath);
            } else {
                const encodedDisplay = cleanPath.split('/').map(encodeURIComponent).join('/');
                rightUri = vscode.Uri.parse(
                    `${GIT_SCHEME}:/${encodedDisplay}?empty=1&path=${encodeURIComponent(cleanPath)}`
                );
            }
        } else {
            rightUri = vscode.Uri.parse(formatGitVirtualUriString({
                ref: resolved.gitRefB,
                filePath: cleanPath,
                repoRoot,
            }));
        }

        const title = `${cleanPath} (${resolved.refA} ↔ ${resolved.useWorkingTree ? 'working-tree' : resolved.refB})`;
        await vscode.commands.executeCommand('vscode.diff', leftUri, rightUri, title);
    };

    const rebuildIntegrationModel = () => {
        if (state.gitState) {
            state.integrationModel = buildIntegrationModel({
                gitState: state.gitState,
                roadmapModel: state.model,
                config: getConfig(),
            });
        }
        updateContextKeys();
        integrationProvider.refresh();
        if (integrationPanelManager) {
            integrationPanelManager.refresh();
            if (integrationPanelManager.panel && state.gitState && state.gitState.isGitRepo) {
                refreshCompare({ fallbackToDefault: true });
            }
        }
    };

    const rebuildModel = () => {
        const cfg = getConfig();
        state.showChecklists = cfg.showChecklists;
        if (state.rawData) {
            state.model = buildRoadmapModel(state.rawData, {
                ...cfg,
                showClosed: state.showClosed,
                searchText: state.searchText,
            });
        }
        rebuildIntegrationModel();
        frontierProvider.refresh();
        roadmapProvider.refresh();
    };

    let gitRefreshQueued = false;
    const refreshGit = async ({ silent = true } = {}) => {
        if (state.gitLoading) {
            gitRefreshQueued = true;
            return;
        }
        state.gitLoading = true;
        if (!state.integrationModel) {
            integrationProvider.refresh();
        }
        try {
            const cwd = getWorkspaceCwd();
            const cfg = getConfig();
            const maxCommits = state.integrationMaxCommits || cfg.integrationMaxCommits;
            state.gitState = await readGitState({
                cwd,
                baseBranch: cfg.baseBranch,
                maxCommits,
            });
            state.integrationError = null;
            rebuildIntegrationModel();
        } catch (err) {
            state.integrationError = err.message || String(err);
            updateContextKeys();
            integrationProvider.refresh();
            if (integrationPanelManager) {
                integrationPanelManager.refresh();
            }
            if (!silent) {
                vscode.window.showErrorMessage(`Roadmap (Git): ${state.integrationError}`);
            }
        } finally {
            state.gitLoading = false;
            if (gitRefreshQueued) {
                gitRefreshQueued = false;
                refreshGit({ silent: true });
            }
        }
    };

    const ensureRepo = async () => {
        const cfg = getConfig();
        const cwd = getWorkspaceCwd();
        if (cfg.repository) {
            state.repo = gh.parseRepoSlug(cfg.repository);
            return state.repo;
        }
        if (!state.repo) {
            state.repo = await gh.detectRepository(cwd);
        }
        return state.repo;
    };

    const refresh = async ({ silent = false } = {}) => {
        // Refresco Git local en paralelo, no bloquea ni depende de GitHub.
        refreshGit({ silent: true });

        if (state.loading) return;
        state.loading = true;
        state.error = null;
        if (!state.model) {
            frontierProvider.refresh();
            roadmapProvider.refresh();
        }

        const task = async () => {
            try {
                const cwd = getWorkspaceCwd();
                const repo = await ensureRepo();
                state.rawData = await gh.fetchRoadmapData({ owner: repo.owner, repo: repo.repo, cwd });
                scheduler.markRefreshed();
                rebuildModel();
                if (previewManager) {
                    await previewManager.refreshCurrent({ silent });
                }
            } catch (err) {
                state.error = err.message || String(err);
                frontierProvider.refresh();
                roadmapProvider.refresh();
                if (!silent) {
                    vscode.window.showErrorMessage(`Roadmap: ${state.error}`);
                }
            } finally {
                state.loading = false;
            }
        };

        if (silent) {
            await task();
        } else {
            await vscode.window.withProgress(
                { location: vscode.ProgressLocation.Notification, title: 'Sincronizando Roadmap...' },
                task
            );
        }
    };

    const runMutation = async (title, fn) => {
        try {
            await vscode.window.withProgress(
                { location: vscode.ProgressLocation.Notification, title },
                fn
            );
            await refresh({ silent: true });
        } catch (err) {
            vscode.window.showErrorMessage(`Roadmap: ${err.message || err}`);
        }
    };

    const copyCommand = async (arg, templateKey, label) => {
        const issue = resolveIssueFromArg(arg, state);
        if (!issue) return;
        const cfg = getConfig();
        const text = applyCommandTemplate(cfg[templateKey], issue, DEFAULT_CONFIG[templateKey]);
        await vscode.env.clipboard.writeText(text);
        vscode.window.showInformationMessage(`Copiado: ${text} (${label})`);
    };

    const toggleInProgress = async (arg) => {
        const issue = resolveIssueFromArg(arg, state);
        if (!issue || !state.repo) return;
        const cfg = getConfig();
        const meta = state.model ? state.model.metaMap.get(issue.number) : null;
        const hasLabel = meta ? meta.isInProgress : false;
        await runMutation(
            `${hasLabel ? 'Quitando' : 'Aplicando'} ${cfg.inProgressLabel} en #${issue.number}...`,
            () => gh.toggleLabel({
                owner: state.repo.owner,
                repo: state.repo.repo,
                number: issue.number,
                label: cfg.inProgressLabel,
                hasLabel,
                cwd: getWorkspaceCwd(),
            })
        );
    };

    const commentOnIssue = async (arg) => {
        const issue = resolveIssueFromArg(arg, state);
        if (!issue || !state.repo) return;
        const body = await vscode.window.showInputBox({
            prompt: `Nuevo comentario en #${issue.number}: ${issue.title}`,
            placeHolder: 'Escribe tu comentario...',
            ignoreFocusOut: true,
        });
        if (!body || !body.trim()) return;
        await runMutation(`Comentando en #${issue.number}...`, () =>
            gh.commentIssue({
                owner: state.repo.owner,
                repo: state.repo.repo,
                number: issue.number,
                body: body.trim(),
                cwd: getWorkspaceCwd(),
            })
        );
    };

    const closeTargetIssue = async (arg) => {
        const issue = resolveIssueFromArg(arg, state);
        if (!issue || !state.repo) return;
        const confirm = await vscode.window.showWarningMessage(
            `¿Cerrar el issue #${issue.number} como completado?`,
            { modal: true },
            'Cerrar Issue'
        );
        if (confirm !== 'Cerrar Issue') return;
        await runMutation(`Cerrando #${issue.number}...`, () =>
            gh.closeIssue({
                owner: state.repo.owner,
                repo: state.repo.repo,
                number: issue.number,
                cwd: getWorkspaceCwd(),
            })
        );
    };

    const reopenTargetIssue = async (arg) => {
        const issue = resolveIssueFromArg(arg, state);
        if (!issue || !state.repo) return;
        await runMutation(`Reabriendo #${issue.number}...`, () =>
            gh.reopenIssue({
                owner: state.repo.owner,
                repo: state.repo.repo,
                number: issue.number,
                cwd: getWorkspaceCwd(),
            })
        );
    };

    const toggleChecklist = async ({ issue, lineIndex, checked }) => {
        if (!issue || !state.repo) return;
        await runMutation(`Actualizando checklist en #${issue.number}...`, async () => {
            await gh.toggleChecklistItem({
                owner: state.repo.owner,
                repo: state.repo.repo,
                number: issue.number,
                body: issue.body || '',
                lineIndex,
                checked,
                cwd: getWorkspaceCwd(),
            });
        });
    };

    const previewManager = new IssuePreviewManager({
        loadPreviewData: async (number) => {
            if (!state.model || !state.repo) return null;
            const issue = state.model.issueMap.get(number);
            if (!issue) return null;
            const meta = state.model.metaMap.get(number);
            let details = null;
            try {
                details = await gh.fetchIssueDetails({
                    owner: state.repo.owner,
                    repo: state.repo.repo,
                    number,
                    cwd: getWorkspaceCwd(),
                });
            } catch {
                details = null;
            }
            return { issue, meta, details, model: state.model };
        },
        onMessage: async (msg, currentNumber) => {
            if (!msg || !msg.action) return;
            const target = msg.number || currentNumber;
            if (msg.action === 'openIssue') {
                await previewManager.show(target);
            } else if (msg.action === 'openBrowser') {
                const issue = resolveIssueFromArg(target, state);
                if (issue && issue.url) await vscode.env.openExternal(vscode.Uri.parse(issue.url));
            } else if (msg.action === 'copyImplement') {
                await copyCommand(target, 'implementCommandTemplate', 'implementar');
            } else if (msg.action === 'copyGrill') {
                await copyCommand(target, 'grillCommandTemplate', 'grilling');
            } else if (msg.action === 'copyTriage') {
                await copyCommand(target, 'triageCommandTemplate', 'triage');
            } else if (msg.action === 'copyNotesToTickets') {
                await copyCommand(target, 'notesToTicketsCommandTemplate', 'procesar notas');
            } else if (msg.action === 'toggleInProgress') {
                await toggleInProgress(target);
            } else if (msg.action === 'comment') {
                await commentOnIssue(target);
            } else if (msg.action === 'submitComment') {
                const issue = resolveIssueFromArg(target, state);
                const text = String(msg.body || '').trim();
                if (issue && state.repo && text) {
                    await runMutation(`Comentando en #${issue.number}...`, () =>
                        gh.commentIssue({
                            owner: state.repo.owner,
                            repo: state.repo.repo,
                            number: issue.number,
                            body: text,
                            cwd: getWorkspaceCwd(),
                        })
                    );
                }
            } else if (msg.action === 'closeIssue') {
                await closeTargetIssue(target);
            } else if (msg.action === 'reopenIssue') {
                await reopenTargetIssue(target);
            } else if (msg.action === 'draftState') {
                previewManager.setDraftState(Boolean(msg.hasDraft));
            } else if (msg.action === 'toggleChecklist') {
                const issue = resolveIssueFromArg(target, state);
                if (issue) {
                    await toggleChecklist({ issue, lineIndex: msg.lineIndex, checked: msg.checked });
                }
            }
        },
    });

    integrationPanelManager = new IntegrationPanelManager({
        getState: () => state,
        setFilter: (filter) => {
            state.integrationFilter = resolveIntegrationFilter(filter);
        },
        onMessage: async (msg) => {
            if (!msg || !msg.action) return;
            if (msg.action === 'openIssue' && msg.number) {
                await previewManager.show(Number(msg.number));
            } else if (msg.action === 'filterChange') {
                state.integrationFilter = resolveIntegrationFilter(msg.filter);
                integrationPanelManager.refresh();
            } else if (msg.action === 'loadMore') {
                state.integrationMaxCommits = (state.integrationMaxCommits || getConfig().integrationMaxCommits) + 100;
                await refreshGit({ silent: false });
            } else if (msg.action === 'refresh') {
                await refreshGit({ silent: true });
                integrationPanelManager.refresh();
            } else if (msg.action === 'compare') {
                await refreshCompare({ refA: msg.refA, refB: msg.refB });
            } else if (msg.action === 'swapCompare') {
                const nextA = msg.refB !== undefined ? msg.refB : state.compare.refB;
                const nextB = msg.refA !== undefined ? msg.refA : state.compare.refA;
                await refreshCompare({ refA: nextA, refB: nextB });
            } else if (msg.action === 'openDiff') {
                await openCompareDiff(msg);
            }
        },
    });

    const gitContentProviderDisposable = vscode.workspace.registerTextDocumentContentProvider(
        GIT_SCHEME,
        createGitContentProvider(readGitFileAtRef)
    );

    context.subscriptions.push(
        gitContentProviderDisposable,
        frontierView,
        roadmapView,
        integrationView,
        previewManager,
        integrationPanelManager,
        vscode.commands.registerCommand('roadmap.openIntegrationPanel', async (filterArg) => {
            const opts = filterArg && typeof filterArg === 'object'
                ? { filter: resolveIntegrationFilter(filterArg) }
                : {};
            await integrationPanelManager.show(opts);
            if (!state.gitState && !state.gitLoading) {
                await refreshGit({ silent: true });
            } else if (state.integrationModel && !state.compare.loading) {
                await refreshCompare({ fallbackToDefault: true });
            }
        }),
        vscode.commands.registerCommand('roadmap.viewInIntegration', async (arg) => {
            const filter = resolveIntegrationFilter(arg);
            await integrationPanelManager.show({ filter });
            if (!state.gitState && !state.gitLoading) {
                await refreshGit({ silent: true });
            } else if (state.integrationModel && !state.compare.loading) {
                await refreshCompare({ fallbackToDefault: true });
            }
        }),
        vscode.commands.registerCommand('roadmap.refresh', () => refresh()),
        vscode.commands.registerCommand('roadmap.toggleClosed', async () => {
            state.showClosed = !state.showClosed;
            await context.workspaceState.update('roadmap.showClosed', state.showClosed);
            rebuildModel();
        }),
        vscode.commands.registerCommand('roadmap.filterByText', async () => {
            const val = await vscode.window.showInputBox({
                prompt: 'Filtrar issues por #número, título, milestone o etiqueta',
                value: state.searchText,
                placeHolder: 'Ej: 01, #3, blocked, ready-for-agent',
            });
            if (val === undefined) return;
            state.searchText = val.trim();
            await context.workspaceState.update('roadmap.searchText', state.searchText);
            rebuildModel();
        }),
        vscode.commands.registerCommand('roadmap.clearFilter', async () => {
            state.searchText = '';
            await context.workspaceState.update('roadmap.searchText', '');
            rebuildModel();
        }),
        vscode.commands.registerCommand('roadmap.switchRepository', async () => {
            const val = await vscode.window.showInputBox({
                prompt: 'Repositorio GitHub (owner/repo). Vacío = autodetectar del workspace.',
                value: getConfig().repository || (state.repo ? state.repo.nameWithOwner : ''),
                placeHolder: 'owner/repo',
            });
            if (val === undefined) return;
            await vscode.workspace.getConfiguration('roadmap').update(
                'repository',
                val.trim(),
                vscode.ConfigurationTarget.Workspace
            );
            state.repo = null;
            await refresh();
        }),
        vscode.commands.registerCommand('roadmap.openPreview', async (arg) => {
            const issue = resolveIssueFromArg(arg, state);
            if (!issue) return;
            await previewManager.show(issue.number);
        }),
        vscode.commands.registerCommand('roadmap.openInBrowser', async (arg) => {
            const issue = resolveIssueFromArg(arg, state);
            if (issue && issue.url) {
                await vscode.env.openExternal(vscode.Uri.parse(issue.url));
            }
        }),
        vscode.commands.registerCommand('roadmap.copyImplementCmd', (arg) =>
            copyCommand(arg, 'implementCommandTemplate', 'implementar')
        ),
        vscode.commands.registerCommand('roadmap.copyGrillCmd', (arg) =>
            copyCommand(arg, 'grillCommandTemplate', 'grilling')
        ),
        vscode.commands.registerCommand('roadmap.copyTriageCmd', (arg) =>
            copyCommand(arg, 'triageCommandTemplate', 'triage')
        ),
        vscode.commands.registerCommand('roadmap.copyNotesToTicketsCmd', (arg) =>
            copyCommand(arg, 'notesToTicketsCommandTemplate', 'procesar notas')
        ),
        vscode.commands.registerCommand('roadmap.copyIssueRef', async (arg) => {
            const issue = resolveIssueFromArg(arg, state);
            if (!issue) return;
            const text = `#${issue.number} ${issue.title}`;
            await vscode.env.clipboard.writeText(text);
            vscode.window.showInformationMessage(`Copiado: ${text}`);
        }),
        vscode.commands.registerCommand('roadmap.toggleInProgress', toggleInProgress),
        vscode.commands.registerCommand('roadmap.commentIssue', commentOnIssue),
        vscode.commands.registerCommand('roadmap.closeIssue', closeTargetIssue),
        vscode.commands.registerCommand('roadmap.reopenIssue', reopenTargetIssue),
        vscode.commands.registerCommand('roadmap.toggleChecklistItem', async (element) => {
            if (!element || !element.issue || !element.item) return;
            await toggleChecklist({
                issue: element.issue,
                lineIndex: element.item.lineIndex,
                checked: !element.item.checked,
            });
        })
    );

    const scheduler = createRefreshScheduler({
        getCooldownMs: () => Math.max(5, getConfig().refreshCooldownSeconds) * 1000,
        isLoading: () => state.loading,
        onTrigger: () => {
            refresh({ silent: true });
        },
    });

    let gitWatchers = [];
    let gitRefreshDebounceTimer = null;
    const disposeGitWatchers = () => {
        if (gitRefreshDebounceTimer) {
            clearTimeout(gitRefreshDebounceTimer);
            gitRefreshDebounceTimer = null;
        }
        for (const w of gitWatchers) {
            w.dispose();
        }
        gitWatchers = [];
    };

    const scheduleLocalGitRefresh = () => {
        if (gitRefreshDebounceTimer) {
            clearTimeout(gitRefreshDebounceTimer);
        }
        gitRefreshDebounceTimer = setTimeout(() => {
            gitRefreshDebounceTimer = null;
            refreshGit({ silent: true });
        }, 400);
    };

    const setupGitWatchers = () => {
        disposeGitWatchers();
        if (!getConfig().refreshOnGitChange) return;
        const folders = vscode.workspace.workspaceFolders || [];
        const onGitHeadEvent = () => {
            if (getConfig().refreshOnGitChange) {
                scheduleLocalGitRefresh();
                scheduler.requestRefresh({ reason: 'git', debounceMs: 1500 });
            }
        };
        const onGitIndexEvent = () => {
            if (getConfig().refreshOnGitChange) {
                scheduleLocalGitRefresh();
            }
        };
        for (const folder of folders) {
            const headPattern = new vscode.RelativePattern(folder, '.git/{HEAD,logs/HEAD,FETCH_HEAD}');
            const headWatcher = vscode.workspace.createFileSystemWatcher(headPattern, false, false, true);
            headWatcher.onDidChange(onGitHeadEvent);
            headWatcher.onDidCreate(onGitHeadEvent);
            gitWatchers.push(headWatcher);

            const indexPattern = new vscode.RelativePattern(folder, '.git/index');
            const indexWatcher = vscode.workspace.createFileSystemWatcher(indexPattern, false, false, true);
            indexWatcher.onDidChange(onGitIndexEvent);
            indexWatcher.onDidCreate(onGitIndexEvent);
            gitWatchers.push(indexWatcher);
        }
    };

    let timer = null;
    const setupTimer = () => {
        if (timer) {
            clearInterval(timer);
            timer = null;
        }
        const mins = getConfig().autoRefreshMinutes;
        if (mins > 0) {
            timer = setInterval(() => {
                refresh({ silent: true });
            }, mins * 60 * 1000);
        }
    };
    setupTimer();
    setupGitWatchers();

    context.subscriptions.push(
        scheduler,
        vscode.window.onDidChangeWindowState((e) => {
            if (e.focused && getConfig().refreshOnWindowFocus) {
                scheduler.requestRefresh({ reason: 'focus', debounceMs: 0 });
            }
        }),
        vscode.workspace.onDidChangeWorkspaceFolders(() => {
            setupGitWatchers();
        }),
        vscode.workspace.onDidChangeConfiguration((e) => {
            if (e.affectsConfiguration('roadmap')) {
                rebuildModel();
                if (
                    e.affectsConfiguration('roadmap.baseBranch')
                    || e.affectsConfiguration('roadmap.integrationMaxCommits')
                ) {
                    refreshGit({ silent: true });
                }
                setupTimer();
                setupGitWatchers();
            }
        }),
        {
            dispose: () => {
                if (timer) clearInterval(timer);
                disposeGitWatchers();
            },
        }
    );

    // Carga inicial automática
    refresh({ silent: true });
}

function deactivate() {
    // Limpieza manejada por context.subscriptions
}

module.exports = {
    activate,
    deactivate,
};
