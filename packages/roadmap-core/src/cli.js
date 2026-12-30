#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
    buildRoadmapModel,
    loadProjectRoadmapConfig,
    parseRepoSlug,
    detectRepository,
    fetchRoadmapData,
    formatRoadmapMarkdown,
} = require('./index');

const USAGE = [
    'Uso: roadmap [opciones]',
    '',
    'Resumen Markdown determinista y de solo lectura del roadmap del Proyecto activo.',
    '',
    'Opciones:',
    '  --cwd <ruta>        Directorio raíz del Proyecto (por defecto: directorio actual)',
    '  --repo <owner/repo> Sobrescribe el repositorio detectado o configurado',
    '  --filter <texto>    Filtra issues por #número, título, milestone o etiqueta',
    '  --show-closed       Incluye issues y milestones cerrados',
    '  -h, --help          Muestra esta ayuda',
    '',
].join('\n');

const VALUE_FLAGS = [
    { names: ['--cwd'], field: 'cwd', allowEmpty: false },
    { names: ['--repo'], field: 'repo', allowEmpty: false },
    { names: ['--filter', '--search'], field: 'filter', allowEmpty: true },
];

function matchValueFlag(arg) {
    for (const spec of VALUE_FLAGS) {
        for (const name of spec.names) {
            if (arg === name) {
                return { spec, flagName: name, inlineValue: null };
            }
            if (arg.startsWith(`${name}=`)) {
                return { spec, flagName: name, inlineValue: arg.slice(name.length + 1) };
            }
        }
    }
    return null;
}

function parseCliArgs(argv = []) {
    const parsed = {
        help: false,
        cwd: undefined,
        repo: undefined,
        filter: undefined,
        showClosed: undefined,
    };

    for (let i = 0; i < argv.length; i += 1) {
        const arg = String(argv[i]);
        if (arg === '-h' || arg === '--help') {
            parsed.help = true;
            continue;
        }
        if (arg === '--show-closed') {
            parsed.showClosed = true;
            continue;
        }

        const matched = matchValueFlag(arg);
        if (matched) {
            let value = matched.inlineValue;
            if (value === null) {
                if (i + 1 >= argv.length) {
                    throw new Error(`Falta valor para ${matched.flagName}`);
                }
                value = String(argv[i + 1]);
                i += 1;
            }
            if (!matched.spec.allowEmpty && !value.trim()) {
                throw new Error(`Falta valor para ${matched.flagName}`);
            }
            parsed[matched.spec.field] = value;
            continue;
        }

        if (arg.startsWith('-')) {
            throw new Error(`Opción desconocida: ${arg}`);
        }
        throw new Error(`Argumento no reconocido: ${arg}`);
    }

    return parsed;
}

/**
 * Ejecuta el CLI determinista de solo lectura sobre un Proyecto y escribe Markdown en stdout.
 */
async function runCli(argv = [], deps = {}) {
    const stdout = deps.stdout || process.stdout;
    const stderr = deps.stderr || process.stderr;
    const detectRepo = deps.detectRepo || detectRepository;
    const fetchData = deps.fetchData || fetchRoadmapData;

    try {
        const parsed = parseCliArgs(argv);
        if (parsed.help) {
            stdout.write(USAGE);
            return 0;
        }

        const baseCwd = deps.cwd || process.cwd();
        const projectDir = parsed.cwd ? path.resolve(baseCwd, parsed.cwd) : baseCwd;
        if (!fs.existsSync(projectDir)) {
            throw new Error(`No existe el directorio del Proyecto: ${projectDir}`);
        }

        const config = loadProjectRoadmapConfig(projectDir);
        const explicitSlug = parsed.repo || config.repository;
        const repo = explicitSlug
            ? parseRepoSlug(explicitSlug)
            : await detectRepo(projectDir);

        const rawData = await fetchData({
            owner: repo.owner,
            repo: repo.repo,
            cwd: projectDir,
        });

        const modelOptions = {
            ...config,
            showClosed: parsed.showClosed !== undefined ? parsed.showClosed : config.showClosed,
            searchText: parsed.filter !== undefined ? parsed.filter : config.searchText,
        };

        const model = buildRoadmapModel(rawData, modelOptions);
        const markdown = formatRoadmapMarkdown(model, modelOptions);
        stdout.write(markdown);
        return 0;
    } catch (err) {
        const message = err && err.message ? err.message : String(err);
        stderr.write(`Error: ${message}\n`);
        return 1;
    }
}

if (require.main === module) {
    runCli(process.argv.slice(2)).then((code) => {
        process.exitCode = code;
    });
}

module.exports = {
    USAGE,
    parseCliArgs,
    runCli,
};
