'use strict';

const DEFAULT_CONFIG = {
    humanGateLabels: ['ready-for-human'],
    inProgressLabel: 'in-progress',
    blockedLabel: 'blocked',
    triageLabels: ['needs-triage', 'needs-info'],
    readyForAgentLabel: 'ready-for-agent',
    reviewNotesLabel: 'nota-revision',
    implementCommandTemplate: '/implement #{number}',
    grillCommandTemplate: '/grill-with-docs #{number}',
    triageCommandTemplate: '/triage #{number}',
    notesToTicketsCommandTemplate: '/tickets-from-notes',
    showClosed: false,
    showChecklists: true,
    searchText: '',
    baseBranch: '',
    integrationMaxCommits: 100,
};

const CHECKLIST_RE = /^(\s*[-*]\s+)\[([ xX])\]\s+(.*)$/;

function parseChecklist(body) {
    if (!body) return [];
    const lines = String(body).split(/\r?\n/);
    const items = [];
    let inFence = false;

    for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        if (/^\s*```/.test(line)) {
            inFence = !inFence;
            continue;
        }
        if (inFence) continue;
        const match = line.match(CHECKLIST_RE);
        if (match) {
            items.push({
                index: items.length,
                lineIndex: i,
                text: match[3].trim(),
                checked: match[2].toLowerCase() === 'x',
            });
        }
    }
    return items;
}

function labelNamesOf(issue) {
    return (issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name));
}

function classifyIssue(issue, childIssues = [], rawConfig = {}) {
    const cfg = { ...DEFAULT_CONFIG, ...rawConfig };
    const labels = labelNamesOf(issue);
    const labelSet = new Set(labels);

    const openBlockers = (issue.blockedBy || []).filter((b) => b && b.state === 'OPEN');
    const openBlocking = (issue.blocking || []).filter((b) => b && b.state === 'OPEN');
    const checklist = parseChecklist(issue.body);
    const checklistDone = checklist.filter((c) => c.checked).length;

    const openChildren = childIssues.filter((c) => c.state === 'OPEN');
    const closedChildren = childIssues.filter((c) => c.state !== 'OPEN');

    const hasHumanGate = cfg.humanGateLabels.some((lbl) => labelSet.has(lbl));
    const hasInProgress = cfg.inProgressLabel ? labelSet.has(cfg.inProgressLabel) : false;
    const hasBlockedLabel = cfg.blockedLabel ? labelSet.has(cfg.blockedLabel) : false;
    const hasTriage = cfg.triageLabels.some((lbl) => labelSet.has(lbl));
    const isReadyForAgent = cfg.readyForAgentLabel ? labelSet.has(cfg.readyForAgentLabel) : false;
    const hasReviewNotes = cfg.reviewNotesLabel ? labelSet.has(cfg.reviewNotesLabel) : false;

    const totalSub = childIssues.length > 0
        ? childIssues.length
        : (issue.subIssuesSummary ? issue.subIssuesSummary.total : 0);
    const doneSub = childIssues.length > 0
        ? closedChildren.length
        : (issue.subIssuesSummary ? issue.subIssuesSummary.completed : 0);

    let category = 'frontier';
    if (issue.state !== 'OPEN') {
        category = issue.stateReason === 'NOT_PLANNED' ? 'closed-not-planned' : 'closed';
    } else if (hasReviewNotes) {
        category = 'review-notes';
    } else if (hasHumanGate) {
        category = 'human-gate';
    } else if (hasInProgress) {
        category = 'in-progress';
    } else if (openBlockers.length > 0 || hasBlockedLabel) {
        category = 'blocked';
    } else if (hasTriage) {
        category = 'needs-triage';
    } else if (openChildren.length > 0 || totalSub > 0) {
        category = 'container';
    }

    const isReadyToClose = issue.state === 'OPEN' && totalSub > 0 && openChildren.length === 0 && doneSub >= totalSub;

    return {
        category,
        labels,
        isReadyForAgent,
        isInProgress: hasInProgress,
        isReviewNotes: hasReviewNotes,
        isReadyToClose,
        openBlockers,
        openBlocking,
        checklist,
        checklistDone,
        checklistPending: checklist.length - checklistDone,
        checklistTotal: checklist.length,
        subTotal: totalSub,
        subDone: doneSub,
        openChildrenCount: openChildren.length,
    };
}

function matchesSearch(issue, query) {
    if (!query) return true;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    if (`#${issue.number}`.includes(q) || String(issue.number) === q) return true;
    if ((issue.title || '').toLowerCase().includes(q)) return true;
    if (issue.milestone && (issue.milestone.title || '').toLowerCase().includes(q)) return true;
    const labels = labelNamesOf(issue);
    if (labels.some((l) => l.toLowerCase().includes(q))) return true;
    return false;
}

function compareByStateAndNumber(a, b, metaMap) {
    const order = {
        frontier: 0,
        'in-progress': 1,
        'human-gate': 2,
        container: 3,
        blocked: 4,
        'needs-triage': 5,
        'review-notes': 6,
        closed: 7,
        'closed-not-planned': 8,
    };
    const ma = metaMap.get(a.number);
    const mb = metaMap.get(b.number);
    const oa = order[ma.category] ?? 9;
    const ob = order[mb.category] ?? 9;
    if (oa !== ob) return oa - ob;
    return a.number - b.number;
}

function buildIssueNode(issue, childrenMap, metaMap, options, visited = new Set()) {
    if (visited.has(issue.number)) {
        return null;
    }
    const nextVisited = new Set(visited);
    nextVisited.add(issue.number);

    const meta = metaMap.get(issue.number);
    const rawChildren = childrenMap.get(issue.number) || [];
    const childNodes = [];

    for (const child of rawChildren) {
        if (metaMap.get(child.number).isReviewNotes) continue;
        const node = buildIssueNode(child, childrenMap, metaMap, options, nextVisited);
        if (node) {
            childNodes.push(node);
        }
    }

    childNodes.sort((a, b) => compareByStateAndNumber(a.issue, b.issue, metaMap));

    const visibleChildren = options.showClosed
        ? childNodes
        : childNodes.filter((c) => c.issue.state === 'OPEN' || c.hasMatchingDescendant);

    const selfMatches = matchesSearch(issue, options.searchText);
    const hasMatchingDescendant = childNodes.some((c) => c.matches || c.hasMatchingDescendant);

    if (options.searchText && !selfMatches && !hasMatchingDescendant) {
        return null;
    }

    if (!options.showClosed && issue.state !== 'OPEN' && !hasMatchingDescendant) {
        return null;
    }

    const totalSub = rawChildren.length > 0 ? rawChildren.length : meta.subTotal;
    const doneSub = rawChildren.length > 0
        ? rawChildren.filter((c) => c.state !== 'OPEN').length
        : meta.subDone;

    return {
        kind: 'issue',
        issue,
        meta: {
            ...meta,
            subTotal: totalSub,
            subDone: doneSub,
        },
        children: options.searchText ? childNodes.filter((c) => c.matches || c.hasMatchingDescendant) : visibleChildren,
        matches: selfMatches,
        hasMatchingDescendant,
    };
}

function buildRoadmapModel(data, rawOptions = {}) {
    const options = { ...DEFAULT_CONFIG, ...rawOptions };
    const issues = (data && Array.isArray(data.issues)) ? data.issues : [];
    const rawMilestones = (data && Array.isArray(data.milestones)) ? data.milestones : [];

    const issueMap = new Map();
    for (const issue of issues) {
        issueMap.set(issue.number, issue);
    }

    const childrenMap = new Map();
    for (const issue of issues) {
        if (issue.parentNumber && issueMap.has(issue.parentNumber) && issue.parentNumber !== issue.number) {
            if (!childrenMap.has(issue.parentNumber)) {
                childrenMap.set(issue.parentNumber, []);
            }
            childrenMap.get(issue.parentNumber).push(issue);
        }
    }

    const metaMap = new Map();
    for (const issue of issues) {
        metaMap.set(issue.number, classifyIssue(issue, childrenMap.get(issue.number) || [], options));
    }

    const frontier = [];
    const inProgress = [];
    const humanGates = [];
    const triage = [];
    const reviewNotes = [];

    for (const issue of issues) {
        if (issue.state !== 'OPEN') continue;
        if (options.searchText && !matchesSearch(issue, options.searchText)) continue;
        const meta = metaMap.get(issue.number);
        const item = { kind: 'issue', issue, meta, children: [] };

        if (meta.category === 'review-notes') {
            reviewNotes.push(item);
        } else if (meta.category === 'frontier') {
            frontier.push(item);
        } else if (meta.category === 'in-progress') {
            inProgress.push(item);
        } else if (meta.category === 'human-gate') {
            humanGates.push(item);
        } else if (meta.category === 'needs-triage') {
            triage.push(item);
        }
    }

    frontier.sort((a, b) => {
        if (a.meta.isReadyForAgent !== b.meta.isReadyForAgent) {
            return a.meta.isReadyForAgent ? -1 : 1;
        }
        const ma = a.issue.milestone ? a.issue.milestone.number : 9999;
        const mb = b.issue.milestone ? b.issue.milestone.number : 9999;
        if (ma !== mb) return ma - mb;
        return a.issue.number - b.issue.number;
    });

    humanGates.sort((a, b) => {
        const diff = b.meta.openBlocking.length - a.meta.openBlocking.length;
        return diff !== 0 ? diff : a.issue.number - b.issue.number;
    });

    inProgress.sort((a, b) => a.issue.number - b.issue.number);
    triage.sort((a, b) => a.issue.number - b.issue.number);
    reviewNotes.sort((a, b) => a.issue.number - b.issue.number);

    const milestoneBuckets = new Map();
    for (const ms of rawMilestones) {
        milestoneBuckets.set(ms.number, {
            milestone: ms,
            allIssues: [],
            roots: [],
        });
    }

    const noMilestoneKey = 0;
    const noMilestoneBucket = {
        milestone: { number: 0, title: 'Sin milestone', state: 'OPEN', openIssues: { totalCount: 0 }, closedIssues: { totalCount: 0 } },
        allIssues: [],
        roots: [],
    };

    for (const issue of issues) {
        const meta = metaMap.get(issue.number);
        if (meta.isReviewNotes) {
            continue;
        }
        const msKey = issue.milestone ? issue.milestone.number : noMilestoneKey;
        const bucket = msKey === noMilestoneKey
            ? noMilestoneBucket
            : (milestoneBuckets.get(msKey) || {
                milestone: { ...issue.milestone, openIssues: { totalCount: 0 }, closedIssues: { totalCount: 0 } },
                allIssues: [],
                roots: [],
            });
        if (msKey !== noMilestoneKey && !milestoneBuckets.has(msKey)) {
            milestoneBuckets.set(msKey, bucket);
        }
        bucket.allIssues.push(issue);

        const parent = issue.parentNumber ? issueMap.get(issue.parentNumber) : null;
        const parentMsKey = parent && parent.milestone ? parent.milestone.number : (parent ? noMilestoneKey : null);
        if (!parent || parentMsKey !== msKey) {
            bucket.roots.push(issue);
        }
    }

    const sortedBuckets = Array.from(milestoneBuckets.values())
        .sort((a, b) => a.milestone.number - b.milestone.number);
    if (noMilestoneBucket.allIssues.length > 0) {
        sortedBuckets.push(noMilestoneBucket);
    }

    const milestoneNodes = [];
    for (const bucket of sortedBuckets) {
        const openCount = bucket.allIssues.filter((i) => i.state === 'OPEN').length;
        const closedCount = bucket.allIssues.length - openCount;
        const totalCount = bucket.allIssues.length;
        const percent = totalCount > 0 ? Math.round((closedCount / totalCount) * 100) : 0;
        const frontierCount = bucket.allIssues.filter((i) => metaMap.get(i.number).category === 'frontier').length;
        const blockedCount = bucket.allIssues.filter((i) => metaMap.get(i.number).category === 'blocked').length;

        const children = [];
        for (const root of bucket.roots) {
            const node = buildIssueNode(root, childrenMap, metaMap, options, new Set());
            if (node) {
                children.push(node);
            }
        }
        children.sort((a, b) => compareByStateAndNumber(a.issue, b.issue, metaMap));

        if (!options.showClosed && openCount === 0 && children.length === 0) {
            continue;
        }
        if (options.searchText && children.length === 0) {
            continue;
        }

        milestoneNodes.push({
            kind: 'milestone',
            milestone: bucket.milestone,
            openCount,
            closedCount,
            totalCount,
            percent,
            frontierCount,
            blockedCount,
            children,
        });
    }

    const openTotal = issues.filter((i) => i.state === 'OPEN').length;
    const closedTotal = issues.length - openTotal;
    const reviewNotesPendingCount = reviewNotes.reduce((sum, item) => sum + item.meta.checklistPending, 0);

    return {
        repository: data ? data.repository : null,
        fetchedAt: data ? data.fetchedAt : null,
        summary: {
            total: issues.length,
            open: openTotal,
            closed: closedTotal,
            frontierCount: frontier.length,
            inProgressCount: inProgress.length,
            humanGatesCount: humanGates.length,
            triageCount: triage.length,
            reviewNotesCount: reviewNotes.length,
            reviewNotesPendingCount,
        },
        frontierGroups: [
            { kind: 'group', id: 'frontier', label: 'Frontera Activa — Listos hoy', items: frontier },
            { kind: 'group', id: 'in-progress', label: 'En Progreso', items: inProgress },
            { kind: 'group', id: 'human-gate', label: 'Puertas Humanas', items: humanGates },
            { kind: 'group', id: 'needs-triage', label: 'Por Clasificar (Triage)', items: triage },
            { kind: 'group', id: 'review-notes', label: 'Bandejas de Notas', items: reviewNotes },
        ],
        milestoneNodes,
        issueMap,
        metaMap,
        childrenMap,
    };
}

module.exports = {
    DEFAULT_CONFIG,
    parseChecklist,
    classifyIssue,
    matchesSearch,
    buildRoadmapModel,
};
