import { gitlabRequest } from './api.js';

// Live status of a launched pipeline: polls GitLab every few seconds, updates
// the result card and offers a cancel button while the pipeline is running.

const TERMINAL_STATUSES = new Set(['success', 'failed', 'canceled', 'skipped', 'manual', 'blocked']);
const RUNNING_STATUSES  = new Set(['created', 'pending', 'running', 'waiting_for_resource', 'preparing', 'scheduled']);

const STATUS_LABEL = {
    created:              'Created',
    pending:              'Pending',
    running:              'Running…',
    waiting_for_resource: 'Waiting',
    preparing:            'Preparing',
    scheduled:            'Scheduled',
    success:              'Passed',
    failed:               'Failed',
    canceled:             'Cancelled',
    skipped:              'Skipped',
    manual:               'Manual',
    blocked:              'Blocked',
};

// Badge colour and icon per GitLab status.
const STATUS_BADGE = {
    created:              { color: 'grey',   icon: 'clock outline' },
    pending:              { color: 'blue',   icon: 'clock outline' },
    running:              { color: 'blue',   icon: 'notched circle loading' },
    waiting_for_resource: { color: 'blue',   icon: 'hourglass half' },
    preparing:            { color: 'blue',   icon: 'cog' },
    scheduled:            { color: 'grey',   icon: 'calendar alternate outline' },
    success:              { color: 'green',  icon: 'check circle' },
    failed:               { color: 'red',    icon: 'times circle' },
    canceled:             { color: 'grey',   icon: 'ban' },
    skipped:              { color: 'grey',   icon: 'step forward' },
    manual:               { color: 'orange', icon: 'hand pointer outline' },
    blocked:              { color: 'orange', icon: 'lock' },
};
const BADGE_COLORS = ['grey', 'blue', 'green', 'red', 'orange'];

function applyStatusToEntry(entry, status) {
    const msg = entry.querySelector('.pipeline-message');
    const statusText = entry.querySelector('.pipeline-status-text');
    const cancelBtn = entry.querySelector('.pipeline-cancel-btn');

    if (statusText) {
        statusText.textContent = STATUS_LABEL[status] || status;
    }

    const badge = entry.querySelector('.pipeline-status-badge');
    const look = STATUS_BADGE[status];
    if (badge && look) {
        badge.classList.remove(...BADGE_COLORS);
        badge.classList.add(look.color);
        badge.querySelector('i').className = `${look.icon} icon`;
    }

    if (cancelBtn) {
        cancelBtn.style.display = RUNNING_STATUSES.has(status) ? '' : 'none';
    }

    if (msg) {
        msg.classList.remove('success', 'error', 'warning', 'pipeline-message--cancelled');
        if (status === 'failed') {
            msg.classList.add('error');
        } else if (status === 'canceled' || status === 'skipped') {
            msg.classList.add('pipeline-message--cancelled');
        } else {
            msg.classList.add('success');
        }
    }
}

// Collapses an older result card and stops its polling when a newer launch arrives.
export function markEntryStale(entry) {
    entry.classList.add('stale');
    const vars = entry.querySelector('.pipeline-vars');
    if (vars) vars.open = false;
    const cancelBtn = entry.querySelector('.pipeline-cancel-btn');
    if (cancelBtn) cancelBtn.style.display = 'none';
    if (entry._stopPolling) {
        entry._stopPolling();
    }
}

export function startPipelinePolling(entry, projectId, pipelineId) {
    let stopped = false;
    let timeoutId = null;

    entry._stopPolling = () => {
        stopped = true;
        if (timeoutId) clearTimeout(timeoutId);
    };

    const cancelBtn = entry.querySelector('.pipeline-cancel-btn');
    if (cancelBtn) {
        cancelBtn.addEventListener('click', async () => {
            cancelBtn.classList.add('loading');
            cancelBtn.disabled = true;
            try {
                const resp = await gitlabRequest('POST', `/projects/${projectId}/pipelines/${pipelineId}/cancel`);
                if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            } catch (e) {
                cancelBtn.classList.remove('loading');
                cancelBtn.disabled = false;
            }
            // Status update will arrive on the next poll
        });
    }

    async function poll() {
        if (stopped) return;
        try {
            const resp = await gitlabRequest('GET', `/projects/${projectId}/pipelines/${pipelineId}`);
            if (!resp.ok) return;
            const data = await resp.json();
            applyStatusToEntry(entry, data.status);
            if (TERMINAL_STATUSES.has(data.status)) return;
        } catch (_) {}
        if (!stopped) {
            timeoutId = setTimeout(poll, 5000);
        }
    }

    poll();
}
