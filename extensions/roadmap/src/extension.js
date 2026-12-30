'use strict';

const vscode = require('vscode');
const gh = require('./githubClient');
const { buildRoadmapModel, DEFAULT_CONFIG } = require('./loadRoadmapCore');
const { FrontierTreeProvider, RoadmapTreeProvider } = require('./treeProviders');
const { IssuePreviewManager } = require('./issuePreview');
const { createRefreshScheduler } = require('./refreshScheduler');

function getWorkspaceCwd() {
    const folders = vscode.workspace.workspaceFolders;
    if (folders && folders.length > 0) {
        return folders[0].uri.fsPath;
    }
    return process.cwd();
}

function getConfig() {
    const cfg = vscode.workspace.getConfiguration('roadmap');
    return {
        repository: (cfg.get('repository') || '').trim(),
        showChecklists: cfg.get('showChecklists', DEFAULT_CONFIG.showChecklists),
        autoRefreshMinutes: Number(cfg.get('autoRefreshMinutes', 5)),
        refreshOnWindowFocus: cfg.get('refreshOnWindowFocus', true),
        refreshOnGitChange: cfg.get('refreshOnGitChange', true),
        refreshCooldownSeconds: Number(cfg.get('refreshCooldownSeconds', 30)),
        implementCommandTemplate: cfg.get('implementCommandTemplate', '/implement #{number}'),
        grillCommandTemplate: cfg.get('grillCommandTemplate', '/grill-with-docs #{number}'),
        triageCommandTemplate: cfg.get('triageCommandTemplate', '/triage #{number}'),
        notesToTicketsCommandTemplate: cfg.get('notesToTicketsCommandTemplate', '/notas-a-tickets'),
        humanGateLabels: cfg.get('humanGateLabels', DEFAULT_CONFIG.humanGateLabels),
        inProgressLabel: cfg.get('inProgressLabel', DEFAULT_CONFIG.inProgressLabel),
        blockedLabel: cfg.get('blockedLabel', DEFAULT_CONFIG.blockedLabel),
        triageLabels: cfg.get('triageLabels', DEFAULT_CONFIG.triageLabels),
        readyForAgentLabel: cfg.get('readyForAgentLabel', DEFAULT_CONFIG.readyForAgentLabel),
        reviewNotesLabel: cfg.get('reviewNotesLabel', DEFAULT_CONFIG.reviewNotesLabel),
    };
}

function applyTemplate(template, issue) {
    return String(template || '/implement #{number}')
        .replaceAll('{number}', String(issue.number))
        .replaceAll('{title}', String(issue.title || ''))
        .replaceAll('{url}', String(issue.url || ''));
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

function activate(context) {
    const state = {
        rawData: null,
        model: null,
        repo: null,
        loading: false,
        error: null,
        showClosed: context.workspaceState.get('roadmap.showClosed', vscode.workspace.getConfiguration('roadmap').get('showClosed', false)),
        searchText: context.workspaceState.get('roadmap.searchText', ''),
        showChecklists: getConfig().showChecklists,
    };

    const frontierProvider = new FrontierTreeProvider(() => state);
    const roadmapProvider = new RoadmapTreeProvider(() => state);

    const frontierView = vscode.window.createTreeView('roadmap.frontier', {
        treeDataProvider: frontierProvider,
        showCollapseAll: true,
    });
    const roadmapView = vscode.window.createTreeView('roadmap.roadmap', {
        treeDataProvider: roadmapProvider,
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
        updateContextKeys();
        frontierProvider.refresh();
        roadmapProvider.refresh();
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
        const text = applyTemplate(cfg[templateKey], issue);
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

    context.subscriptions.push(
        frontierView,
        roadmapView,
        previewManager,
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
    const disposeGitWatchers = () => {
        for (const w of gitWatchers) {
            w.dispose();
        }
        gitWatchers = [];
    };

    const setupGitWatchers = () => {
        disposeGitWatchers();
        if (!getConfig().refreshOnGitChange) return;
        const folders = vscode.workspace.workspaceFolders || [];
        const onGitEvent = () => {
            if (getConfig().refreshOnGitChange) {
                scheduler.requestRefresh({ reason: 'git', debounceMs: 1500 });
            }
        };
        for (const folder of folders) {
            const pattern = new vscode.RelativePattern(folder, '.git/{HEAD,logs/HEAD,FETCH_HEAD}');
            const watcher = vscode.workspace.createFileSystemWatcher(pattern, false, false, true);
            watcher.onDidChange(onGitEvent);
            watcher.onDidCreate(onGitEvent);
            gitWatchers.push(watcher);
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
