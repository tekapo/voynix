import React, { useEffect, useMemo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useTranslation } from 'react-i18next';
import { activatable } from '../lib/a11y';
import { AlbumGroup, albumArtistLabel, groupAlbums } from '../albumGroup';
import { albumOf } from '../albumName';
import { collectionMeta } from '../collectionMeta';
import { artistOf, artistLabel, UNKNOWN_ARTIST } from '../names';
import { Track } from '../types';
import { EmptyState } from './EmptyState';
import { Icon } from './Icon';
import { RatingButtons } from './RatingButtons';
import { AlbumFavoriteButton, AlbumFavoriteMark } from './AlbumFavorite';
import { CollectionHero } from './CollectionHero';
import { AlbumThumb, ArtistThumb } from './LibraryView';
import { podcastBadge, podcastDurationText } from './trackFormat';

// Hoisted like TrackList's — one shared element per state avoids a fresh
// element per row across a library-sized list.

/** Same threshold/approach as TrackList.tsx: below it, plain DOM; above it,
 *  windowed via @tanstack/react-virtual. The left-pane names list can run to
 *  thousands of artists/albums in a large library. */
const VIRTUALIZE_THRESHOLD = 300;
const ESTIMATED_ROW_HEIGHT = 56;

/** One artist's already-sorted tracks (sortNatural order: album -> disc ->
 *  track) as consecutive album runs, keeping that order. */
function artistAlbums(tracks: Track[]): AlbumGroup[] {
    const groups: AlbumGroup[] = [];
    for (const t of tracks) {
        const album = albumOf(t);
        const last = groups[groups.length - 1];
        if (last && last.album === album) last.tracks.push(t);
        else groups.push({ album, tracks: [t], compilation: false, albumArtist: null });
    }
    return groups;
}

interface LibraryColumnsProps {
    viewMode: 'artists' | 'albums';
    /** Left pane names, already search-filtered — same list LibraryView's grid uses. */
    items: string[];
    selected: string | null;
    onSelect: (item: string) => void;
    onItemContextMenu: (e: React.MouseEvent, item: string, track: Track | null) => void;
    artFor: (item: string) => Track | null;
    /** The selected item's tracks, in natural (sortNatural) order. Empty when nothing's selected. */
    tracks: Track[];
    currentTrack: Track | null;
    /** Row picked with a click while another song plays (see TrackList). */
    selectedTrackId?: string | null;
    loadedTrackId: string | null;
    onTrackClick: (track: Track) => void;
    onTrackActivate: (track: Track) => void;
    onTrackContextMenu: (e: React.MouseEvent, track: Track) => void;
    onToggleFavorite: (track: Track) => void;
    onToggleDislike: (track: Track) => void;
    onPlay: (tracks: Track[]) => void;
    onShuffle: (tracks: Track[]) => void;
    /** False hides the hero's shuffle button (podcasts that always play in order). */
    showShuffle?: boolean;
    /** Artist-view hero's "..." — opens the artist context menu. */
    onArtistMore: (e: React.MouseEvent, artist: string, track: Track | null) => void;
    /** Each album section's "..." (both views) — opens the album context menu. */
    onAlbumMore: (e: React.MouseEvent, album: string, track: Track | null) => void;
    /** Favorite albums by name; the left pane marks them in the albums view. */
    favoriteAlbums: ReadonlySet<string>;
    onToggleAlbumFavorite: (album: string) => void;
    /** Replaces "No albums found." when the list is empty. */
    empty?: React.ReactNode;
    /** Back to the left pane on phone widths (single-pane layout). */
    onBack: () => void;
}

const AlbumSection: React.FC<{
    group: AlbumGroup;
    showArtist: boolean;
    /** The hero above already names this album: rows only. */
    bare: boolean;
    onPlay: (tracks: Track[]) => void;
    /** The row to highlight as picked but not playing. */
    cuedTrackId: string | null;
    loadedTrackId: string | null;
    onTrackClick: (track: Track) => void;
    onTrackActivate: (track: Track) => void;
    onTrackContextMenu: (e: React.MouseEvent, track: Track) => void;
    onToggleFavorite: (track: Track) => void;
    onToggleDislike: (track: Track) => void;
    onAlbumMore: (e: React.MouseEvent, album: string, track: Track | null) => void;
    favorite: boolean;
    onToggleAlbumFavorite: (album: string) => void;
}> = ({ group, showArtist, bare, onPlay, cuedTrackId, loadedTrackId, onTrackClick, onTrackActivate, onTrackContextMenu, onToggleFavorite, onToggleDislike, onAlbumMore, favorite, onToggleAlbumFavorite }) => {
    const { t } = useTranslation();
    const { album, tracks } = group;
    // Only worth a per-row artist cell when this album's own tracks disagree
    // (e.g. a compilation) — otherwise it's redundant with the section header.
    const mixedArtists = useMemo(() => new Set(tracks.map(artistOf)).size > 1, [tracks]);
    return (
        <section className="album-section">
            {!bare && <div className="album-section-header">
                <AlbumThumb
                    track={tracks[0]}
                    size={176}
                    className="album-section-art"
                />
                <div className="album-section-meta">
                    <div className="album-section-title">{album}</div>
                    {showArtist && <div className="album-section-artist">{albumArtistLabel(group, t)}</div>}
                    <div className="album-section-count">{collectionMeta(tracks, t)}</div>
                </div>
                <button className="album-section-more" aria-label={t('collectionHero.playNamed', { name: album })} onClick={() => onPlay(tracks)}>
                    <Icon name="play" size={16} />
                </button>
                <AlbumFavoriteButton album={album} favorite={favorite} onToggle={onToggleAlbumFavorite} className="album-section-more album-favorite-btn" size={16} />
                <button
                    className="album-section-more"
                    aria-label={t('libraryColumns.moreOptionsFor', { name: album })}
                    onClick={(e) => onAlbumMore(e, album, tracks[0])}
                >
                    <Icon name="more-vertical" size={16} />
                </button>
            </div>}
            <ul className="album-section-tracks">
                {tracks.map((track, index) => {
                    const isPlaying = loadedTrackId === track.id;
                    const isCued = !isPlaying && cuedTrackId === track.id;
                    return (
                        <li
                            key={track.id}
                            className={`album-track-row ${isPlaying ? 'active' : ''} ${isCued ? 'selected' : ''}`}
                            {...activatable(() => onTrackClick(track), () => onTrackActivate(track))}
                            onDoubleClick={() => onTrackActivate(track)}
                            onContextMenu={(e) => onTrackContextMenu(e, track)}
                        >
                            <div className="album-track-num">
                                {isPlaying ? <Icon name="play" size={11} /> : (track.track_no ?? index + 1)}
                            </div>
                            <div className="album-track-title">
                                {podcastBadge(track, t)}{track.title}
                                {mixedArtists && <span className="album-track-artist"> — {artistLabel(track, t)}</span>}
                            </div>
                            <RatingButtons track={track} onToggleFavorite={onToggleFavorite} onToggleDislike={onToggleDislike} className="cell-center" />
                            <div className="album-track-duration">{podcastDurationText(track)}</div>
                            <button
                                className="album-track-more"
                                aria-label={t('libraryColumns.moreOptionsFor', { name: track.title })}
                                onClick={(e) => onTrackContextMenu(e, track)}
                            >
                                <Icon name="more-vertical" size={14} />
                            </button>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
};

export const LibraryColumns: React.FC<LibraryColumnsProps> = ({
    viewMode, items, selected, onSelect, onItemContextMenu, artFor,
    tracks, currentTrack, selectedTrackId = null, loadedTrackId, onTrackClick, onTrackActivate, onTrackContextMenu, onToggleFavorite, onToggleDislike,
    onPlay, onShuffle, showShuffle, onArtistMore, onAlbumMore, favoriteAlbums, onToggleAlbumFavorite, empty, onBack,
}) => {
    const { t } = useTranslation();
    const listRef = useRef<HTMLDivElement>(null);
    const virtualized = items.length > VIRTUALIZE_THRESHOLD;
    const rowVirtualizer = useVirtualizer({
        count: items.length,
        getScrollElement: () => listRef.current,
        estimateSize: () => ESTIMATED_ROW_HEIGHT,
        overscan: 10,
        enabled: virtualized,
    });

    // Keep the selected row in view when it was restored/selected from
    // elsewhere (e.g. last-session restore), not just from a click here.
    useEffect(() => {
        if (!virtualized || !selected) return;
        const index = items.indexOf(selected);
        if (index >= 0) rowVirtualizer.scrollToIndex(index, { align: 'auto' });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selected, virtualized]);

    const albumGroups = useMemo(
        () => (viewMode === 'albums' ? groupAlbums(tracks) : artistAlbums(tracks)),
        [viewMode, tracks],
    );

    const renderRow = (item: string, extra?: { style: React.CSSProperties; measureRef: (node: Element | null) => void }) => {
        const track = artFor(item);
        return (
            <li
                key={item}
                ref={extra?.measureRef}
                data-index={items.indexOf(item)}
                style={extra?.style}
                className={`library-col-item ${selected === item ? 'active' : ''}`}
                {...activatable(() => onSelect(item))}
                aria-current={selected === item ? 'true' : undefined}
                onContextMenu={(e) => onItemContextMenu(e, item, track)}
            >
                {viewMode === 'artists'
                    ? <ArtistThumb artist={item} className="library-col-art library-col-art-round" iconSize={18} />
                    : track
                        ? <AlbumThumb track={track} size={64} className="library-col-art" iconSize={18} />
                        : <span className="library-col-icon"><Icon name="disc" size={18} /></span>}
                <span className="library-col-name">{viewMode === 'albums' && favoriteAlbums.has(item) && <AlbumFavoriteMark />}{viewMode === 'artists' && item === UNKNOWN_ARTIST ? t('common.unknownArtist') : item}</span>
            </li>
        );
    };

    return (
        <div className={`library-columns ${selected ? 'has-selection' : ''}`}>
            <div className="library-columns-left" ref={listRef}>
                {virtualized ? (
                    <ul className="library-col-list" style={{ position: 'relative', height: rowVirtualizer.getTotalSize() }}>
                        {rowVirtualizer.getVirtualItems().map((item) => renderRow(items[item.index], {
                            measureRef: rowVirtualizer.measureElement,
                            style: { position: 'absolute', top: 0, left: 0, right: 0, transform: `translateY(${item.start}px)` },
                        }))}
                    </ul>
                ) : (
                    <ul className="library-col-list">
                        {items.map(item => renderRow(item))}
                        {items.length === 0 && (
                            <li>{empty ?? <EmptyState title={viewMode === 'artists' ? t('libraryColumns.noArtistsFound') : t('libraryColumns.noAlbumsFound')} />}</li>
                        )}
                    </ul>
                )}
            </div>
            <div className="library-columns-right">
                {!selected ? (
                    <EmptyState title={viewMode === 'artists' ? t('libraryColumns.selectArtist') : t('libraryColumns.selectAlbum')} />
                ) : (
                    <>
                        <button className="library-columns-back" aria-label={t('libraryColumns.back')} onClick={onBack}>
                            <Icon name="chevron-left" size={16} /> {t('libraryColumns.back')}
                        </button>
                        <CollectionHero
                            kind={viewMode === 'artists' ? 'artist' : 'album'}
                            title={viewMode === 'artists' && selected === UNKNOWN_ARTIST ? t('common.unknownArtist') : selected}
                            tracks={tracks}
                            onPlay={() => onPlay(tracks)}
                            onShuffle={() => onShuffle(tracks)}
                            showShuffle={showShuffle}
                            favorite={viewMode === 'albums' && favoriteAlbums.has(selected)}
                            onToggleFavorite={viewMode === 'albums' ? onToggleAlbumFavorite : undefined}
                            onMore={(e) => (viewMode === 'artists' ? onArtistMore : onAlbumMore)(e, selected, tracks[0] ?? null)}
                        />
                        <div className="album-sections">
                            {albumGroups.map(g => (
                                <AlbumSection
                                    key={g.tracks[0].id}
                                    group={g}
                                    showArtist={viewMode === 'albums'}
                                    bare={viewMode === 'albums' && albumGroups.length === 1}
                                    onPlay={onPlay}
                                    cuedTrackId={selectedTrackId ?? currentTrack?.id ?? null}
                                    loadedTrackId={loadedTrackId}
                                    onTrackClick={onTrackClick}
                                    onTrackActivate={onTrackActivate}
                                    onTrackContextMenu={onTrackContextMenu}
                                    onToggleFavorite={onToggleFavorite}
                                    onToggleDislike={onToggleDislike}
                                    onAlbumMore={onAlbumMore}
                                    favorite={favoriteAlbums.has(g.album)}
                                    onToggleAlbumFavorite={onToggleAlbumFavorite}
                                />
                            ))}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};
