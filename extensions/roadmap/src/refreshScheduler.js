'use strict';

function createRefreshScheduler({
    getCooldownMs = () => 30000,
    isLoading = () => false,
    onTrigger = () => {},
    nowFn = () => Date.now(),
    setTimeoutFn = setTimeout,
    clearTimeoutFn = clearTimeout,
} = {}) {
    let lastRefreshAt = 0;
    let debounceTimer = null;

    const canRunNow = () => {
        if (isLoading()) return false;
        const cooldownMs = Math.max(0, Number(getCooldownMs()) || 0);
        return (nowFn() - lastRefreshAt) >= cooldownMs;
    };

    const markRefreshed = (ts = nowFn()) => {
        lastRefreshAt = ts;
    };

    const requestRefresh = ({ reason = 'auto', debounceMs = 0 } = {}) => {
        if (debounceMs > 0) {
            if (debounceTimer) {
                clearTimeoutFn(debounceTimer);
                debounceTimer = null;
            }
            debounceTimer = setTimeoutFn(() => {
                debounceTimer = null;
                if (canRunNow()) {
                    onTrigger(reason);
                }
            }, debounceMs);
            return 'scheduled';
        }

        if (!canRunNow()) {
            return 'skipped';
        }
        onTrigger(reason);
        return 'triggered';
    };

    const dispose = () => {
        if (debounceTimer) {
            clearTimeoutFn(debounceTimer);
            debounceTimer = null;
        }
    };

    return {
        markRefreshed,
        requestRefresh,
        dispose,
    };
}

module.exports = {
    createRefreshScheduler,
};
