'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { USAGE, parseCliArgs, runCli } = require('../src/cli');

async function withTempDir(fn) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roadmap-cli-test-'));
    try {
        return await fn(dir);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

function createBufferStream() {
    let text = '';
    return {
        write(chunk) {
            text += String(chunk);
        },
        toString() {
            return text;
        },
    };
}

test('parseCliArgs analiza flags soportados y rechaza desconocidos o incompletos', () => {
    assert.deepEqual(parseCliArgs([]), {
        help: false,
        cwd: undefined,
        repo: undefined,
        filter: undefined,
        showClosed: undefined,
        git: false,
    });

    assert.deepEqual(
        parseCliArgs([
            '--cwd', '/tmp/proj',
            '--repo=acme/demo',
            '--filter', 'auth',
            '--show-closed',
            '--git',
            '-h',
        ]),
        {
            help: true,
            cwd: '/tmp/proj',
            repo: 'acme/demo',
            filter: 'auth',
            showClosed: true,
            git: true,
        }
    );

    assert.deepEqual(
        parseCliArgs(['--cwd=/tmp/other', '--repo', 'o/r', '--filter=gate', '--help']),
        {
            help: true,
            cwd: '/tmp/other',
            repo: 'o/r',
            filter: 'gate',
            showClosed: undefined,
            git: false,
        }
    );

    assert.match(USAGE, /--git/);

    assert.throws(() => parseCliArgs(['--unknown']), /Opción desconocida/);
    assert.throws(() => parseCliArgs(['posicional']), /Argumento no reconocido/);
    assert.throws(() => parseCliArgs(['--repo']), /Falta valor para --repo/);
    assert.throws(() => parseCliArgs(['--cwd']), /Falta valor para --cwd/);
    assert.throws(() => parseCliArgs(['--filter']), /Falta valor para --filter/);
});

test('runCli aplica .vscode/settings.json y genera salida Markdown determinista sin llamar detectRepo', async () => {
    await withTempDir(async (dir) => {
        fs.mkdirSync(path.join(dir, '.vscode'), { recursive: true });
        fs.writeFileSync(
            path.join(dir, '.vscode', 'settings.json'),
            [
                '{',
                '  // Overrides del Proyecto',
                '  "roadmap.repository": "acme/from-settings",',
                '  "roadmap.humanGateLabels": ["ready-for-human", "type:accounting-gate"],',
                '  "roadmap.implementCommandTemplate": "/impl #{number}",',
                '  "roadmap.showClosed": true,',
                '}',
            ].join('\n')
        );

        let detectCalls = 0;
        let fetchArgs = null;
        const stdout = createBufferStream();
        const stderr = createBufferStream();

        const code = await runCli(['--cwd', dir], {
            detectRepo: async () => {
                detectCalls += 1;
                return { owner: 'unexpected', repo: 'repo', nameWithOwner: 'unexpected/repo' };
            },
            fetchData: async (args) => {
                fetchArgs = args;
                return {
                    repository: { nameWithOwner: `${args.owner}/${args.repo}` },
                    milestones: [{ number: 1, title: '01 · Base', state: 'OPEN' }],
                    issues: [
                        {
                            number: 2,
                            title: 'Cerrado visible',
                            state: 'CLOSED',
                            stateReason: 'COMPLETED',
                            milestone: { number: 1, title: '01 · Base' },
                            labels: [],
                            parentNumber: null,
                            blockedBy: [],
                            blocking: [],
                            body: '',
                        },
                        {
                            number: 3,
                            title: 'Puerta custom',
                            state: 'OPEN',
                            milestone: { number: 1, title: '01 · Base' },
                            labels: [{ name: 'type:accounting-gate' }],
                            parentNumber: null,
                            blockedBy: [],
                            blocking: [{ number: 4, state: 'OPEN' }],
                            body: '',
                        },
                        {
                            number: 4,
                            title: 'Ticket bloqueado por puerta',
                            state: 'OPEN',
                            milestone: { number: 1, title: '01 · Base' },
                            labels: [{ name: 'ready-for-agent' }],
                            parentNumber: null,
                            blockedBy: [{ number: 3, state: 'OPEN' }],
                            blocking: [],
                            body: '',
                        },
                        {
                            number: 5,
                            title: 'Listo ahora',
                            state: 'OPEN',
                            milestone: { number: 1, title: '01 · Base' },
                            labels: [{ name: 'ready-for-agent' }],
                            parentNumber: null,
                            blockedBy: [],
                            blocking: [],
                            body: '',
                        },
                    ],
                };
            },
            stdout,
            stderr,
        });

        assert.equal(code, 0);
        assert.equal(stderr.toString(), '');
        assert.equal(detectCalls, 0);
        assert.deepEqual(fetchArgs, {
            owner: 'acme',
            repo: 'from-settings',
            cwd: dir,
        });

        const out = stdout.toString();
        assert.match(out, /^# Roadmap · acme\/from-settings/m);
        assert.match(out, /## Frontera Activa\n- \*\*#5\*\* Listo ahora/);
        assert.match(out, /## Puertas Humanas\n- \*\*#3\*\* Puerta custom — desbloquea #4/);
        assert.match(out, /## Cerrados\n- \*\*#2\*\* Cerrado visible — 01 · Base · Completado/);
        assert.match(out, /\| 01 · Base \| 1\/4 \(25%\) \| 1 \| 1 \|/);
        assert.match(out, /- `\/impl #5` — Listo ahora/);
    });
});

test('runCli autodetecta repo cuando falta roadmap.repository y permite sobrescrituras por flags', async () => {
    await withTempDir(async (dir) => {
        fs.mkdirSync(path.join(dir, '.vscode'), { recursive: true });
        fs.writeFileSync(
            path.join(dir, '.vscode', 'settings.json'),
            JSON.stringify({
                'roadmap.repository': 'acme/ignored',
                'roadmap.showClosed': false,
            })
        );

        let detectedCwd = null;
        let fetchedArgs = null;
        const stdout1 = createBufferStream();
        const stderr1 = createBufferStream();

        const code1 = await runCli([], {
            cwd: dir,
            detectRepo: async (cwdArg) => {
                detectedCwd = cwdArg;
                return { owner: 'detected', repo: 'proj', nameWithOwner: 'detected/proj' };
            },
            fetchData: async (args) => {
                fetchedArgs = args;
                return {
                    repository: { nameWithOwner: `${args.owner}/${args.repo}` },
                    milestones: [],
                    issues: [],
                };
            },
            stdout: stdout1,
            stderr: stderr1,
        });

        // Con settings.json definiendo roadmap.repository, no debe detectar; sin él sí.
        assert.equal(code1, 0);
        assert.equal(detectedCwd, null);
        assert.equal(fetchedArgs.owner, 'acme');
        assert.equal(fetchedArgs.repo, 'ignored');

        // Ahora sin settings.json: debe llamar detectRepo(dir)
        fs.rmSync(path.join(dir, '.vscode', 'settings.json'));
        const stdout2 = createBufferStream();
        const stderr2 = createBufferStream();
        const code2 = await runCli([], {
            cwd: dir,
            detectRepo: async (cwdArg) => {
                detectedCwd = cwdArg;
                return { owner: 'detected', repo: 'proj', nameWithOwner: 'detected/proj' };
            },
            fetchData: async (args) => {
                fetchedArgs = args;
                return {
                    repository: { nameWithOwner: `${args.owner}/${args.repo}` },
                    milestones: [{ number: 1, title: '01 · Done', state: 'CLOSED' }],
                    issues: [
                        {
                            number: 1,
                            title: 'Antiguo cerrado',
                            state: 'CLOSED',
                            stateReason: 'COMPLETED',
                            milestone: { number: 1, title: '01 · Done' },
                            labels: [],
                            parentNumber: null,
                            blockedBy: [],
                            blocking: [],
                            body: '',
                        },
                        {
                            number: 2,
                            title: 'Buscar auth',
                            state: 'OPEN',
                            milestone: null,
                            labels: [{ name: 'ready-for-agent' }],
                            parentNumber: null,
                            blockedBy: [],
                            blocking: [],
                            body: '',
                        },
                    ],
                };
            },
            stdout: stdout2,
            stderr: stderr2,
        });

        assert.equal(code2, 0);
        assert.equal(detectedCwd, dir);
        assert.match(stdout2.toString(), /^# Roadmap · detected\/proj/m);
        assert.equal(stdout2.toString().includes('01 · Done'), false);

        // Con flags --repo, --show-closed y --filter sobrescribiendo
        const stdout3 = createBufferStream();
        const stderr3 = createBufferStream();
        const code3 = await runCli(
            ['--cwd', dir, '--repo', 'override/repo', '--show-closed', '--filter', 'Antiguo'],
            {
                detectRepo: async () => {
                    throw new Error('No debía detectar repo cuando se pasa --repo');
                },
                fetchData: async (args) => {
                    fetchedArgs = args;
                    return {
                        repository: { nameWithOwner: `${args.owner}/${args.repo}` },
                        milestones: [{ number: 1, title: '01 · Done', state: 'CLOSED' }],
                        issues: [
                            {
                                number: 1,
                                title: 'Antiguo cerrado',
                                state: 'CLOSED',
                                stateReason: 'COMPLETED',
                                milestone: { number: 1, title: '01 · Done' },
                                labels: [],
                                parentNumber: null,
                                blockedBy: [],
                                blocking: [],
                                body: '',
                            },
                            {
                                number: 2,
                                title: 'Buscar auth',
                                state: 'OPEN',
                                milestone: null,
                                labels: [{ name: 'ready-for-agent' }],
                                parentNumber: null,
                                blockedBy: [],
                                blocking: [],
                                body: '',
                            },
                        ],
                    };
                },
                stdout: stdout3,
                stderr: stderr3,
            }
        );

        assert.equal(code3, 0);
        assert.equal(stderr3.toString(), '');
        assert.equal(fetchedArgs.owner, 'override');
        assert.equal(fetchedArgs.repo, 'repo');
        assert.match(stdout3.toString(), /^# Roadmap · override\/repo/m);
        assert.match(stdout3.toString(), /\*\*Filtro:\*\* `Antiguo`/);
        assert.match(stdout3.toString(), /01 · Done/);
        assert.equal(stdout3.toString().includes('Buscar auth'), false);
        assert.match(stdout3.toString(), /## Cerrados\n- \*\*#1\*\* Antiguo cerrado — 01 · Done · Completado/);
    });
});

test('runCli imprime ayuda con --help sin consultar GitHub y retorna 1 en errores', async () => {
    let called = false;
    const helpOut = createBufferStream();
    const helpErr = createBufferStream();

    const helpCode = await runCli(['--help'], {
        detectRepo: async () => {
            called = true;
        },
        fetchData: async () => {
            called = true;
        },
        stdout: helpOut,
        stderr: helpErr,
    });

    assert.equal(helpCode, 0);
    assert.equal(called, false);
    assert.equal(helpErr.toString(), '');
    assert.equal(helpOut.toString(), USAGE);

    const errOut = createBufferStream();
    const errStream = createBufferStream();
    const failCode = await runCli(['--flag-invalido'], {
        stdout: errOut,
        stderr: errStream,
    });
    assert.equal(failCode, 1);
    assert.equal(errOut.toString(), '');
    assert.match(errStream.toString(), /^Error: Opción desconocida: --flag-invalido/);

    const ghErrOut = createBufferStream();
    const ghErrStream = createBufferStream();
    const ghFailCode = await runCli([], {
        detectRepo: async () => {
            throw new Error('gh auth login requerido');
        },
        stdout: ghErrOut,
        stderr: ghErrStream,
    });
    assert.equal(ghFailCode, 1);
    assert.equal(ghErrOut.toString(), '');
    assert.match(ghErrStream.toString(), /^Error: gh auth login requerido/);
});

test('runCli sin --git no llama readGit y mantiene salida idéntica; con --git añade Línea de Integración', async () => {
    await withTempDir(async (dir) => {
        fs.mkdirSync(path.join(dir, '.vscode'), { recursive: true });
        fs.writeFileSync(
            path.join(dir, '.vscode', 'settings.json'),
            JSON.stringify({
                'roadmap.repository': 'acme/git-demo',
                'roadmap.baseBranch': 'develop',
                'roadmap.integrationMaxCommits': 42,
            })
        );

        const fixtureData = {
            repository: { nameWithOwner: 'acme/git-demo' },
            milestones: [{ number: 1, title: '01 · Base', state: 'OPEN' }],
            issues: [
                {
                    number: 11,
                    title: 'Exponer --git',
                    state: 'OPEN',
                    milestone: { number: 1, title: '01 · Base' },
                    labels: [{ name: 'in-progress' }],
                    parentNumber: null,
                    blockedBy: [],
                    blocking: [],
                    body: '',
                },
            ],
        };

        let readGitCalls = 0;
        let readGitArgs = null;

        const baseOut = createBufferStream();
        const baseErr = createBufferStream();
        const baseCode = await runCli(['--cwd', dir], {
            fetchData: async () => fixtureData,
            readGit: async () => {
                readGitCalls += 1;
                throw new Error('No debía invocarse sin --git');
            },
            stdout: baseOut,
            stderr: baseErr,
        });

        assert.equal(baseCode, 0);
        assert.equal(baseErr.toString(), '');
        assert.equal(readGitCalls, 0);
        assert.equal(baseOut.toString().includes('## Línea de Integración'), false);

        const gitOut = createBufferStream();
        const gitErr = createBufferStream();
        const gitCode = await runCli(['--cwd', dir, '--git'], {
            fetchData: async () => fixtureData,
            readGit: async (args) => {
                readGitCalls += 1;
                readGitArgs = args;
                return {
                    isGitRepo: true,
                    repoRoot: dir,
                    currentBranch: 'feat/t11',
                    isDetached: false,
                    baseBranch: 'develop',
                    baseRef: 'origin/develop',
                    hasRemoteBase: true,
                    aheadCount: 1,
                    behindCount: 0,
                    branches: [],
                    workingTree: {
                        dirty: false,
                        staged: [],
                        unstaged: [],
                        untracked: [],
                        totalCount: 0,
                    },
                    commits: [
                        {
                            sha: '1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                            shortSha: '1111111',
                            parents: [],
                            author: 'Dev',
                            authorDate: '2026-12-30T00:00:00Z',
                            subject: 'feat(cli): add --git (#11)',
                            body: '',
                            refs: 'HEAD -> feat/t11',
                            decorations: ['HEAD -> feat/t11'],
                            onBaseRef: false,
                            onHead: true,
                            inBaseLocalOnly: true,
                        },
                    ],
                    maxCommits: 42,
                    truncated: false,
                };
            },
            stdout: gitOut,
            stderr: gitErr,
        });

        assert.equal(gitCode, 0);
        assert.equal(gitErr.toString(), '');
        assert.equal(readGitCalls, 1);
        assert.deepEqual(readGitArgs, {
            cwd: dir,
            baseBranch: 'develop',
            maxCommits: 42,
        });

        const gitText = gitOut.toString();
        assert.equal(gitText.startsWith(baseOut.toString()), true);
        assert.match(gitText, /\n\n## Línea de Integración\n/);
        assert.match(gitText, /\*\*Rama:\*\* `feat\/t11` vs `origin\/develop` · 1 adelante · 0 atrás/);
        assert.match(gitText, /- \*\*#11\*\* Exponer --git — 01 · Base · `feat\/t11` · 1 commit/);
    });
});

test('runCli con --git degrada limpiamente en no-git o fallo de readGit sin romper el roadmap', async () => {
    await withTempDir(async (dir) => {
        const fixtureData = {
            repository: { nameWithOwner: 'acme/no-git' },
            milestones: [],
            issues: [],
        };

        const nonGitOut = createBufferStream();
        const nonGitErr = createBufferStream();
        const nonGitCode = await runCli(['--cwd', dir, '--repo', 'acme/no-git', '--git'], {
            fetchData: async () => fixtureData,
            readGit: async () => ({ isGitRepo: false }),
            stdout: nonGitOut,
            stderr: nonGitErr,
        });

        assert.equal(nonGitCode, 0);
        assert.equal(nonGitErr.toString(), '');
        assert.match(nonGitOut.toString(), /^# Roadmap · acme\/no-git/m);
        assert.match(nonGitOut.toString(), /## Línea de Integración/);
        assert.match(nonGitOut.toString(), /no es un repositorio Git/i);

        const failOut = createBufferStream();
        const failErr = createBufferStream();
        const failCode = await runCli(['--cwd', dir, '--repo', 'acme/no-git', '--git'], {
            fetchData: async () => fixtureData,
            readGit: async () => {
                throw new Error('git falló temporalmente');
            },
            stdout: failOut,
            stderr: failErr,
        });

        assert.equal(failCode, 0);
        assert.equal(failErr.toString(), '');
        assert.match(failOut.toString(), /^# Roadmap · acme\/no-git/m);
        assert.match(failOut.toString(), /## Línea de Integración/);
        assert.match(failOut.toString(), /git falló temporalmente/);
    });
});
