'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const {
    runGit,
    validateRef,
    detectBaseBranch,
    readGitState,
    readGitDiffBetween,
    readGitFileAtRef,
} = require('../src/gitReadClient');

async function withTempDir(fn) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roadmap-git-test-'));
    try {
        return await fn(dir);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

function git(args, cwd) {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function initRepo(dir, branch = 'main') {
    git(['init', '-b', branch], dir);
    git(['config', 'user.email', 'test@example.com'], dir);
    git(['config', 'user.name', 'Test User'], dir);
    git(['config', 'commit.gpgsign', 'false'], dir);
}

function writeAndCommit(dir, relPath, content, message) {
    const full = path.join(dir, relPath);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
    git(['add', relPath], dir);
    git(['commit', '-m', message], dir);
    return git(['rev-parse', 'HEAD'], dir);
}

function setupRepoWithBareOrigin(root, defaultBranch = 'main') {
    const remoteDir = path.join(root, 'origin.git');
    const workDir = path.join(root, 'work');
    fs.mkdirSync(remoteDir, { recursive: true });
    fs.mkdirSync(workDir, { recursive: true });
    git(['init', '--bare', '-b', defaultBranch], remoteDir);
    initRepo(workDir, defaultBranch);
    git(['remote', 'add', 'origin', remoteDir], workDir);
    return { remoteDir, workDir };
}

test('readGitState devuelve isGitRepo: false fuera de un repositorio Git', async () => {
    await withTempDir(async (dir) => {
        const state = await readGitState({ cwd: dir });
        assert.equal(state.isGitRepo, false);
        assert.equal(state.commits.length, 0);
        assert.equal(state.branches.length, 0);
        assert.equal(state.workingTree.dirty, false);
        assert.equal(state.truncated, false);
    });
});

test('readGitState maneja repositorio recién inicializado sin commits', async () => {
    await withTempDir(async (dir) => {
        initRepo(dir, 'main');
        const state = await readGitState({ cwd: dir });
        assert.equal(state.isGitRepo, true);
        assert.equal(state.currentBranch, 'main');
        assert.equal(state.isDetached, false);
        assert.equal(state.commits.length, 0);
        assert.equal(state.aheadCount, 0);
        assert.equal(state.behindCount, 0);
        assert.equal(state.workingTree.dirty, false);
    });
});

test('detectBaseBranch prioriza override, luego origin/HEAD, main, master y rama local', async () => {
    await withTempDir(async (root) => {
        const { remoteDir, workDir } = setupRepoWithBareOrigin(root, 'develop');
        writeAndCommit(workDir, 'README.md', 'init\n', 'chore: init');
        git(['push', '-u', 'origin', 'develop'], workDir);
        git(['remote', 'set-head', 'origin', 'develop'], workDir);
        git(['branch', 'main'], workDir);
        git(['branch', 'master'], workDir);

        // origin/HEAD apunta a develop
        assert.equal(await detectBaseBranch({ cwd: workDir }), 'develop');
        // Override explícito gana sobre origin/HEAD
        assert.equal(await detectBaseBranch({ cwd: workDir, baseBranch: 'main' }), 'main');
        assert.equal(await detectBaseBranch({ cwd: workDir, baseBranch: 'origin/master' }), 'master');

        // Sin origin/HEAD, cae a main y luego master usando solo branches
        assert.equal(
            await detectBaseBranch({
                branches: [
                    { name: 'feat/x', fullName: 'feat/x', isRemote: false, isCurrent: true },
                    { name: 'master', fullName: 'master', isRemote: false, isCurrent: false },
                    { name: 'main', fullName: 'main', isRemote: false, isCurrent: false },
                ],
            }),
            'main'
        );
        assert.equal(
            await detectBaseBranch({
                branches: [
                    { name: 'feat/x', fullName: 'feat/x', isRemote: false, isCurrent: true },
                    { name: 'master', fullName: 'master', isRemote: false, isCurrent: false },
                ],
            }),
            'master'
        );
        assert.equal(
            await detectBaseBranch({
                branches: [
                    { name: 'trunk', fullName: 'trunk', isRemote: false, isCurrent: true },
                ],
            }),
            'trunk'
        );

        assert.ok(fs.existsSync(remoteDir));
    });
});

test('readGitState lee ramas, ahead/behind, etapas de commits y working tree con remoto bare', async () => {
    await withTempDir(async (root) => {
        const { workDir } = setupRepoWithBareOrigin(root, 'main');
        const c1 = writeAndCommit(workDir, 'a.txt', 'v1\n', 'feat: initial (#1)');
        git(['push', '-u', 'origin', 'main'], workDir);
        git(['remote', 'set-head', 'origin', 'main'], workDir);

        // Rama feature separada no mergeada
        git(['checkout', '-b', 'feat/20-other'], workDir);
        const cOther = writeAndCommit(workDir, 'other.txt', 'other\n', 'feat: other (#20)');

        // Volver a main y crear un commit local sin push
        git(['checkout', 'main'], workDir);
        const cLocal = writeAndCommit(workDir, 'local.txt', 'local\n', 'feat: local (#2)');

        // Working tree: archivo staged + unstaged + untracked con espacios
        fs.writeFileSync(path.join(workDir, 'staged.txt'), 'staged\n');
        git(['add', 'staged.txt'], workDir);
        fs.writeFileSync(path.join(workDir, 'a.txt'), 'v2\n');
        fs.writeFileSync(path.join(workDir, 'staged.txt'), 'staged-and-modified\n');
        fs.writeFileSync(path.join(workDir, 'nota nueva.txt'), 'untracked\n');

        const state = await readGitState({ cwd: workDir });
        assert.equal(state.isGitRepo, true);
        assert.equal(state.currentBranch, 'main');
        assert.equal(state.isDetached, false);
        assert.equal(state.baseBranch, 'main');
        assert.equal(state.baseRef, 'origin/main');
        assert.equal(state.hasRemoteBase, true);
        assert.equal(state.aheadCount, 1);
        assert.equal(state.behindCount, 0);

        const bySha = new Map(state.commits.map((c) => [c.sha, c]));
        assert.equal(bySha.get(c1).onBaseRef, true);
        assert.equal(bySha.get(c1).onHead, true);
        assert.equal(bySha.get(c1).inBaseLocalOnly, false);

        assert.equal(bySha.get(cLocal).onBaseRef, false);
        assert.equal(bySha.get(cLocal).onHead, true);
        assert.equal(bySha.get(cLocal).inBaseLocalOnly, true);

        assert.equal(bySha.get(cOther).onBaseRef, false);
        assert.equal(bySha.get(cOther).onHead, false);
        assert.equal(bySha.get(cOther).inBaseLocalOnly, false);

        assert.equal(state.workingTree.dirty, true);
        assert.deepEqual(
            state.workingTree.staged.map((e) => e.path),
            ['staged.txt']
        );
        assert.deepEqual(
            state.workingTree.unstaged.map((e) => e.path).sort(),
            ['a.txt', 'staged.txt']
        );
        assert.deepEqual(
            state.workingTree.untracked.map((e) => e.path),
            ['nota nueva.txt']
        );
        assert.equal(state.workingTree.totalCount, 3);

        // Truncación por maxCommits
        const limited = await readGitState({ cwd: workDir, maxCommits: 2 });
        assert.equal(limited.commits.length, 2);
        assert.equal(limited.truncated, true);
        assert.equal(limited.maxCommits, 2);
    });
});

test('readGitState detecta HEAD desacoplado (detached HEAD)', async () => {
    await withTempDir(async (dir) => {
        initRepo(dir, 'main');
        const c1 = writeAndCommit(dir, 'f.txt', '1\n', 'first');
        writeAndCommit(dir, 'f.txt', '2\n', 'second');
        git(['checkout', c1], dir);

        const state = await readGitState({ cwd: dir });
        assert.equal(state.isDetached, true);
        assert.equal(state.currentBranch, 'HEAD');
        assert.equal(state.behindCount, 1);
    });
});

test('readGitDiffBetween devuelve commits, archivos (+/-, binario, renombre) y totales', async () => {
    await withTempDir(async (dir) => {
        initRepo(dir, 'main');
        const c1 = writeAndCommit(dir, 'keep.txt', 'linea1\nlinea2\n', 'chore: base');
        writeAndCommit(dir, 'remove.txt', 'bye\n', 'chore: add removable');
        const c2 = writeAndCommit(dir, 'keep.txt', 'linea1\nlinea2 mod\nlinea3\n', 'feat: edit keep (#10)');
        fs.unlinkSync(path.join(dir, 'remove.txt'));
        git(['rm', 'remove.txt'], dir);
        fs.writeFileSync(path.join(dir, 'added.txt'), 'uno\ndos\n');
        fs.writeFileSync(path.join(dir, 'bin.dat'), Buffer.from([0x00, 0x01, 0x02, 0xff]));
        git(['add', 'added.txt', 'bin.dat'], dir);
        git(['commit', '-m', 'feat: add files (#10)'], dir);
        const c3 = git(['rev-parse', 'HEAD'], dir);

        const diff = await readGitDiffBetween({ cwd: dir, refA: c1, refB: c3 });
        assert.equal(diff.useWorkingTree, false);
        assert.equal(diff.commits.length, 3);
        const byPath = new Map(diff.files.map((f) => [f.path, f]));
        assert.equal(byPath.get('keep.txt').status, 'M');
        assert.equal(byPath.get('keep.txt').additions, 2);
        assert.equal(byPath.get('keep.txt').deletions, 1);
        assert.equal(byPath.get('added.txt').status, 'A');
        assert.equal(byPath.get('added.txt').additions, 2);
        assert.equal(byPath.get('bin.dat').isBinary, true);
        assert.equal(diff.totals.files, 3);
        assert.equal(diff.totals.additions, 4);
        assert.equal(diff.totals.deletions, 1);

        // Comparación con working tree
        fs.writeFileSync(path.join(dir, 'added.txt'), 'uno\ndos\ntres\n');
        const wtDiff = await readGitDiffBetween({ cwd: dir, refA: c2, useWorkingTree: true });
        assert.equal(wtDiff.useWorkingTree, true);
        assert.equal(wtDiff.refB, 'working-tree');
        assert.equal(wtDiff.commits.length, 1);
        const wtByPath = new Map(wtDiff.files.map((f) => [f.path, f]));
        assert.equal(wtByPath.get('added.txt').additions, 3);

        // Renombre de archivo
        git(['mv', 'added.txt', 'renamed.txt'], dir);
        git(['commit', '-m', 'chore: rename file'], dir);
        const c4 = git(['rev-parse', 'HEAD'], dir);
        const renDiff = await readGitDiffBetween({ cwd: dir, refA: c3, refB: c4 });
        assert.equal(renDiff.files.length, 1);
        assert.equal(renDiff.files[0].status, 'R');
        assert.equal(renDiff.files[0].path, 'renamed.txt');
    });
});

test('readGitFileAtRef lee contenido histórico y devuelve vacío si no existe', async () => {
    await withTempDir(async (dir) => {
        initRepo(dir, 'main');
        const c1 = writeAndCommit(dir, 'doc.md', 'hola v1\n', 'docs: v1');
        const c2 = writeAndCommit(dir, 'extra.md', 'nuevo\n', 'docs: extra');
        fs.writeFileSync(path.join(dir, 'doc.md'), 'hola v2\n');
        git(['add', 'doc.md'], dir);
        git(['commit', '-m', 'docs: v2'], dir);

        assert.equal(await readGitFileAtRef({ cwd: dir, ref: c1, filePath: 'doc.md' }), 'hola v1\n');
        assert.equal(await readGitFileAtRef({ cwd: dir, ref: c1, filePath: 'extra.md' }), '');
        assert.equal(await readGitFileAtRef({ cwd: dir, ref: c2, filePath: 'extra.md' }), 'nuevo\n');
    });
});

test('validateRef acepta refs válidas y rechaza entradas inseguras o malformadas', () => {
    assert.equal(validateRef('HEAD'), 'HEAD');
    assert.equal(validateRef('origin/main'), 'origin/main');
    assert.equal(validateRef('feat/fase-2-t14'), 'feat/fase-2-t14');
    assert.equal(validateRef('  abc1234  '), 'abc1234');

    const badRefs = [
        null,
        undefined,
        '',
        '   ',
        '-n1',
        '--exec=evil',
        'origin/main..HEAD',
        'has space',
        'has\ttab',
        'has\x00null',
        'has\x1fctrl',
        'refs/heads/foo.lock',
        'feat/trailing/',
        'bad:ref',
        'bad$ref',
        'bad;cmd',
    ];
    for (const bad of badRefs) {
        assert.throws(() => validateRef(bad), /inválida/i, `Debía rechazar: ${JSON.stringify(bad)}`);
    }
});

test('readGitDiffBetween y readGitFileAtRef rechazan refs inseguras', async () => {
    await withTempDir(async (dir) => {
        initRepo(dir, 'main');
        writeAndCommit(dir, 'a.txt', '1\n', 'init');

        await assert.rejects(() => readGitDiffBetween({ cwd: dir, refA: '--output=/tmp/x', refB: 'HEAD' }), /inválida/i);
        await assert.rejects(() => readGitDiffBetween({ cwd: dir, refA: 'HEAD', refB: '-n1' }), /inválida/i);
        await assert.rejects(() => readGitDiffBetween({ cwd: dir, refA: 'a..b', refB: 'HEAD' }), /inválida/i);
        await assert.rejects(() => readGitFileAtRef({ cwd: dir, ref: '--help', filePath: 'a.txt' }), /inválida/i);
    });
});

test('runGit devuelve mensaje limpio cuando falla git', async () => {
    await withTempDir(async (dir) => {
        await assert.rejects(() => runGit(['status'], dir), /not a git repository/i);
    });
});
