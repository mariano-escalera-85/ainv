'use strict';

function statusLabelForCategory(category) {
    switch (category) {
        case 'frontier':
            return 'Frontera (listo hoy)';
        case 'in-progress':
            return 'En progreso';
        case 'human-gate':
            return 'Puerta humana';
        case 'blocked':
            return 'Bloqueado';
        case 'needs-triage':
            return 'Por clasificar (triage)';
        case 'review-notes':
            return 'Bandeja de Notas';
        case 'container':
            return 'Spec / Contenedor';
        case 'closed':
            return 'Completado';
        case 'closed-not-planned':
            return 'Cerrado (no planeado / absorbido)';
        default:
            return 'Abierto';
    }
}

function buildIssueDescription(node, { compact = false } = {}) {
    const { meta } = node;

    if (meta.category === 'review-notes') {
        if (meta.checklistTotal > 0) {
            const pending = meta.checklistPending;
            const suffix = pending === 1 ? 'pendiente' : 'pendientes';
            return `${pending} ${suffix} (${meta.checklistDone}/${meta.checklistTotal})`;
        }
        return 'Sin notas en checklist';
    }

    const parts = [];

    if (meta.category === 'frontier') {
        parts.push('Listo');
    } else if (meta.category === 'container' && meta.isReadyToClose) {
        parts.push('Listo para cerrar');
    } else if (meta.category === 'human-gate' && meta.openBlocking.length > 0) {
        parts.push(`desbloquea: ${meta.openBlocking.map((b) => `#${b.number}`).join(', ')}`);
    } else if (meta.category === 'blocked' && meta.openBlockers.length > 0) {
        parts.push(`bloq: ${meta.openBlockers.map((b) => `#${b.number}`).join(', ')}`);
    } else if (meta.category === 'closed-not-planned') {
        parts.push('absorbido');
    }

    if (meta.subTotal > 0) {
        parts.push(`${meta.subDone}/${meta.subTotal}`);
    }
    if (meta.checklistTotal > 0) {
        parts.push(`${meta.checklistDone}/${meta.checklistTotal} tareas`);
    }

    if (compact && node.issue.milestone) {
        parts.push(node.issue.milestone.title.split('—')[0].trim());
    }

    return parts.join(' · ');
}

module.exports = {
    statusLabelForCategory,
    buildIssueDescription,
};
