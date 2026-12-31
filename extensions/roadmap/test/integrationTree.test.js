'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const EXT_ROOT = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(EXT_ROOT, 'package.json'), 'utf8'));

test('package.json declara vista, comandos, menús y configuración de Línea de Integración', () => {
    assert.ok(
        pkg.activationEvents.includes('onView:roadmap.integration'),
        'Falta onView:roadmap.integration en activationEvents'
    );

    const views = pkg.contributes.views.roadmap;
    const integrationView = views.find((v) => v.id === 'roadmap.integration');
    assert.ok(integrationView, 'Falta vista roadmap.integration en contributes.views.roadmap');
    assert.equal(integrationView.name, 'Línea de Integración');
    assert.equal(integrationView.contextualTitle, 'Línea de Integración');

    const openCmd = pkg.contributes.commands.find((c) => c.command === 'roadmap.openIntegrationPanel');
    assert.ok(openCmd, 'Falta comando roadmap.openIntegrationPanel');
    assert.equal(openCmd.title, 'Abrir Línea de Integración');
    assert.equal(openCmd.icon, '$(git-branch)');

    const viewCmd = pkg.contributes.commands.find((c) => c.command === 'roadmap.viewInIntegration');
    assert.ok(viewCmd, 'Falta comando roadmap.viewInIntegration');
    assert.equal(viewCmd.title, 'Ver en Línea de Integración');

    const titleMenus = pkg.contributes.menus['view/title'];
    const openInTitle = titleMenus.find(
        (m) => m.command === 'roadmap.openIntegrationPanel' && m.when === 'view == roadmap.integration'
    );
    assert.ok(openInTitle, 'Falta botón roadmap.openIntegrationPanel en view/title de roadmap.integration');

    const ctxMenus = pkg.contributes.menus['view/item/context'];
    const viewInCtx = ctxMenus.find((m) => m.command === 'roadmap.viewInIntegration');
    assert.ok(viewInCtx, 'Falta roadmap.viewInIntegration en view/item/context');
    assert.match(viewInCtx.when, /viewItem\s*=~\s*\/\^issue\//);
    assert.match(viewInCtx.when, /viewItem\s*==\s*milestoneNode/);

    const props = pkg.contributes.configuration.properties;
    assert.equal(props['roadmap.baseBranch'].type, 'string');
    assert.equal(props['roadmap.baseBranch'].default, '');
    assert.equal(props['roadmap.integrationMaxCommits'].type, 'number');
    assert.equal(props['roadmap.integrationMaxCommits'].default, 100);
    assert.equal(props['roadmap.integrationMaxCommits'].minimum, 1);
});

function makeIntegrationModel(overrides = {}) {
    const summary = {
        currentBranch: 'main',
        baseBranch: 'main',
        baseRef: 'origin/main',
        hasRemoteBase: true,
        aheadCount: 0,
        behindCount: 0,
        workingTreeCount: 0,
        dirty: false,
        pendingShipTickets: [],
        pendingCommitCount: 0,
        totalCommits: 5,
        truncated: false,
        maxCommits: 100,
        recentIntegrated: [],
        ...(overrides.summary || {}),
    };
    return {
        stages: overrides.stages || [],
        refs: overrides.refs || [],
        summary,
    };
}

test('buildIntegrationTreeNodes maneja loading, error y repositorio no-Git', () => {
    const { buildIntegrationTreeNodes } = require('../src/integrationTree');

    const loadingNodes = buildIntegrationTreeNodes(null, { loading: true });
    assert.equal(loadingNodes.length, 1);
    assert.equal(loadingNodes[0].kind, 'message');
    assert.match(loadingNodes[0].label, /leyendo|cargando/i);

    const errorNodes = buildIntegrationTreeNodes(null, { error: 'git no encontrado' });
    assert.equal(errorNodes.length, 1);
    assert.equal(errorNodes[0].kind, 'message');
    assert.match(errorNodes[0].label, /git no encontrado/i);

    const nonGitNodes = buildIntegrationTreeNodes(
        makeIntegrationModel({
            summary: {
                currentBranch: '',
                baseBranch: '',
                baseRef: '',
                totalCommits: 0,
                dirty: false,
            },
        }),
        { isGitRepo: false }
    );
    assert.equal(nonGitNodes.length, 1);
    assert.equal(nonGitNodes[0].kind, 'message');
    assert.match(nonGitNodes[0].label, /no es un repositorio git/i);
});

test('buildIntegrationTreeNodes renderiza repo limpio y sincronizado con acción para abrir panel', () => {
    const { buildIntegrationTreeNodes } = require('../src/integrationTree');
    const nodes = buildIntegrationTreeNodes(makeIntegrationModel());

    const status = nodes.find((n) => n.kind === 'status');
    assert.ok(status, 'Debe incluir nodo de estado de rama');
    assert.equal(status.label, 'main');
    assert.match(status.description, /al día/i);
    assert.match(status.description, /origin\/main/);

    assert.ok(!nodes.some((n) => n.kind === 'working-tree'), 'No debe mostrar working tree si está limpio');

    const pendingGroup = nodes.find((n) => n.kind === 'group' && n.id === 'pending-ship');
    assert.ok(pendingGroup, 'Debe incluir grupo pending-ship');
    assert.equal(pendingGroup.description, '0');
    assert.equal(pendingGroup.children.length, 1);
    assert.equal(pendingGroup.children[0].kind, 'message');

    const action = nodes.find((n) => n.kind === 'action');
    assert.ok(action, 'Debe incluir nodo de acción para abrir el panel');
    assert.equal(action.command.command, 'roadmap.openIntegrationPanel');
    assert.equal(action.label, 'Abrir Línea de Integración');
});

test('buildIntegrationTreeNodes renderiza ahead/behind, working tree sucio con archivos, pendientes de /ship y recientes', () => {
    const { buildIntegrationTreeNodes } = require('../src/integrationTree');
    const model = makeIntegrationModel({
        stages: [
            {
                id: 'working-tree',
                stageKind: 'working-tree',
                integrationStage: 'in-work',
                workingTree: {
                    dirty: true,
                    staged: [{ status: 'M', path: 'src/a.js' }],
                    unstaged: [{ status: 'M', path: 'src/b.js' }],
                    untracked: [{ status: '?', path: 'test/c.test.js' }],
                    totalCount: 3,
                },
            },
        ],
        summary: {
            currentBranch: 'feat/fase-2-t12',
            baseRef: 'origin/main',
            aheadCount: 4,
            behindCount: 2,
            dirty: true,
            workingTreeCount: 3,
            pendingCommitCount: 5,
            pendingShipTickets: [
                {
                    issueNumber: 12,
                    title: 'Vista lateral',
                    milestone: { number: 2, title: 'Fase 2', state: 'OPEN' },
                    commitCount: 3,
                    branchName: 'feat/fase-2-t12',
                    commits: [{ sha: 'aaa' }, { sha: 'bbb' }, { sha: 'ccc' }],
                },
            ],
            recentIntegrated: [
                {
                    stageKind: 'ticket',
                    issueNumber: 10,
                    title: 'Núcleo Git',
                    label: '#10 Núcleo Git',
                    headSha: '1234567abcdef',
                    commitCount: 2,
                    isRetro: false,
                },
                {
                    stageKind: 'milestone-marker',
                    issueNumber: null,
                    title: 'Milestone: Fase 1',
                    label: 'Milestone: Fase 1',
                    milestone: { number: 1, title: 'Fase 1', state: 'CLOSED' },
                    headSha: 'abcdef1234567',
                    commitCount: 0,
                    isRetro: false,
                },
            ],
            truncated: true,
            maxCommits: 100,
        },
    });

    const nodes = buildIntegrationTreeNodes(model, { error: 'fetch temporalmente falló' });

    const status = nodes.find((n) => n.kind === 'status');
    assert.equal(status.label, 'feat/fase-2-t12');
    assert.match(status.description, /↑4/);
    assert.match(status.description, /↓2/);
    assert.match(status.description, /origin\/main/);

    const errMsg = nodes.find((n) => n.kind === 'message' && /fetch temporalmente falló/.test(n.label));
    assert.ok(errMsg, 'Debe incluir aviso si falló el último refresco Git teniendo datos previos');

    const wt = nodes.find((n) => n.kind === 'working-tree');
    assert.ok(wt, 'Debe incluir nodo working-tree');
    assert.match(wt.description, /3 archivos/);
    assert.equal(wt.children.length, 3);
    assert.equal(wt.children[0].label, 'src/a.js');
    assert.equal(wt.children[2].label, 'test/c.test.js');

    const pendingGroup = nodes.find((n) => n.kind === 'group' && n.id === 'pending-ship');
    assert.ok(pendingGroup);
    assert.equal(pendingGroup.description, '1');
    const ticketNode = pendingGroup.children[0];
    assert.equal(ticketNode.kind, 'ticket');
    assert.equal(ticketNode.issueNumber, 12);
    assert.equal(ticketNode.label, '#12 Vista lateral');
    assert.match(ticketNode.description, /3 commits/);
    assert.match(ticketNode.description, /feat\/fase-2-t12/);
    assert.equal(ticketNode.command.command, 'roadmap.viewInIntegration');

    const recentGroup = nodes.find((n) => n.kind === 'group' && n.id === 'recent-integrated');
    assert.ok(recentGroup);
    assert.equal(recentGroup.children.length, 2);
    assert.equal(recentGroup.children[0].issueNumber, 10);
    assert.equal(recentGroup.children[0].label, '#10 Núcleo Git');
    assert.equal(recentGroup.children[1].label, 'Milestone: Fase 1');
    assert.equal(recentGroup.children[1].command.command, 'roadmap.viewInIntegration');

    const action = nodes.find((n) => n.kind === 'action');
    assert.match(action.description, /100/);
});

test('IntegrationTreeProvider funciona sin require("vscode") a nivel de módulo', () => {
    const { IntegrationTreeProvider } = require('../src/integrationTree');

    class FakeEmitter {
        constructor() {
            this.event = () => ({ dispose() {} });
        }
        fire() {}
    }
    class FakeTreeItem {
        constructor(label, collapsibleState) {
            this.label = label;
            this.collapsibleState = collapsibleState;
        }
    }
    class FakeThemeIcon {
        constructor(id, color) {
            this.id = id;
            this.color = color;
        }
    }
    class FakeThemeColor {
        constructor(id) {
            this.id = id;
        }
    }

    const fakeVscode = {
        EventEmitter: FakeEmitter,
        TreeItem: FakeTreeItem,
        ThemeIcon: FakeThemeIcon,
        ThemeColor: FakeThemeColor,
        TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    };

    const state = {
        integrationModel: makeIntegrationModel({
            summary: {
                currentBranch: 'main',
                aheadCount: 1,
                pendingShipTickets: [
                    { issueNumber: 12, title: 'T3', commitCount: 1, branchName: 'main' },
                ],
            },
        }),
        gitLoading: false,
        integrationError: null,
        gitState: { isGitRepo: true },
    };

    const provider = new IntegrationTreeProvider(() => state, fakeVscode);
    const roots = provider.getChildren();
    assert.ok(roots.length >= 3);

    const statusItem = provider.getTreeItem(roots[0]);
    assert.equal(statusItem.label, 'main');
    assert.equal(statusItem.contextValue, 'integrationStatus');

    const pendingGroup = roots.find((n) => n.id === 'pending-ship');
    const groupItem = provider.getTreeItem(pendingGroup);
    assert.equal(groupItem.collapsibleState, 2);
    const groupChildren = provider.getChildren(pendingGroup);
    assert.equal(groupChildren.length, 1);
    const ticketItem = provider.getTreeItem(groupChildren[0]);
    assert.equal(ticketItem.contextValue, 'integrationTicket');
});
