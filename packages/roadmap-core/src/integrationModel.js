'use strict';

const { DEFAULT_CONFIG } = require('./treeModel');

const ISSUE_REF_RE = /(?<![\w&])#(\d+)\b/g;
const RETRO_RE = /\bretro\b/i;
const BRANCH_PREFIXED_ISSUE_RE = /(?:^|[/-])(?:issue[-/]|t)(\d+)(?:$|[-_/])/i;
const BRANCH_LEADING_ISSUE_RE = /(?:^|\/)(\d+)(?:[-_/]|$)/;
const MAX_RECENT_INTEGRATED = 8;

function lookup(map, key) {
    if (!map) return undefined;
    if (map instanceof Map) return map.get(key);
    return undefined;
}

function hasKey(map, key) {
    if (!map) return false;
    if (map instanceof Map) return map.has(key);
    return false;
}

function extractIssueRefs(text, issueMap, metaMap) {
    if (!text) return [];
    const raw = String(text);
    const seen = new Set();
    const candidates = [];

    for (const match of raw.matchAll(ISSUE_REF_RE)) {
        const num = Number.parseInt(match[1], 10);
        if (!Number.isInteger(num) || num <= 0 || seen.has(num)) continue;
        seen.add(num);
        if (issueMap && !hasKey(issueMap, num)) continue;
        candidates.push(num);
    }

    if (candidates.length <= 1) {
        return candidates;
    }

    const leaves = candidates.filter((num) => {
        const isParentInSet = candidates.some((other) => {
            if (other === num) return false;
            const otherIssue = lookup(issueMap, other);
            return otherIssue && otherIssue.parentNumber === num;
        });
        if (isParentInSet) return false;

        const meta = lookup(metaMap, num);
        if (meta && (meta.category === 'container' || meta.subTotal > 0)) {
            return false;
        }
        return true;
    });

    return leaves.length > 0 ? leaves : candidates;
}

function extractBranchIssueRefs(branchName, issueMap) {
    if (!branchName || typeof branchName !== 'string') return [];
    const clean = branchName.trim().replace(/^origin\//, '');
    if (!clean || clean === 'HEAD') return [];

    const match = clean.match(BRANCH_PREFIXED_ISSUE_RE) || clean.match(BRANCH_LEADING_ISSUE_RE);
    if (!match) return [];

    const num = Number.parseInt(match[1], 10);
    if (!Number.isInteger(num) || num <= 0) return [];
    if (issueMap && !hasKey(issueMap, num)) return [];
    return [num];
}

function parseDecorationBranches(decorations, baseBranch, baseRef) {
    if (!Array.isArray(decorations)) return [];
    const baseSet = new Set([baseBranch, baseRef, baseBranch ? `origin/${baseBranch}` : ''].filter(Boolean));
    const names = [];

    for (const raw of decorations) {
        if (!raw || typeof raw !== 'string') continue;
        let dec = raw.trim();
        if (dec.startsWith('tag:')) continue;
        if (dec.startsWith('HEAD -> ')) {
            dec = dec.slice('HEAD -> '.length).trim();
        }
        if (!dec || dec === 'HEAD' || dec === 'origin/HEAD') continue;
        if (baseSet.has(dec)) continue;
        names.push(dec);
    }

    // Prefer local branch names over origin/* duplicates.
    names.sort((a, b) => Number(a.startsWith('origin/')) - Number(b.startsWith('origin/')));
    return names;
}

function classifyCommitStage(commit) {
    if (!commit) return 'branch';
    if (commit.onBaseRef) return 'published';
    if (commit.inBaseLocalOnly || commit.onHead) return 'local';
    return 'branch';
}

function sortBranchNamesLocalFirst(names) {
    return Array.from(new Set(names)).sort((a, b) => Number(a.startsWith('origin/')) - Number(b.startsWith('origin/')));
}

function buildBranchMembershipMap(rawCommits, gitState) {
    const commitBySha = new Map();
    for (const commit of rawCommits) {
        if (commit && commit.sha) {
            commitBySha.set(commit.sha, commit);
        }
    }

    const baseSet = new Set([
        gitState.baseBranch,
        gitState.baseRef,
        gitState.baseBranch ? `origin/${gitState.baseBranch}` : '',
    ].filter(Boolean));

    const tips = [];
    const seenTips = new Set();
    const pushTip = (sha, rawName) => {
        if (!sha || !rawName || !commitBySha.has(sha)) return;
        const clean = String(rawName).trim();
        if (!clean || clean === 'HEAD' || clean === 'origin/HEAD' || baseSet.has(clean)) return;
        const key = `${sha}\0${clean}`;
        if (seenTips.has(key)) return;
        seenTips.add(key);
        tips.push({ sha, rawName: clean });
    };

    for (const commit of rawCommits) {
        if (!commit || !commit.sha) continue;
        const decoBranches = parseDecorationBranches(commit.decorations, gitState.baseBranch, gitState.baseRef);
        for (const branch of decoBranches) {
            pushTip(commit.sha, branch);
        }
    }

    if (Array.isArray(gitState.branches)) {
        for (const branch of gitState.branches) {
            if (!branch || branch.isBase || !branch.tipSha) continue;
            pushTip(branch.tipSha, branch.fullName || branch.name);
        }
    }

    // Prefer local branch names over origin/* duplicates.
    tips.sort((a, b) => Number(a.rawName.startsWith('origin/')) - Number(b.rawName.startsWith('origin/')));

    const membership = new Map();
    for (const tip of tips) {
        const tipCommit = commitBySha.get(tip.sha);
        if (!tipCommit || tipCommit.onBaseRef) continue;
        const stopAtHead = !tipCommit.onHead;
        const visited = new Set();
        const stack = [tip.sha];

        while (stack.length > 0) {
            const sha = stack.pop();
            if (!sha || visited.has(sha)) continue;
            visited.add(sha);
            const commit = commitBySha.get(sha);
            if (!commit || commit.onBaseRef) continue;
            if (stopAtHead && commit.onHead) continue;

            let list = membership.get(sha);
            if (!list) {
                list = [];
                membership.set(sha, list);
            }
            if (!list.includes(tip.rawName)) {
                list.push(tip.rawName);
            }

            if (Array.isArray(commit.parents)) {
                for (const parentSha of commit.parents) {
                    if (parentSha && !visited.has(parentSha)) {
                        stack.push(parentSha);
                    }
                }
            }
        }
    }

    for (const [sha, names] of membership.entries()) {
        membership.set(sha, sortBranchNamesLocalFirst(names));
    }

    return membership;
}

function resolveCommitBranch(commit, gitState, integrationStage, branchMembership) {
    const decoBranches = parseDecorationBranches(
        commit.decorations,
        gitState.baseBranch,
        gitState.baseRef
    );
    if (decoBranches.length > 0) {
        return {
            branchName: decoBranches[0].replace(/^origin\//, ''),
            allBranches: decoBranches,
        };
    }

    if (
        integrationStage === 'local'
        && !gitState.isDetached
        && gitState.currentBranch
        && gitState.currentBranch !== gitState.baseBranch
    ) {
        return {
            branchName: gitState.currentBranch,
            allBranches: [gitState.currentBranch],
        };
    }

    const memberBranches = branchMembership && commit && commit.sha
        ? (branchMembership.get(commit.sha) || [])
        : [];
    if (memberBranches.length > 0) {
        return {
            branchName: memberBranches[0].replace(/^origin\//, ''),
            allBranches: memberBranches,
        };
    }

    if (integrationStage === 'published') {
        return {
            branchName: gitState.baseBranch || null,
            allBranches: [],
        };
    }

    return {
        branchName: null,
        allBranches: [],
    };
}

function correlateCommit(commit, { issueMap, metaMap, branchNames = [] }) {
    const text = `${commit.subject || ''}\n${commit.body || ''}`;
    let issueRefs = extractIssueRefs(text, issueMap, metaMap);

    if (issueRefs.length === 0) {
        for (const branch of branchNames) {
            const branchRefs = extractBranchIssueRefs(branch, issueMap);
            if (branchRefs.length > 0) {
                issueRefs = branchRefs;
                break;
            }
        }
    }

    const issueNumber = issueRefs.length > 0 ? issueRefs[0] : null;
    const issue = issueNumber !== null ? (lookup(issueMap, issueNumber) || null) : null;
    const meta = issueNumber !== null ? (lookup(metaMap, issueNumber) || null) : null;
    const milestone = issue && issue.milestone ? issue.milestone : null;
    const isRetro = issueNumber === null && RETRO_RE.test(text);

    return {
        issueRefs,
        issueNumber,
        issue,
        meta,
        milestone,
        isRetro,
    };
}

function isMissingGitRepo(integrationModel) {
    const summary = integrationModel && integrationModel.summary ? integrationModel.summary : null;
    if (!summary) return true;
    return !summary.currentBranch
        && !summary.baseRef
        && !summary.dirty
        && !(summary.totalCommits || 0);
}

function emptyIntegrationModel(config = {}) {
    return {
        stages: [],
        refs: [],
        summary: {
            currentBranch: '',
            baseBranch: '',
            baseRef: '',
            hasRemoteBase: false,
            aheadCount: 0,
            behindCount: 0,
            workingTreeCount: 0,
            dirty: false,
            pendingShipTickets: [],
            pendingCommitCount: 0,
            totalCommits: 0,
            truncated: false,
            maxCommits: config.integrationMaxCommits || DEFAULT_CONFIG.integrationMaxCommits,
            recentIntegrated: [],
        },
    };
}

function formatCommitCount(count) {
    return `${count} commit${count === 1 ? '' : 's'}`;
}

function formatFileCount(count) {
    return `${count} archivo${count === 1 ? '' : 's'} modificado${count === 1 ? '' : 's'}`;
}

function buildIntegrationModel({ gitState, roadmapModel, config = {} } = {}) {
    if (!gitState || !gitState.isGitRepo) {
        return emptyIntegrationModel(config);
    }

    const issueMap = roadmapModel && roadmapModel.issueMap ? roadmapModel.issueMap : null;
    const metaMap = roadmapModel && roadmapModel.metaMap ? roadmapModel.metaMap : null;
    const wt = gitState.workingTree || {
        dirty: false,
        staged: [],
        unstaged: [],
        untracked: [],
        totalCount: 0,
    };

    const rawCommits = Array.isArray(gitState.commits) ? gitState.commits : [];
    const branchMembership = buildBranchMembershipMap(rawCommits, gitState);
    const enrichedCommits = rawCommits.map((commit) => {
        const integrationStage = classifyCommitStage(commit);
        const { branchName, allBranches } = resolveCommitBranch(
            commit,
            gitState,
            integrationStage,
            branchMembership
        );
        const corr = correlateCommit(commit, { issueMap, metaMap, branchNames: allBranches });
        const isMerge = Array.isArray(commit.parents) && commit.parents.length > 1;
        return {
            ...commit,
            integrationStage,
            branchName,
            isMerge,
            ...corr,
        };
    });

    const stages = [];

    if (wt.dirty) {
        const branchName = (!gitState.isDetached && gitState.currentBranch) ? gitState.currentBranch : null;
        const wtRefs = (branchName && branchName !== gitState.baseBranch)
            ? extractBranchIssueRefs(branchName, issueMap)
            : [];
        const wtIssueNumber = wtRefs.length > 0 ? wtRefs[0] : null;
        const wtIssue = wtIssueNumber !== null ? (lookup(issueMap, wtIssueNumber) || null) : null;
        const wtMeta = wtIssueNumber !== null ? (lookup(metaMap, wtIssueNumber) || null) : null;

        stages.push({
            id: 'working-tree',
            stageKind: 'working-tree',
            integrationStage: 'in-work',
            issueNumber: wtIssueNumber,
            issue: wtIssue,
            meta: wtMeta,
            milestone: wtIssue && wtIssue.milestone ? wtIssue.milestone : null,
            branchName,
            isRetro: false,
            commits: [],
            headSha: null,
            baseSha: enrichedCommits.length > 0 ? enrichedCommits[0].sha : null,
            label: 'Working tree (cambios sin commitear)',
            summary: formatFileCount(wt.totalCount || 0),
            workingTree: wt,
        });
    }

    const closedMilestoneMarkersAdded = new Set();

    for (const commit of enrichedCommits) {
        if (
            commit.integrationStage === 'published'
            && commit.milestone
            && commit.milestone.state === 'CLOSED'
            && !closedMilestoneMarkersAdded.has(commit.milestone.number)
        ) {
            closedMilestoneMarkersAdded.add(commit.milestone.number);
            stages.push({
                id: `milestone:${commit.milestone.number}`,
                stageKind: 'milestone-marker',
                integrationStage: 'published',
                issueNumber: null,
                issue: null,
                meta: null,
                milestone: commit.milestone,
                branchName: gitState.baseBranch || null,
                isRetro: false,
                commits: [],
                headSha: commit.sha,
                baseSha: commit.sha,
                label: `Milestone: ${commit.milestone.title}`,
                summary: commit.milestone.state === 'CLOSED' ? 'Cerrado' : 'Abierto',
            });
        }

        let stageKind = 'maintenance';
        let groupKey = commit.isRetro ? 'retro' : 'maintenance';
        if (commit.isMerge) {
            stageKind = 'merge';
            groupKey = `merge:${commit.sha}`;
        } else if (commit.issueNumber !== null) {
            stageKind = 'ticket';
            groupKey = `ticket:${commit.issueNumber}`;
        }

        const prev = stages[stages.length - 1];
        const canMergeIntoPrev = prev
            && stageKind !== 'merge'
            && prev.stageKind === stageKind
            && prev._groupKey === groupKey
            && prev.integrationStage === commit.integrationStage
            && prev.branchName === commit.branchName;

        if (canMergeIntoPrev) {
            prev.commits.push(commit);
            const oldest = prev.commits[prev.commits.length - 1];
            prev.baseSha = (oldest.parents && oldest.parents[0]) ? oldest.parents[0] : oldest.sha;
            prev.summary = formatCommitCount(prev.commits.length);
            continue;
        }

        let label = 'Mantenimiento / Retro';
        if (stageKind === 'merge') {
            label = commit.subject || 'Merge';
        } else if (stageKind === 'ticket') {
            label = commit.issue
                ? `#${commit.issueNumber} ${commit.issue.title}`
                : `#${commit.issueNumber}`;
        }

        const baseSha = (commit.parents && commit.parents[0]) ? commit.parents[0] : commit.sha;
        const short = commit.shortSha || (commit.sha ? commit.sha.slice(0, 7) : String(stages.length));

        stages.push({
            id: `${stageKind}:${commit.issueNumber !== null ? commit.issueNumber : short}:${short}`,
            _groupKey: groupKey,
            stageKind,
            integrationStage: commit.integrationStage,
            issueNumber: commit.issueNumber,
            issue: commit.issue,
            meta: commit.meta,
            milestone: commit.milestone,
            branchName: commit.branchName,
            isRetro: commit.isRetro,
            commits: [commit],
            headSha: commit.sha,
            baseSha,
            label,
            summary: stageKind === 'merge' ? (commit.subject || 'Merge') : formatCommitCount(1),
        });
    }

    // Strip internal grouping key from exported stage objects.
    for (const stage of stages) {
        delete stage._groupKey;
    }

    const pendingByTicket = new Map();
    let pendingCommitCount = 0;
    for (const commit of enrichedCommits) {
        if (commit.integrationStage === 'published') continue;
        pendingCommitCount += 1;
        if (commit.issueNumber === null) continue;
        let entry = pendingByTicket.get(commit.issueNumber);
        if (!entry) {
            entry = {
                issueNumber: commit.issueNumber,
                title: commit.issue ? commit.issue.title : '',
                milestone: commit.milestone,
                commitCount: 0,
                commits: [],
                branchName: commit.branchName,
            };
            pendingByTicket.set(commit.issueNumber, entry);
        }
        entry.commitCount += 1;
        entry.commits.push(commit);
    }

    const recentIntegrated = [];
    const seenRecent = new Set();
    for (const stage of stages) {
        if (stage.integrationStage !== 'published') continue;
        if (stage.stageKind === 'working-tree') continue;
        const key = stage.stageKind === 'milestone-marker'
            ? `ms:${stage.milestone.number}`
            : (stage.issueNumber !== null ? `ticket:${stage.issueNumber}` : stage.id);
        if (seenRecent.has(key)) continue;
        seenRecent.add(key);
        recentIntegrated.push({
            stageKind: stage.stageKind,
            issueNumber: stage.issueNumber,
            title: stage.issue ? stage.issue.title : stage.label,
            milestone: stage.milestone,
            label: stage.label,
            headSha: stage.headSha,
            commitCount: stage.commits.length,
            isRetro: stage.isRetro,
        });
        if (recentIntegrated.length >= MAX_RECENT_INTEGRATED) break;
    }

    const refs = [];
    const seenRefs = new Set();
    const pushRef = (item) => {
        if (!item || !item.ref || seenRefs.has(item.ref)) return;
        seenRefs.add(item.ref);
        refs.push(item);
    };

    if (wt.dirty) {
        pushRef({
            id: 'working-tree',
            label: 'Working tree (sin commitear)',
            ref: 'working-tree',
            kind: 'working-tree',
            issueNumber: null,
        });
    }
    if (enrichedCommits.length > 0 && gitState.currentBranch) {
        pushRef({
            id: 'head',
            label: `HEAD (${gitState.currentBranch})`,
            ref: 'HEAD',
            kind: 'head',
            issueNumber: null,
        });
    }
    if (gitState.baseRef) {
        pushRef({
            id: 'base',
            label: `Base (${gitState.baseRef})`,
            ref: gitState.baseRef,
            kind: 'base',
            issueNumber: null,
        });
    }

    for (const stage of stages) {
        if (!stage.headSha || stage.stageKind === 'working-tree') continue;
        const short = stage.headSha.slice(0, 7);
        if (seenRefs.has(stage.headSha)) continue;
        pushRef({
            id: `commit:${short}`,
            label: `${short} — ${stage.label}`,
            ref: stage.headSha,
            kind: stage.stageKind,
            issueNumber: stage.issueNumber,
        });
    }

    return {
        stages,
        refs,
        summary: {
            currentBranch: gitState.currentBranch || '',
            baseBranch: gitState.baseBranch || '',
            baseRef: gitState.baseRef || '',
            hasRemoteBase: Boolean(gitState.hasRemoteBase),
            aheadCount: gitState.aheadCount || 0,
            behindCount: gitState.behindCount || 0,
            workingTreeCount: wt.totalCount || 0,
            dirty: Boolean(wt.dirty),
            pendingShipTickets: Array.from(pendingByTicket.values()),
            pendingCommitCount,
            totalCommits: enrichedCommits.length,
            truncated: Boolean(gitState.truncated),
            maxCommits: gitState.maxCommits || config.integrationMaxCommits || DEFAULT_CONFIG.integrationMaxCommits,
            recentIntegrated,
        },
    };
}

function buildComparisonModel({ diffResult, roadmapModel } = {}) {
    const safeDiff = diffResult || {
        refA: '',
        refB: '',
        useWorkingTree: false,
        commits: [],
        files: [],
        totals: { files: 0, additions: 0, deletions: 0 },
    };

    const issueMap = roadmapModel && roadmapModel.issueMap ? roadmapModel.issueMap : null;
    const metaMap = roadmapModel && roadmapModel.metaMap ? roadmapModel.metaMap : null;

    const groupsMap = new Map();
    const commits = Array.isArray(safeDiff.commits) ? safeDiff.commits : [];

    for (const commit of commits) {
        const corr = correlateCommit(commit, { issueMap, metaMap, branchNames: [] });
        const key = corr.issueNumber !== null ? `ticket:${corr.issueNumber}` : 'maintenance';
        const kind = corr.issueNumber !== null ? 'ticket' : 'maintenance';
        let group = groupsMap.get(key);
        if (!group) {
            const label = kind === 'ticket'
                ? (corr.issue ? `#${corr.issueNumber} ${corr.issue.title}` : `#${corr.issueNumber}`)
                : 'Mantenimiento / Retro';
            group = {
                key,
                kind,
                issueNumber: corr.issueNumber,
                issue: corr.issue,
                meta: corr.meta,
                milestone: corr.milestone,
                label,
                isRetro: false,
                commits: [],
            };
            groupsMap.set(key, group);
        }
        if (corr.isRetro) {
            group.isRetro = true;
        }
        group.commits.push({
            ...commit,
            ...corr,
        });
    }

    const files = Array.isArray(safeDiff.files) ? safeDiff.files : [];
    const totals = safeDiff.totals || {
        files: files.length,
        additions: files.reduce((sum, f) => sum + (f.additions || 0), 0),
        deletions: files.reduce((sum, f) => sum + (f.deletions || 0), 0),
    };

    return {
        refA: safeDiff.refA || '',
        refB: safeDiff.refB || '',
        useWorkingTree: Boolean(safeDiff.useWorkingTree),
        groups: Array.from(groupsMap.values()),
        files,
        totals,
    };
}

module.exports = {
    extractIssueRefs,
    classifyCommitStage,
    isMissingGitRepo,
    buildIntegrationModel,
    buildComparisonModel,
};
