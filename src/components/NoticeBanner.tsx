import React from 'react';
import { useTranslation } from 'react-i18next';
import type { Notice } from '../notice';
import { Icon } from './Icon';

/** The visible notice. The text is announced by a separate live region, which
 *  has to be mounted before the notice appears, so it is hidden from
 *  assistive tech here. */
export const NoticeBanner: React.FC<{ notice: Notice; onDismiss: () => void }> = ({ notice, onDismiss }) => {
    const { t } = useTranslation();
    return (
        <div className={`notice-banner is-${notice.tone}`}>
            {notice.tone === 'success' && <Icon name="check" size={16} />}
            <span className="notice-banner-text" aria-hidden="true">{notice.text}</span>
            <button type="button" className="notice-banner-dismiss" aria-label={t('common.close')} onClick={onDismiss}>
                <Icon name="x" size={14} />
            </button>
        </div>
    );
};
