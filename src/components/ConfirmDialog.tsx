import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { Portal } from './Portal';

export interface ConfirmRequest {
    title: string;
    /** One paragraph per entry. */
    body: string[];
    confirmLabel: string;
    onConfirm: () => void;
}

/** Asks before something that can't be undone. Focus starts on Cancel, so
 *  a stray Return never deletes anything. */
export const ConfirmDialog: React.FC<{ request: ConfirmRequest | null; onClose: () => void }> = ({ request, onClose }) => {
    const { t } = useTranslation();
    const dialogRef = useDialogFocus(!!request);

    useEffect(() => {
        if (!request) return;
        const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [request, onClose]);

    if (!request) return null;
    return (
        <Portal>
            <div className="modal-overlay" onClick={onClose}>
                <div
                    ref={dialogRef}
                    className="modal-content confirm-dialog"
                    role="alertdialog"
                    aria-modal="true"
                    aria-labelledby="confirm-title"
                    aria-describedby="confirm-body"
                    onClick={e => e.stopPropagation()}
                    // Space presses the focused button here; it must not also reach
                    // the global play/pause shortcut.
                    onKeyDown={e => { if (e.key === ' ' || e.key.startsWith('Arrow')) e.stopPropagation(); }}
                >
                    <h3 id="confirm-title">{request.title}</h3>
                    <div id="confirm-body">{request.body.map(line => <p key={line}>{line}</p>)}</div>
                    <div className="modal-actions">
                        <button type="button" className="modal-btn secondary" autoFocus onClick={onClose}>{t('common.cancel')}</button>
                        <button type="button" className="modal-btn danger" onClick={() => { onClose(); request.onConfirm(); }}>
                            {request.confirmLabel}
                        </button>
                    </div>
                </div>
            </div>
        </Portal>
    );
};
