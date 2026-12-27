import React from 'react';

interface EmptyStateProps {
    title: string;
    /** What to do about it, when that isn't obvious. */
    hint?: string;
    action?: { label: string; onClick: () => void; disabled?: boolean };
}

export const EmptyState: React.FC<EmptyStateProps> = ({ title, hint, action }) => (
    <div className="empty-state">
        <p className="empty-state-title">{title}</p>
        {hint && <p className="empty-state-hint">{hint}</p>}
        {action && (
            <button type="button" className="modal-btn secondary" disabled={action.disabled} onClick={action.onClick}>
                {action.label}
            </button>
        )}
    </div>
);
