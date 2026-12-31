'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { DEFAULT_CONFIG } = require('./treeModel');

const execFileAsync = promisify(execFile);

const MAX_BUFFER = 20 * 1024 * 1024;
const RECORD_SEP = '\x1e';
const FIELD_SEP = '\x1f';
const SAFE_REF_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;
const LOG_FORMAT = `${RECORD_SEP}%H${FIELD_SEP}%h${FIELD_SEP}%P${FIELD_SEP}%an${FIELD_SEP}%aI${FIELD_SEP}%s${FIELD_SEP}%b${FIELD_SEP}%D`;
const REF_LIST_FORMAT = `%(refname)${FIELD_SEP}%(refname:short)${FIELD_SEP}%(objectname)${FIELD_SEP}%(upstream:short)`;

async function runGit(args, cwd) {
    try {
        const { stdout } = await execFileAsync('git', args, {
            cwd: cwd || process.cwd(),
            maxBuffer: MAX_BUFFER,
            encoding: 'utf8',
        });
        return stdout;
    } catch (err) {
        if (err && err.code === 'ENOENT') {
            throw new Error('No se encontró el CLI "git" en el PATH.');
        }
        if (err && err.stderr && String(err.stderr).trim()) {
            throw new Error(String(err.stderr).trim());
        }
        throw err;
    }
}

function validateRef(ref, label = 'referencia') {
    if (typeof ref !== 'string') {
        throw new Error(`La ${label} de Git es inválida.`);
    }
    const clean = ref.trim();
    if (
        !clean
        || clean.startsWith('-')
        || /[\s\0]/.test(clean)
        || clean.includes('..')
        || clean.endsWith('/')
        || clean.endsWith('.lock')
        || !SAFE_REF_RE.test(clean)
    ) {
        throw new Error(`La ${label} de Git es inválida: "${clean}".`);
    }
    return clean;
}

function normalizeBaseBranchName(name) {
    const clean = String(name || '').trim();
    if (!clean) return '';
    return clean.replace(/^origin\//, '');
}

function emptyWorkingTree() {
    return {
        dirty: false,
        staged: [],
        unstaged: [],
        untracked: [],
        totalCount: 0,
    };
}

function emptyGitState(maxCommits) {
    return {
        isGitRepo: false,
        repoRoot: '',
        currentBranch: '',
        isDetached: false,
        baseBranch: '',
        baseRef: '',
        hasRemoteBase: false,
        aheadCount: 0,
        behindCount: 0,
        branches: [],
        workingTree: emptyWorkingTree(),
        commits: [],
        maxCommits,
        truncated: false,
    };
}

function parsePorcelainZ(output) {
    const staged = [];
    const unstaged = [];
    const untracked = [];
    const seenPaths = new Set();

    if (!output) {
        return emptyWorkingTree();
    }

    const tokens = output.split('\0');
    let i = 0;
    while (i < tokens.length) {
        const entry = tokens[i];
        i += 1;
        if (!entry || entry.length < 4) continue;

        const x = entry[0];
        const y = entry[1];
        const filePath = entry.slice(3);

        // Renames/copies in -z format append the original path as the next token.
        if (x === 'R' || x === 'C' || y === 'R' || y === 'C') {
            i += 1;
        }

        if (x === '?' && y === '?') {
            untracked.push({ status: '?', path: filePath });
            seenPaths.add(filePath);
            continue;
        }

        if (x !== ' ' && x !== '?') {
            staged.push({ status: x, path: filePath });
            seenPaths.add(filePath);
        }
        if (y !== ' ' && y !== '?') {
            unstaged.push({ status: y, path: filePath });
            seenPaths.add(filePath);
        }
    }

    const totalCount = seenPaths.size;
    return {
        dirty: totalCount > 0,
        staged,
        unstaged,
        untracked,
        totalCount,
    };
}

function parseGitLog(output) {
    if (!output) return [];
    const records = output.split(RECORD_SEP);
    const commits = [];

    for (const record of records) {
        if (!record || !record.trim()) continue;
        const fields = record.split(FIELD_SEP);
        if (fields.length < 8) continue;
        const [sha, shortSha, parentsRaw, author, authorDate, subject, body, refsRaw] = fields;
        const refs = (refsRaw || '').replace(/\r?\n$/, '').trim();
        const decorations = refs
            ? refs.split(',').map((item) => item.trim()).filter(Boolean)
            : [];
        const parents = (parentsRaw || '').trim()
            ? parentsRaw.trim().split(/\s+/).filter(Boolean)
            : [];

        commits.push({
            sha: sha.trim(),
            shortSha: shortSha.trim(),
            parents,
            author: author.trim(),
            authorDate: authorDate.trim(),
            subject: subject.trim(),
            body: (body || '').replace(/\r?\n$/, '').trim(),
            refs,
            decorations,
        });
    }

    return commits;
}

function parseBranches(output) {
    if (!output) return [];
    const lines = output.split(/\r?\n/).filter(Boolean);
    const branches = [];

    for (const line of lines) {
        const [refName, shortName, tipSha, upstream] = line.split(FIELD_SEP);
        if (!refName || !shortName) continue;
        if (refName === 'refs/remotes/origin/HEAD' || shortName === 'origin/HEAD') continue;
        if (refName.endsWith('/HEAD')) continue;

        const isRemote = refName.startsWith('refs/remotes/');
        const name = isRemote ? shortName.replace(/^origin\//, '') : shortName;
        branches.push({
            name,
            fullName: shortName,
            isRemote,
            isCurrent: false,
            isBase: false,
            tipSha: (tipSha || '').trim(),
            upstream: (upstream || '').trim(),
        });
    }

    return branches;
}

async function readOriginHead(cwd) {
    if (!cwd) return '';
    try {
        const raw = await runGit(['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], cwd);
        return normalizeBaseBranchName(raw);
    } catch {
        return '';
    }
}

async function detectBaseBranch({ cwd, baseBranch = '', branches = [] } = {}) {
    const explicit = normalizeBaseBranchName(baseBranch);
    if (explicit) {
        return explicit;
    }

    const originHead = await readOriginHead(cwd);
    if (originHead) {
        return originHead;
    }

    let list = Array.isArray(branches) ? branches : [];
    if (list.length === 0 && cwd) {
        try {
            const raw = await runGit(['for-each-ref', `--format=${REF_LIST_FORMAT}`, 'refs/heads', 'refs/remotes'], cwd);
            list = parseBranches(raw);
        } catch {
            list = [];
        }
    }

    const hasBranch = (target) => list.some((b) => b.name === target || b.fullName === target || b.fullName === `origin/${target}`);
    if (hasBranch('main')) return 'main';
    if (hasBranch('master')) return 'master';

    const currentLocal = list.find((b) => b.isCurrent && !b.isRemote);
    if (currentLocal) return currentLocal.name;

    const firstLocal = list.find((b) => !b.isRemote);
    if (firstLocal) return firstLocal.name;

    if (cwd) {
        try {
            const headBranch = (await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], cwd)).trim();
            if (headBranch && headBranch !== 'HEAD') {
                return headBranch;
            }
        } catch {
            // Fall through to default
        }
    }

    return 'main';
}

async function collectCommitShaSet(ref, cwd) {
    if (!ref) return new Set();
    try {
        const raw = await runGit(['rev-list', ref], cwd);
        const set = new Set();
        for (const line of raw.split(/\r?\n/)) {
            const sha = line.trim();
            if (sha) set.add(sha);
        }
        return set;
    } catch {
        return new Set();
    }
}

async function readGitState({ cwd, baseBranch = '', maxCommits = DEFAULT_CONFIG.integrationMaxCommits } = {}) {
    const safeMax = (typeof maxCommits === 'number' && Number.isInteger(maxCommits) && maxCommits >= 1)
        ? maxCommits
        : DEFAULT_CONFIG.integrationMaxCommits;

    let repoRoot = '';
    try {
        repoRoot = (await runGit(['rev-parse', '--show-toplevel'], cwd)).trim();
    } catch (err) {
        if (err && /no se encontró el cli "git"/i.test(err.message)) {
            throw err;
        }
        return emptyGitState(safeMax);
    }

    let currentBranch = '';
    let isDetached = false;
    try {
        const rawBranch = (await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], repoRoot)).trim();
        if (rawBranch === 'HEAD') {
            isDetached = true;
            currentBranch = 'HEAD';
        } else {
            currentBranch = rawBranch;
        }
    } catch {
        try {
            const sym = (await runGit(['symbolic-ref', '--short', 'HEAD'], repoRoot)).trim();
            currentBranch = sym;
        } catch {
            currentBranch = '';
        }
    }

    let hasHead = false;
    try {
        await runGit(['rev-parse', '--verify', 'HEAD'], repoRoot);
        hasHead = true;
    } catch {
        hasHead = false;
    }

    let branches = [];
    try {
        const rawBranches = await runGit(
            ['for-each-ref', `--format=${REF_LIST_FORMAT}`, 'refs/heads', 'refs/remotes'],
            repoRoot
        );
        branches = parseBranches(rawBranches);
    } catch {
        branches = [];
    }

    const detectedBase = await detectBaseBranch({ cwd: repoRoot, baseBranch, branches });
    const remoteBaseBranch = branches.find((b) => b.isRemote && b.fullName === `origin/${detectedBase}`);
    const localBaseBranch = branches.find((b) => !b.isRemote && b.name === detectedBase);
    const explicitRemoteRef = branches.find((b) => b.isRemote && b.fullName === String(baseBranch || '').trim());

    let hasRemoteBase = false;
    let baseRef = '';
    if (remoteBaseBranch) {
        hasRemoteBase = true;
        baseRef = remoteBaseBranch.fullName;
    } else if (explicitRemoteRef) {
        hasRemoteBase = true;
        baseRef = explicitRemoteRef.fullName;
    } else if (localBaseBranch) {
        hasRemoteBase = false;
        baseRef = localBaseBranch.fullName;
    }

    const normalizedBranches = branches.map((b) => ({
        ...b,
        isCurrent: !isDetached && !b.isRemote && b.name === currentBranch,
        isBase: b.fullName === detectedBase || b.fullName === baseRef || (!b.isRemote && b.name === detectedBase),
    }));

    let aheadCount = 0;
    let behindCount = 0;
    if (hasHead && baseRef) {
        try {
            const countsRaw = (await runGit(['rev-list', '--left-right', '--count', `${baseRef}...HEAD`], repoRoot)).trim();
            const [behindStr, aheadStr] = countsRaw.split(/\s+/);
            behindCount = Number.parseInt(behindStr, 10) || 0;
            aheadCount = Number.parseInt(aheadStr, 10) || 0;
        } catch {
            aheadCount = 0;
            behindCount = 0;
        }
    }

    let workingTree = emptyWorkingTree();
    try {
        const statusRaw = await runGit(['status', '--porcelain=v1', '-z', '-uall'], repoRoot);
        workingTree = parsePorcelainZ(statusRaw);
    } catch {
        workingTree = emptyWorkingTree();
    }

    let commits = [];
    let truncated = false;
    if (hasHead || branches.length > 0) {
        const logRaw = await runGit(
            ['log', '--all', '--date-order', '-n', String(safeMax + 1), `--format=${LOG_FORMAT}`],
            repoRoot
        );
        const parsed = parseGitLog(logRaw);
        if (parsed.length > safeMax) {
            truncated = true;
        }
        const sliced = parsed.slice(0, safeMax);

        const baseShaSet = await collectCommitShaSet(baseRef, repoRoot);
        const headShaSet = hasHead ? await collectCommitShaSet('HEAD', repoRoot) : new Set();
        const localBaseShaSet = (hasRemoteBase && localBaseBranch)
            ? await collectCommitShaSet(localBaseBranch.fullName, repoRoot)
            : new Set();

        commits = sliced.map((c) => {
            const onBaseRef = baseShaSet.has(c.sha);
            const onHead = headShaSet.has(c.sha);
            const inBaseLocalOnly = !onBaseRef && (onHead || localBaseShaSet.has(c.sha));
            return {
                ...c,
                onBaseRef,
                onHead,
                inBaseLocalOnly,
            };
        });
    }

    return {
        isGitRepo: true,
        repoRoot,
        currentBranch,
        isDetached,
        baseBranch: detectedBase,
        baseRef,
        hasRemoteBase,
        aheadCount,
        behindCount,
        branches: normalizedBranches,
        workingTree,
        commits,
        maxCommits: safeMax,
        truncated,
    };
}

function parseNumstatZ(output) {
    const map = new Map();
    if (!output) return map;

    const tokens = output.split('\0');
    let i = 0;
    while (i < tokens.length) {
        const entry = tokens[i];
        i += 1;
        if (!entry) continue;

        const parts = entry.split('\t');
        if (parts.length < 3) continue;
        const [addStr, delStr, pathPart] = parts;

        let filePath = pathPart;
        // Rename/copy entry in --numstat -z: "<add>\t<del>\t\0<old>\0<new>\0"
        if (!filePath && i + 1 < tokens.length) {
            i += 1; // skip old path
            filePath = tokens[i];
            i += 1;
        }
        if (!filePath) continue;

        const isBinary = addStr === '-' && delStr === '-';
        map.set(filePath, {
            path: filePath,
            additions: isBinary ? 0 : (Number.parseInt(addStr, 10) || 0),
            deletions: isBinary ? 0 : (Number.parseInt(delStr, 10) || 0),
            isBinary,
        });
    }

    return map;
}

function parseNameStatusZ(output) {
    const map = new Map();
    if (!output) return map;

    const tokens = output.split('\0');
    let i = 0;
    while (i < tokens.length) {
        const statusRaw = tokens[i];
        i += 1;
        if (!statusRaw) continue;

        const code = statusRaw[0];
        if (code === 'R' || code === 'C') {
            i += 1; // skip old path
            const newPath = tokens[i];
            i += 1;
            if (newPath) {
                map.set(newPath, code);
            }
        } else {
            const filePath = tokens[i];
            i += 1;
            if (filePath) {
                map.set(filePath, code);
            }
        }
    }

    return map;
}

async function readGitDiffBetween({ cwd, refA, refB, useWorkingTree = false } = {}) {
    const safeRefA = validateRef(refA, 'refA');
    const safeRefB = useWorkingTree ? 'HEAD' : validateRef(refB, 'refB');

    let commits = [];
    if (!(useWorkingTree && safeRefA === 'HEAD')) {
        const logRaw = await runGit(
            ['log', `--format=${LOG_FORMAT}`, `${safeRefA}..${safeRefB}`, '--'],
            cwd
        );
        commits = parseGitLog(logRaw);
    }

    const diffTargets = useWorkingTree ? [safeRefA, '--'] : [safeRefA, safeRefB, '--'];
    const numstatRaw = await runGit(['diff', '--numstat', '-z', ...diffTargets], cwd);
    const nameStatusRaw = await runGit(['diff', '--name-status', '-z', ...diffTargets], cwd);

    const numstatMap = parseNumstatZ(numstatRaw);
    const statusMap = parseNameStatusZ(nameStatusRaw);
    const allPaths = Array.from(new Set([...statusMap.keys(), ...numstatMap.keys()]));

    let totalAdditions = 0;
    let totalDeletions = 0;
    const files = allPaths.map((filePath) => {
        const stat = numstatMap.get(filePath) || { additions: 0, deletions: 0, isBinary: false };
        const status = statusMap.get(filePath) || 'M';
        totalAdditions += stat.additions;
        totalDeletions += stat.deletions;
        return {
            path: filePath,
            status,
            additions: stat.additions,
            deletions: stat.deletions,
            isBinary: stat.isBinary,
        };
    });

    return {
        refA: safeRefA,
        refB: useWorkingTree ? 'working-tree' : safeRefB,
        useWorkingTree: Boolean(useWorkingTree),
        commits,
        files,
        totals: {
            files: files.length,
            additions: totalAdditions,
            deletions: totalDeletions,
        },
    };
}

async function readGitFileAtRef({ cwd, ref, filePath } = {}) {
    const safeRef = validateRef(ref, 'ref');
    if (typeof filePath !== 'string' || !filePath || filePath.includes('\0')) {
        throw new Error('La ruta de archivo es inválida.');
    }
    const cleanPath = filePath.replace(/^\/+/, '');
    try {
        return await runGit(['show', `${safeRef}:${cleanPath}`], cwd);
    } catch (err) {
        const msg = err && err.message ? err.message : '';
        if (/no se encontró el cli "git"/i.test(msg)) {
            throw err;
        }
        if (
            /does not exist/i.test(msg)
            || /exists on disk, but not in/i.test(msg)
            || /invalid object name/i.test(msg)
            || /unknown revision or path/i.test(msg)
        ) {
            return '';
        }
        throw err;
    }
}

module.exports = {
    runGit,
    validateRef,
    detectBaseBranch,
    readGitState,
    readGitDiffBetween,
    readGitFileAtRef,
};
