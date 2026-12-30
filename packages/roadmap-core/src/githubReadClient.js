'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

const MAX_BUFFER = 20 * 1024 * 1024;
const GRAPHQL_FEATURES = 'sub_issues,issue_types';

const ROADMAP_QUERY = `
query($owner: String!, $repo: String!, $cursor: String, $includeMilestones: Boolean!) {
  repository(owner: $owner, name: $repo) {
    milestones(first: 50, orderBy: { field: NUMBER, direction: ASC }) @include(if: $includeMilestones) {
      nodes {
        number
        title
        state
        openIssues: issues(states: OPEN) { totalCount }
        closedIssues: issues(states: CLOSED) { totalCount }
      }
    }
    issues(first: 100, after: $cursor, orderBy: { field: CREATED_AT, direction: ASC }) {
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        number
        title
        state
        stateReason
        url
        body
        updatedAt
        milestone {
          number
          title
          state
        }
        labels(first: 15) {
          nodes {
            name
            color
          }
        }
        assignees(first: 5) {
          nodes {
            login
          }
        }
        parent {
          number
        }
        subIssuesSummary {
          total
          completed
        }
        blockedBy(first: 20) {
          nodes {
            number
            state
            title
          }
        }
        blocking(first: 20) {
          nodes {
            number
            state
            title
          }
        }
      }
    }
  }
}
`;

async function runGh(args, cwd) {
    try {
        const { stdout } = await execFileAsync('gh', args, {
            cwd: cwd || process.cwd(),
            maxBuffer: MAX_BUFFER,
            encoding: 'utf8',
        });
        return stdout;
    } catch (err) {
        if (err && err.code === 'ENOENT') {
            throw new Error('No se encontró el CLI "gh" en el PATH.');
        }
        if (err && err.stderr && String(err.stderr).trim()) {
            throw new Error(String(err.stderr).trim());
        }
        throw err;
    }
}

function parseRepoSlug(slug) {
    const clean = String(slug || '').trim();
    const parts = clean.split('/');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
        throw new Error(`Formato de repositorio inválido: "${clean}". Usa owner/repo.`);
    }
    return {
        owner: parts[0],
        repo: parts[1],
        nameWithOwner: `${parts[0]}/${parts[1]}`,
        url: `https://github.com/${parts[0]}/${parts[1]}`,
    };
}

async function detectRepository(cwd) {
    const raw = await runGh(['repo', 'view', '--json', 'nameWithOwner,url'], cwd);
    const parsed = JSON.parse(raw);
    return {
        ...parseRepoSlug(parsed.nameWithOwner),
        url: parsed.url || `https://github.com/${parsed.nameWithOwner}`,
    };
}

function normalizeIssueNode(node) {
    return {
        number: node.number,
        title: node.title,
        state: node.state,
        stateReason: node.stateReason || null,
        url: node.url,
        body: node.body || '',
        updatedAt: node.updatedAt || null,
        milestone: node.milestone || null,
        labels: (node.labels && Array.isArray(node.labels.nodes)) ? node.labels.nodes : [],
        assignees: (node.assignees && Array.isArray(node.assignees.nodes))
            ? node.assignees.nodes.map((a) => a.login)
            : [],
        parentNumber: node.parent ? node.parent.number : null,
        subIssuesSummary: node.subIssuesSummary || { total: 0, completed: 0 },
        blockedBy: (node.blockedBy && Array.isArray(node.blockedBy.nodes)) ? node.blockedBy.nodes : [],
        blocking: (node.blocking && Array.isArray(node.blocking.nodes)) ? node.blocking.nodes : [],
    };
}

async function fetchRoadmapData({ owner, repo, cwd }) {
    const repository = {
        owner,
        repo,
        nameWithOwner: `${owner}/${repo}`,
        url: `https://github.com/${owner}/${repo}`,
    };

    const milestones = [];
    const issues = [];
    let cursor = null;
    let page = 0;

    while (page < 20) {
        const includeMilestones = page === 0;
        const args = [
            'api', 'graphql',
            '-H', `GraphQL-Features: ${GRAPHQL_FEATURES}`,
            '-f', `owner=${owner}`,
            '-f', `repo=${repo}`,
            '-F', `includeMilestones=${includeMilestones ? 'true' : 'false'}`,
            '-f', `query=${ROADMAP_QUERY}`,
        ];
        if (cursor) {
            args.push('-f', `cursor=${cursor}`);
        }

        const raw = await runGh(args, cwd);
        const res = JSON.parse(raw);
        if (res.errors && res.errors.length > 0) {
            throw new Error(res.errors.map((e) => e.message).join(' | '));
        }

        const repoNode = res.data && res.data.repository;
        if (!repoNode) {
            throw new Error(`No se pudo leer el repositorio ${owner}/${repo}.`);
        }

        if (includeMilestones && repoNode.milestones && Array.isArray(repoNode.milestones.nodes)) {
            milestones.push(...repoNode.milestones.nodes);
        }

        const issueConn = repoNode.issues || { nodes: [], pageInfo: { hasNextPage: false } };
        for (const node of issueConn.nodes || []) {
            if (node) {
                issues.push(normalizeIssueNode(node));
            }
        }

        if (!issueConn.pageInfo || !issueConn.pageInfo.hasNextPage || !issueConn.pageInfo.endCursor) {
            break;
        }
        cursor = issueConn.pageInfo.endCursor;
        page += 1;
    }

    return {
        repository,
        milestones,
        issues,
        fetchedAt: new Date().toISOString(),
    };
}

module.exports = {
    runGh,
    parseRepoSlug,
    detectRepository,
    normalizeIssueNode,
    fetchRoadmapData,
};
