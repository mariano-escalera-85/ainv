'use strict';

const { escapeHtml } = require('./markdownRenderer');

const DEFAULT_ROW_HEIGHT = 84;
const DEFAULT_LANE_SPACING = 20;
const DEFAULT_PAD_X = 18;
const FEATURE_LANE_COLORS = [
    'var(--ig-lane-1)',
    'var(--ig-lane-2)',
    'var(--ig-lane-3)',
    'var(--ig-lane-4)',
    'var(--ig-lane-5)',
    'var(--ig-lane-6)',
];

function laneColorForIndex(index) {
    if (index === 0) return 'var(--ig-lane-0)';
    return FEATURE_LANE_COLORS[(index - 1) % FEATURE_LANE_COLORS.length];
}

function normalizeBranchName(name) {
    if (!name || typeof name !== 'string') return '';
    return name.trim();
}

function assignBranchLanes(stages, gitState, options = {}) {
    const list = Array.isArray(stages) ? stages : [];
    const rowHeight = Number.isInteger(options.rowHeight) && options.rowHeight > 0
        ? options.rowHeight
        : DEFAULT_ROW_HEIGHT;
    const laneSpacing = Number.isInteger(options.laneSpacing) && options.laneSpacing > 0
        ? options.laneSpacing
        : DEFAULT_LANE_SPACING;
    const padX = Number.isInteger(options.padX) && options.padX > 0
        ? options.padX
        : DEFAULT_PAD_X;

    const baseBranch = normalizeBranchName(gitState && gitState.baseBranch);
    const lanes = [
        {
            index: 0,
            name: baseBranch || 'base',
            isBase: true,
            color: laneColorForIndex(0),
        },
    ];
    const laneIndexByName = new Map();
    if (baseBranch) {
        laneIndexByName.set(baseBranch, 0);
    }

    const stagePositions = list.map((stage, stageIndex) => {
        const safeStage = stage || {};
        const stageKind = safeStage.stageKind || 'maintenance';
        const integrationStage = safeStage.integrationStage || 'published';
        const rawBranch = normalizeBranchName(safeStage.branchName);

        let lane = 0;
        const forceBaseLane = stageKind === 'milestone-marker'
            || !rawBranch
            || (baseBranch && rawBranch === baseBranch);

        if (!forceBaseLane) {
            if (laneIndexByName.has(rawBranch)) {
                lane = laneIndexByName.get(rawBranch);
            } else {
                lane = lanes.length;
                laneIndexByName.set(rawBranch, lane);
                lanes.push({
                    index: lane,
                    name: rawBranch,
                    isBase: false,
                    color: laneColorForIndex(lane),
                });
            }
        }

        return {
            id: safeStage.id || `stage:${stageIndex}`,
            stageIndex,
            lane,
            x: padX + lane * laneSpacing,
            y: stageIndex * rowHeight + Math.round(rowHeight / 2),
            stageKind,
            isRetro: Boolean(safeStage.isRetro),
            integrationStage,
            branchName: rawBranch || (baseBranch || ''),
        };
    });

    const width = Math.max(40, padX * 2 + Math.max(0, lanes.length - 1) * laneSpacing);
    const height = list.length > 0 ? list.length * rowHeight : rowHeight;

    return {
        lanes,
        stagePositions,
        width,
        height,
        rowHeight,
        laneSpacing,
        padX,
    };
}

function stageNodeFill(pos) {
    if (pos.stageKind === 'working-tree') return 'var(--ig-working-tree)';
    if (pos.stageKind === 'milestone-marker') return 'var(--ig-milestone)';
    if (pos.stageKind === 'merge') return 'var(--ig-merge)';
    if (pos.isRetro) return 'var(--ig-retro)';
    if (pos.integrationStage === 'in-work') return 'var(--ig-working-tree)';
    if (pos.integrationStage === 'local' || pos.integrationStage === 'branch') return 'var(--ig-pending)';
    return laneColorForIndex(pos.lane);
}

function sanitizeClassToken(value) {
    return String(value || '').replace(/[^a-zA-Z0-9_-]/g, '-');
}

function renderStageNodeShape(pos) {
    const fill = stageNodeFill(pos);
    const ring = 'var(--ig-node-ring)';

    if (pos.stageKind === 'working-tree') {
        return `<circle cx="${pos.x}" cy="${pos.y}" r="8" fill="none" stroke="${fill}" stroke-width="1.8" stroke-dasharray="3 2" />`
            + `<circle cx="${pos.x}" cy="${pos.y}" r="3.5" fill="${fill}" />`;
    }
    if (pos.stageKind === 'milestone-marker') {
        const d = 7.5;
        const points = `${pos.x},${pos.y - d} ${pos.x + d},${pos.y} ${pos.x},${pos.y + d} ${pos.x - d},${pos.y}`;
        return `<line x1="${pos.x - 12}" y1="${pos.y}" x2="${pos.x + 12}" y2="${pos.y}" stroke="${fill}" stroke-width="1.5" opacity="0.6" />`
            + `<polygon points="${points}" fill="${fill}" stroke="${ring}" stroke-width="1.8" />`;
    }
    if (pos.stageKind === 'merge') {
        return `<circle cx="${pos.x}" cy="${pos.y}" r="7.5" fill="${ring}" stroke="${fill}" stroke-width="2.2" />`
            + `<circle cx="${pos.x}" cy="${pos.y}" r="3" fill="${fill}" />`;
    }
    if (pos.stageKind === 'maintenance') {
        const size = 11;
        const half = size / 2;
        return `<rect x="${pos.x - half}" y="${pos.y - half}" width="${size}" height="${size}" rx="2.5" fill="${fill}" stroke="${ring}" stroke-width="1.8" />`;
    }
    return `<circle cx="${pos.x}" cy="${pos.y}" r="6.2" fill="${fill}" stroke="${ring}" stroke-width="2" />`;
}

function formatNodeTitle(stage, pos) {
    const label = stage && stage.label ? stage.label : pos.stageKind;
    const branch = pos.branchName ? ` · rama ${pos.branchName}` : '';
    const stageText = pos.integrationStage === 'in-work'
        ? 'en trabajo'
        : (pos.integrationStage === 'published' ? 'publicado' : 'local');
    return `${label}${branch} (${stageText})`;
}

function renderIntegrationSvg(stages, layout) {
    const list = Array.isArray(stages) ? stages : [];
    const safeLayout = layout && Array.isArray(layout.stagePositions)
        ? layout
        : assignBranchLanes(list, null);

    const { lanes, stagePositions, width, height } = safeLayout;
    const baseName = lanes[0] ? lanes[0].name : 'base';
    const featureCount = Math.max(0, lanes.length - 1);
    const ariaLabel = `Grafo de Línea de Integración: rama base ${baseName}, ${featureCount} rama${featureCount === 1 ? '' : 's'} feature, ${list.length} etapa${list.length === 1 ? '' : 's'}`;

    const parts = [];
    parts.push(
        `<svg class="ig-svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeHtml(ariaLabel)}">`
    );
    parts.push(`<title>${escapeHtml(ariaLabel)}</title>`);

    // Vertical guide lines per lane
    if (stagePositions.length > 0) {
        const lane0X = safeLayout.padX;
        const firstY = stagePositions[0].y;
        const lastY = stagePositions[stagePositions.length - 1].y;
        const guideTop = Math.max(0, firstY - 24);
        const guideBottom = Math.min(height, lastY + 24);
        parts.push(
            `<line class="ig-lane-line is-base" x1="${lane0X}" y1="${guideTop}" x2="${lane0X}" y2="${guideBottom}" stroke="var(--ig-lane-0)" stroke-width="2" stroke-opacity="0.35" />`
        );

        for (const lane of lanes) {
            if (lane.isBase) continue;
            const onLane = stagePositions.filter((p) => p.lane === lane.index);
            if (onLane.length < 2) continue;
            const x = safeLayout.padX + lane.index * safeLayout.laneSpacing;
            const topY = onLane[0].y;
            const bottomY = onLane[onLane.length - 1].y;
            parts.push(
                `<line class="ig-lane-line is-feature" data-lane="${lane.index}" x1="${x}" y1="${topY}" x2="${x}" y2="${bottomY}" stroke="${lane.color}" stroke-width="2" stroke-opacity="0.45"><title>${escapeHtml(lane.name)}</title></line>`
            );
        }
    }

    // Branch / merge curve connectors between consecutive stages
    for (let i = 0; i < stagePositions.length - 1; i += 1) {
        const curr = stagePositions[i];
        const next = stagePositions[i + 1];
        const midY = Math.round((curr.y + next.y) / 2);

        if (curr.lane === next.lane) {
            const color = laneColorForIndex(curr.lane);
            parts.push(
                `<path class="ig-connector is-straight" d="M ${curr.x} ${curr.y} L ${next.x} ${next.y}" fill="none" stroke="${color}" stroke-width="2" stroke-opacity="0.7" />`
            );
        } else {
            const connectorKind = curr.lane === 0 ? 'is-merge' : (next.lane === 0 ? 'is-branch' : 'is-switch');
            const color = laneColorForIndex(Math.max(curr.lane, next.lane));
            parts.push(
                `<path class="ig-connector ${connectorKind}" d="M ${curr.x} ${curr.y} C ${curr.x} ${midY}, ${next.x} ${midY}, ${next.x} ${next.y}" fill="none" stroke="${color}" stroke-width="2" stroke-opacity="0.85" />`
            );
        }
    }

    // Semantic stage nodes
    for (let i = 0; i < stagePositions.length; i += 1) {
        const pos = stagePositions[i];
        const stage = list[i] || {};
        const kindCls = `ig-kind-${sanitizeClassToken(pos.stageKind)}`;
        const stageCls = `ig-stage-${sanitizeClassToken(pos.integrationStage)}`;
        const retroCls = pos.isRetro ? ' ig-is-retro' : '';
        const title = formatNodeTitle(stage, pos);
        parts.push(
            `<g class="ig-node ${kindCls} ${stageCls}${retroCls}" data-stage-id="${escapeHtml(pos.id)}" data-lane="${pos.lane}">`
            + `<title>${escapeHtml(title)}</title>`
            + renderStageNodeShape(pos)
            + `</g>`
        );
    }

    parts.push('</svg>');
    return parts.join('');
}

module.exports = {
    DEFAULT_ROW_HEIGHT,
    DEFAULT_LANE_SPACING,
    DEFAULT_PAD_X,
    assignBranchLanes,
    renderIntegrationSvg,
};
