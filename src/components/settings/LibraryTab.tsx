import React from 'react';
import { useTranslation } from 'react-i18next';
import { SKIP_MIN_MAX, SkipRule } from '../../smartLists';

export interface LibraryTabProps {
    /** Scanning disables the backup buttons (an import re-scans any new folders). */
    isScanning: boolean;
    showPathColumn: boolean;
    onTogglePathColumn: (next: boolean) => void;
    /** Play Podcast playlists in order even while shuffle is on. */
    excludeDisliked: boolean;
    onToggleExcludeDisliked: (next: boolean) => void;
    /** "Hide often-skipped songs from the auto lists" and its thresholds. */
    skipRule: SkipRule;
    onChangeSkipRule: (change: Partial<SkipRule>) => void;
    podcastNoShuffle: boolean;
    onTogglePodcastNoShuffle: (next: boolean) => void;
    /** Bulk "Fetch Missing Artist Images" (Deezer) — see useArtworkActions.ts. */
    artistImageFetchProgress?: { done: number; total: number; found: number } | null;
    onFetchMissingArtistImages: () => void;
    onCancelFetchMissingArtistImages: () => void;
    /** Export/import a single JSON snapshot of playlists/folders/settings
     *  (desktop only) — see useBackup.ts. Disabled while isScanning, same as
     *  the folder actions (an import re-scans any new folders). */
    onExportBackup: () => void;
    onImportBackup: () => void;
}

export const LibraryTab: React.FC<LibraryTabProps> = ({
    isScanning,
    showPathColumn,
    onTogglePathColumn,
    excludeDisliked,
    onToggleExcludeDisliked,
    skipRule,
    onChangeSkipRule,
    podcastNoShuffle,
    onTogglePodcastNoShuffle,
    artistImageFetchProgress = null,
    onFetchMissingArtistImages,
    onCancelFetchMissingArtistImages,
    onExportBackup,
    onImportBackup,
}) => {
    const { t } = useTranslation();
    return (
        <>
            <div className="settings-section">
                <div className="settings-section-header">
                    <h4>{t('settings.trackList')}</h4>
                </div>
                <label className="settings-toggle">
                    <input
                        type="checkbox"
                        checked={showPathColumn}
                        onChange={e => onTogglePathColumn(e.target.checked)}
                    />
                    {t('settings.showPathColumn')}
                </label>
                <label className="settings-toggle">
                    <input
                        type="checkbox"
                        checked={excludeDisliked}
                        onChange={e => onToggleExcludeDisliked(e.target.checked)}
                    />
                    {t('settings.excludeDisliked')}
                </label>
                <p className="settings-hint">
                    {t('settings.excludeDislikedHint')}
                </p>
                <label className="settings-toggle">
                    <input
                        type="checkbox"
                        checked={skipRule.enabled}
                        onChange={e => onChangeSkipRule({ enabled: e.target.checked })}
                    />
                    {t('settings.excludeSkipped')}
                </label>
                <div className="settings-subgroup">
                    <select
                        className="settings-folder-kind"
                        aria-label={t('settings.skipMin')}
                        disabled={!skipRule.enabled}
                        value={skipRule.min}
                        onChange={e => onChangeSkipRule({ min: Number(e.target.value) })}
                    >
                        {Array.from({ length: SKIP_MIN_MAX }, (_, i) => i + 1).map(n => (
                            <option key={n} value={n}>{t('settings.skipMinOption', { count: n })}</option>
                        ))}
                    </select>
                    <label className="settings-toggle">
                        <input
                            type="checkbox"
                            disabled={!skipRule.enabled}
                            checked={skipRule.moreThanPlays}
                            onChange={e => onChangeSkipRule({ moreThanPlays: e.target.checked })}
                        />
                        {t('settings.skipMoreThanPlays')}
                    </label>
                </div>
                <p className="settings-hint">
                    {t('settings.excludeSkippedHint')}
                </p>
            </div>
            <div className="settings-section">
                <div className="settings-section-header">
                    <h4>{t('settings.playback')}</h4>
                </div>
                <label className="settings-toggle">
                    <input
                        type="checkbox"
                        checked={podcastNoShuffle}
                        onChange={e => onTogglePodcastNoShuffle(e.target.checked)}
                    />
                    {t('settings.dontShufflePodcasts')}
                </label>
                <p className="settings-hint">
                    {t('settings.shuffleHint')}
                </p>
            </div>
            <div className="settings-section">
                <div className="settings-section-header">
                    <h4>{t('settings.artistImages')}</h4>
                </div>
                <p className="settings-hint">
                    {t('settings.artistImagesHint')}
                </p>
                {artistImageFetchProgress ? (
                    <div className="sync-progress">
                        <p className="settings-hint">
                            {t('settings.fetchingArtistImages', {
                                done: artistImageFetchProgress.done,
                                total: artistImageFetchProgress.total,
                                found: artistImageFetchProgress.found,
                            })}
                        </p>
                        {artistImageFetchProgress.total > 0 && (
                            <div className="sync-progress-track">
                                <div
                                    className="sync-progress-fill"
                                    style={{
                                        width: `${Math.round(100 * artistImageFetchProgress.done / artistImageFetchProgress.total)}%`
                                    }}
                                />
                            </div>
                        )}
                        <button type="button" className="modal-btn secondary" onClick={onCancelFetchMissingArtistImages}>
                            {t('settings.cancel')}
                        </button>
                    </div>
                ) : (
                    <button type="button" className="modal-btn secondary" onClick={onFetchMissingArtistImages}>
                        {t('settings.fetchMissingArtistImages')}
                    </button>
                )}
            </div>
            <div className="settings-section">
                <div className="settings-section-header">
                    <h4>{t('settings.backup')}</h4>
                </div>
                <p className="settings-hint">
                    {t('settings.backupHint')}
                </p>
                <div className="settings-folder-actions">
                    <button type="button" className="modal-btn secondary" disabled={isScanning} onClick={onExportBackup}>
                        {t('settings.exportBackup')}
                    </button>
                    <button type="button" className="modal-btn secondary" disabled={isScanning} onClick={onImportBackup}>
                        {t('settings.importBackup')}
                    </button>
                </div>
            </div>
        </>
    );
};
