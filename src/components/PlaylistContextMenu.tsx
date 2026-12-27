import React from 'react';
import { useTranslation } from 'react-i18next';
import { TrackKind } from '../types';
import { useMenuPosition } from '../hooks/useMenuPosition';
import { useMenuKeyboard } from '../hooks/useMenuKeyboard';
import { KindItems, MenuCheckItem, MenuDivider } from './Menu';

interface PlaylistContextMenuProps {
    visible: boolean;
    x: number;
    y: number;
    playlistId: string | null;
    /** type === 'smart' — hides Kind/Reset Manual Order (meaningless for a
     *  playlist with no stored membership) and shows Edit Smart Playlist…
     *  instead. */
    isSmart: boolean;
    syncToDevice: boolean;
    kind: TrackKind;
    /** True once the user has drag-reordered this playlist (see
     *  setPlaylistTrackOrder in db.ts) — shows the reset option. */
    manualOrder: boolean;
    onToggleSyncToDevice: (id: string) => void;
    onSetKind: (id: string, kind: TrackKind) => void;
    onResetManualOrder: (id: string) => void;
    onEditSmartPlaylist: (id: string) => void;
    /** Not offered for a smart playlist: its editor holds the name. */
    onRename: (id: string) => void;
    onDelete: (id: string) => void;
    onClose: () => void;
}

export const PlaylistContextMenu: React.FC<PlaylistContextMenuProps> = ({
    visible,
    x,
    y,
    playlistId,
    isSmart,
    syncToDevice,
    kind,
    manualOrder,
    onToggleSyncToDevice,
    onSetKind,
    onResetManualOrder,
    onEditSmartPlaylist,
    onRename,
    onDelete,
    onClose
}) => {
    const { t } = useTranslation();
    const { ref, style } = useMenuPosition(visible, x, y);
    const menuProps = useMenuKeyboard(ref, visible, onClose);
    if (!visible) return null;

    return (
        <div
            ref={ref}
            className="context-menu" {...menuProps}
            style={style}
            onClick={(e) => e.stopPropagation()}
        >
            {isSmart ? (
                <>
                    <div role="menuitem" tabIndex={-1} className="context-menu-item" onClick={() => playlistId && onEditSmartPlaylist(playlistId)}>
                        {t('playlistMenu.editSmartPlaylist')}
                    </div>
                    <MenuDivider />
                </>
            ) : (
                <>
                    <div role="menuitem" tabIndex={-1} className="context-menu-item" onClick={() => playlistId && onRename(playlistId)}>
                        {t('playlistMenu.rename')}
                    </div>
                    <MenuDivider />
                </>
            )}
            <MenuCheckItem checked={syncToDevice} onSelect={() => playlistId && onToggleSyncToDevice(playlistId)}>
                {t('playlistMenu.syncToDevice')}
            </MenuCheckItem>
            {!isSmart && (
                <>
                    <MenuDivider />
                    <div className="context-menu-header">{t('contextMenu.kind')}</div>
                    <KindItems kind={kind} onSelect={(k) => playlistId && onSetKind(playlistId, k)} />
                </>
            )}
            {!isSmart && manualOrder && (
                <>
                    <MenuDivider />
                    <div role="menuitem" tabIndex={-1} className="context-menu-item" onClick={() => playlistId && onResetManualOrder(playlistId)}>
                        {t('playlistMenu.resetManualOrder')}
                    </div>
                </>
            )}
            <MenuDivider />
            <div role="menuitem" tabIndex={-1} className="context-menu-item is-danger" onClick={() => playlistId && onDelete(playlistId)}>
                {t('playlistMenu.deletePlaylist')}
            </div>
        </div>
    );
};
