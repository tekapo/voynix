import React from 'react';
import { useTranslation } from 'react-i18next';
import { Playlist, Track, TrackKind } from '../types';
import { useMenuPosition } from '../hooks/useMenuPosition';
import { useMenuKeyboard } from '../hooks/useMenuKeyboard';
import { AddToPlaylistMenu, KindItems, MenuDivider, SubMenu } from './Menu';

interface ContextMenuProps {
    visible: boolean;
    x: number;
    y: number;
    track: Track | null;
    playlists: Playlist[];
    onAddToPlaylist: (playlistId: string, track: Track) => void;
    onAddToQueue?: (track: Track) => void;
    onRemoveFromPlaylist?: (track: Track) => void;
    onShowInFinder: (track: Track) => void;
    onSetArtwork: (track: Track) => void;
    onFindAlbumCover?: (track: Track) => void;
    onSetAlbumCover?: (track: Track) => void;
    onResetAlbumCover?: (track: Track) => void;
    onToggleFavorite: (track: Track) => void;
    onToggleDislike: (track: Track) => void;
    onSetKind?: (track: Track, kind: TrackKind) => void;
    onSetPlayState?: (track: Track, state: 'unplayed' | 'played') => void;
    onGetInfo?: (track: Track) => void;
    onClose: () => void;
}

export const TrackContextMenu: React.FC<ContextMenuProps> = ({
    visible,
    x,
    y,
    track,
    playlists,
    onAddToPlaylist,
    onAddToQueue,
    onRemoveFromPlaylist,
    onShowInFinder,
    onSetArtwork,
    onFindAlbumCover,
    onSetAlbumCover,
    onResetAlbumCover,
    onToggleFavorite,
    onToggleDislike,
    onSetKind,
    onSetPlayState,
    onGetInfo,
    onClose
}) => {
    const { t } = useTranslation();
    const { ref, style } = useMenuPosition(visible, x, y);
    const menuProps = useMenuKeyboard(ref, visible, onClose);
    if (!visible) return null;
    const kind: TrackKind = track?.kind ?? 'music';
    const item = (label: string, run: (track: Track) => void) => (
        <div role="menuitem" tabIndex={-1} className="context-menu-item" onClick={() => {
            if (track) run(track);
            onClose();
        }}>
            {label}
        </div>
    );

    return (
        <div
            ref={ref}
            className="context-menu" {...menuProps}
            style={style}
            onClick={(e) => e.stopPropagation()}
        >
            {onAddToQueue && item(t('contextMenu.addToQueue'), onAddToQueue)}
            <AddToPlaylistMenu playlists={playlists} onSelect={(id) => {
                if (track) onAddToPlaylist(id, track);
                onClose();
            }} />
            {onRemoveFromPlaylist && item(t('contextMenu.removeFromPlaylist'), onRemoveFromPlaylist)}
            <MenuDivider />
            {item(track?.favorite ? t('contextMenu.removeThumbUp') : t('contextMenu.thumbUp'), onToggleFavorite)}
            {item(track?.disliked ? t('contextMenu.removeThumbDown') : t('contextMenu.thumbDown'), onToggleDislike)}
            {kind === 'podcast' && onSetPlayState && item(
                track?.play_state === 'played' ? t('contextMenu.markAsUnplayed') : t('contextMenu.markAsPlayed'),
                (tr) => onSetPlayState(tr, tr.play_state === 'played' ? 'unplayed' : 'played'),
            )}
            <MenuDivider />
            {onGetInfo && item(t('contextMenu.getInfo'), onGetInfo)}
            {onSetKind && (
                <SubMenu label={t('contextMenu.kind')}>
                    <KindItems kind={kind} onSelect={(k) => {
                        if (track) onSetKind(track, k);
                        onClose();
                    }} />
                </SubMenu>
            )}
            <SubMenu label={t('contextMenu.cover')}>
                {onFindAlbumCover && item(t('contextMenu.findAlbumCover'), onFindAlbumCover)}
                {onSetAlbumCover && item(t('contextMenu.setAlbumCover'), onSetAlbumCover)}
                {onResetAlbumCover && item(t('contextMenu.resetAlbumCover'), onResetAlbumCover)}
                {onFindAlbumCover && <MenuDivider />}
                {item(t('contextMenu.setArtwork'), onSetArtwork)}
            </SubMenu>
            {item(t('contextMenu.showInFinder'), onShowInFinder)}
        </div>
    );
};
