import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Portal } from './Modals';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useAlbumThumb } from '../albumArt';
import { TrackCover } from './CoverArt';
import { effectiveAlbum } from '../albumName';
import { Track } from '../types';
import { formatDuration } from './trackFormat';
import { Icon } from './Icon';
import { useModalKeys } from '../hooks/useModalKeys';
import { artistLabel } from '../names';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

export interface AlbumTagFields {
    /** Each field is omitted when the user didn't touch it: every track then
     *  keeps its own value, which may differ from the one shown. */
    artist?: string;
    album?: string;
    genre?: string;
}

interface AlbumInfoModalProps {
    /** Every track in this album (sortNatural'd), or `[]` to render nothing —
     *  mirrors TrackInfoModal's `track: Track | null`. */
    tracks: Track[];
    onClose: () => void;
    /** Rewrites artist/album on every track's file + DB row. `onProgress` is
     *  called after each file so the Save button can show "Saving… n/total". */
    genreSuggestions?: string[];
    onSave: (tracks: Track[], fields: AlbumTagFields, onProgress: (done: number, total: number) => void) => Promise<void>;
}

type Tab = 'details' | 'tracks';

/** The value every track shares, or null when they differ. */
const common = (tracks: Track[], field: 'artist' | 'genre'): string | null => {
    const first = tracks[0]?.[field] ?? '';
    return tracks.every(t => (t[field] ?? '') === first) ? first : null;
};
const commonGenre = (tracks: Track[]): string => common(tracks, 'genre') ?? '';

/**
 * Album-level "Get Info…" — same fixed-header/scrolling-body/fixed-footer
 * shell as TrackInfoModal (shares the `.info-modal-*` CSS), but edits
 * artist/album across every track in the album at once (title/disc/track are
 * per-track and stay out of scope here — use the track's own Get Info for
 * those). See App.tsx's handleSaveAlbumTags for the per-file write loop.
 */
export const AlbumInfoModal: React.FC<AlbumInfoModalProps> = ({ tracks, onClose, onSave, genreSuggestions = [] }) => {
    const { t } = useTranslation();
    const [artist, setArtist] = useState('');
    const [album, setAlbum] = useState('');
    const [genre, setGenre] = useState('');
    const [tab, setTab] = useState<Tab>('details');
    const [saving, setSaving] = useState(false);
    const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [confirmDiscard, setConfirmDiscard] = useState(false);

    const albumInputRef = useRef<HTMLInputElement>(null);
    const first = tracks[0] ?? null;
    const art = useAlbumThumb(first, 96);
    // The values the form opened with. Not read from `tracks` each time: after a
    // partly failed save some tracks already carry the new ones.
    const [initial, setInitial] = useState<{ artist: string | null; album: string; genre: string }>({ artist: '', album: '', genre: '' });
    const commonArtist = initial.artist;
    // A blank field on an album with several artists means "leave them alone",
    // never "erase them all".
    const artistChanged = commonArtist === null ? artist.trim() !== '' : artist !== commonArtist;

    const albumChanged = album !== initial.album;
    const genreChanged = genre !== initial.genre;

    // Only when another album is opened: a library reload brings new track
    // objects, and must not wipe what the user typed or a save error.
    const openedKey = tracks.map(t => t.id).join('\n');
    useEffect(() => {
        if (tracks.length === 0) return;
        const opened = { artist: common(tracks, 'artist'), album: tracks[0].album ?? '', genre: commonGenre(tracks) };
        setInitial(opened);
        setArtist(opened.artist ?? '');
        setAlbum(opened.album);
        setGenre(opened.genre);
        setTab('details');
        setError(null);
        setConfirmDiscard(false);
        setProgress(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [openedKey]);

    useEffect(() => {
        if (tracks.length > 0) albumInputRef.current?.focus();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tracks.length > 0]);

    const dirty = tracks.length > 0 && (
        artistChanged || albumChanged || genreChanged
    );

    const stats = useMemo(() => {
        const totalDuration = tracks.reduce((s, t) => s + (t.duration || 0), 0);
        const totalPlays = tracks.reduce((s, t) => s + (t.play_count ?? 0), 0);
        const favorites = tracks.filter(t => t.favorite).length;
        const addedDates = tracks.map(t => t.added_at).filter((d): d is number => !!d);
        const earliestAdded = addedDates.length ? Math.min(...addedDates) : null;
        return { totalDuration, totalPlays, favorites, earliestAdded };
    }, [tracks]);

    const handleSave = async () => {
        if (tracks.length === 0) return;
        setSaving(true);
        setError(null);
        setProgress({ done: 0, total: tracks.length });
        try {
            await onSave(tracks, {
                ...(artistChanged ? { artist: artist.trim() } : {}),
                ...(albumChanged ? { album: album.trim() } : {}),
                ...(genreChanged ? { genre: genre.trim() } : {}),
            }, (done, total) => setProgress({ done, total }));
            onClose();
        } catch (err) {
            console.error('Failed to save album tags:', err);
            setError(String(err instanceof Error ? err.message : err));
        } finally {
            setSaving(false);
            setProgress(null);
        }
    };

    const requestClose = () => {
        if (dirty && !saving) {
            setConfirmDiscard(true);
            return;
        }
        onClose();
    };

    useModalKeys({ onEscape: requestClose, onSave: handleSave, canSave: dirty && !saving });

    const dialogRef = useDialogFocus(tracks.length > 0);
    if (tracks.length === 0) return null;

    // The `album` field above is the raw, editable tag (blank when untagged,
    // so the user can type in a real one). The header title falls back to
    // the folder-derived name instead of a bare "Unknown Album" when it's
    // still blank, matching what the Albums grid already groups this under.
    const albumFallback = effectiveAlbum(first ?? tracks[0]) ?? t('albumInfo.unknownAlbum');

    return (
        <Portal><div className="modal-overlay" onClick={requestClose}>
            <div className="modal-content info-modal" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="album-info-title" onClick={e => e.stopPropagation()}>
                <div className="info-modal-header">
                    {first
                        ? <TrackCover track={first} artUrl={art} className="info-modal-art" />
                        : <div className="info-modal-art info-modal-art-placeholder"><Icon name="disc" size={28} /></div>}
                    <div className="info-modal-header-text">
                        <div className="info-modal-title" id="album-info-title" title={album || albumFallback}>{album || albumFallback}</div>
                        <div className="info-modal-subtitle">{commonArtist === null && !artistChanged ? t('common.variousArtists') : artistLabel({ artist }, t)}</div>
                    </div>
                </div>

                <div className="settings-tabs info-modal-tabs" role="tablist">
                    <button type="button" role="tab" aria-selected={tab === 'details'}
                        className={`settings-tab${tab === 'details' ? ' active' : ''}`}
                        onClick={() => setTab('details')}>
                        {t('albumInfo.details')}
                    </button>
                    <button type="button" role="tab" aria-selected={tab === 'tracks'}
                        className={`settings-tab${tab === 'tracks' ? ' active' : ''}`}
                        onClick={() => setTab('tracks')}>
                        {t('albumInfo.tracks')}
                    </button>
                </div>

                <div className="info-modal-body">
                    {tab === 'details' && (
                        <form className="info-modal-form" onSubmit={(e) => { e.preventDefault(); if (dirty) handleSave(); }}>
                            <div className="info-modal-fields">
                                <label htmlFor="album-info-artist">{t('albumInfo.artist')}</label>
                                <input id="album-info-artist" ref={albumInputRef} type="text" className="modal-input"
                                    value={artist} onChange={(e) => setArtist(e.target.value)}
                                    placeholder={commonArtist === null ? t('common.variousArtists') : undefined} />

                                <label htmlFor="album-info-album">{t('albumInfo.album')}</label>
                                <input id="album-info-album" type="text" className="modal-input"
                                    value={album} onChange={(e) => setAlbum(e.target.value)} />

                                <label htmlFor="album-info-genre">{t('albumInfo.genre')}</label>
                                <input id="album-info-genre" type="text" className="modal-input" list="album-info-genre-list"
                                    value={genre} onChange={(e) => setGenre(e.target.value)}
                                    placeholder={commonGenre(tracks) === '' && tracks.some(t => t.genre) ? t('albumInfo.genreMixed') : undefined} />
                                <datalist id="album-info-genre-list">
                                    {genreSuggestions.map(g => <option key={g} value={g} />)}
                                </datalist>
                            </div>
                            {/* Enter-to-submit needs a submit button in the form. */}
                            <button type="submit" style={{ display: 'none' }} aria-hidden="true" />

                            <div className="info-modal-chips">
                                <span className="info-modal-chip">{t('albumInfo.tracksCount', { count: tracks.length })}</span>
                                <span className="info-modal-chip">{formatDuration(stats.totalDuration)}</span>
                                <span className="info-modal-chip">
                                    <Icon name="play" size={12} /> {stats.totalPlays}
                                </span>
                                {stats.favorites > 0 && (
                                    <span className="info-modal-chip">
                                        <Icon name="thumb-up-filled" size={12} /> {t('albumInfo.favoritesCount', { count: stats.favorites })}
                                    </span>
                                )}
                                {stats.earliestAdded && (
                                    <span className="info-modal-chip">{t('albumInfo.added', { date: new Date(stats.earliestAdded).toLocaleDateString(i18n.language) })}</span>
                                )}
                            </div>
                        </form>
                    )}

                    {tab === 'tracks' && (
                        <div className="album-info-track-list">
                            {tracks.map(t => (
                                <div key={t.id} className="album-info-track-row">
                                    <span className="album-info-track-no">{t.track_no ?? ''}</span>
                                    <span className="album-info-track-title" title={t.title}>{t.title}</span>
                                    <span className="album-info-track-duration">{formatDuration(t.duration)}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {error && <div className="notice-banner is-error info-modal-error">{error}</div>}

                <div className="info-modal-footer">
                    {confirmDiscard ? (
                        <div className="info-modal-confirm-discard">
                            <span>{t('albumInfo.unsavedChanges')}</span>
                            <div className="info-modal-confirm-actions">
                                <button type="button" className="modal-btn" onClick={() => setConfirmDiscard(false)}>{t('albumInfo.keepEditing')}</button>
                                <button type="button" className="modal-btn cancel" onClick={onClose}>{t('albumInfo.discard')}</button>
                            </div>
                        </div>
                    ) : (
                        <div className="modal-actions info-modal-footer-actions" style={{ width: '100%', justifyContent: 'flex-end' }}>
                            <button type="button" className="modal-btn cancel" onClick={requestClose}>{t('albumInfo.cancel')}</button>
                            <button type="button" className="modal-btn confirm" disabled={!dirty || saving} onClick={handleSave}>
                                {saving && progress ? t('albumInfo.savingProgress', { done: progress.done, total: progress.total }) : saving ? t('albumInfo.saving') : t('albumInfo.save')}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div></Portal>
    );
};
