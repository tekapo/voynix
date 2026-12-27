import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { menuKeyHandler } from '../hooks/useMenuKeyboard';
import type { Playlist, TrackKind } from '../types';
import { Icon } from './Icon';

/** Separator line shared by every context menu (ContextMenu, Album/Artist/
 *  Selection/PlaylistContextMenu). */
export const MenuDivider: React.FC = () =>
    <div className="context-menu-divider" style={{ height: '1px', background: 'var(--line)', margin: '4px 0' }}></div>;

const OPEN_DELAY_MS = 80;
/** Long enough to cross a neighbouring item on the way into the flyout. */
const CLOSE_DELAY_MS = 250;
const EDGE = 8;

/**
 * A menu item that opens a flyout beside it: on hover, on click, or with
 * → / Return from the keyboard (← and Escape go back). The flyout is portalled
 * because the parent menu clips and is a containing block for fixed children;
 * React still bubbles its events to the parent, so they are stopped here.
 */
export const SubMenu: React.FC<{ label: string; disabled?: boolean; children: React.ReactNode }> = ({ label, disabled = false, children }) => {
    const [open, setOpen] = useState<false | 'pointer' | 'keys'>(false);
    const [pos, setPos] = useState({ top: 0, left: 0 });
    const triggerRef = useRef<HTMLDivElement>(null);
    const flyoutRef = useRef<HTMLDivElement>(null);
    const timer = useRef<number | undefined>(undefined);
    useEffect(() => () => window.clearTimeout(timer.current), []);

    const after = (ms: number, run: () => void) => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(run, ms);
    };
    const openNow = (by: 'pointer' | 'keys') => {
        window.clearTimeout(timer.current);
        if (!disabled) setOpen(by);
    };
    const back = () => {
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
    };

    useLayoutEffect(() => {
        const flyout = flyoutRef.current;
        if (!open || !triggerRef.current || !flyout) return;
        const at = triggerRef.current.getBoundingClientRect();
        const { width, height } = flyout.getBoundingClientRect();
        const right = at.right + 2;
        setPos({
            left: right + width > window.innerWidth - EDGE ? Math.max(EDGE, at.left - width - 2) : right,
            top: Math.max(EDGE, Math.min(at.top - 7, window.innerHeight - height - EDGE)),
        });
        if (open === 'keys') flyout.querySelector<HTMLElement>('[role="menuitem"]:not(.disabled)')?.focus({ preventScroll: true });
    }, [open]);

    const flyoutKeys = menuKeyHandler(flyoutRef, back);

    return (
        <div
            onMouseEnter={() => after(OPEN_DELAY_MS, () => { if (!disabled) setOpen(o => o || 'pointer'); })}
            onMouseLeave={() => after(CLOSE_DELAY_MS, () => setOpen(false))}
        >
            <div
                ref={triggerRef}
                role="menuitem"
                tabIndex={-1}
                aria-haspopup="menu"
                aria-expanded={!!open}
                className={`context-menu-item context-menu-submenu ${open ? 'is-open' : ''} ${disabled ? 'disabled' : ''}`}
                // detail is 0 when the click comes from the keyboard handler.
                onClick={(e) => openNow(e.detail === 0 ? 'keys' : 'pointer')}
                onKeyDown={(e) => {
                    if (e.key !== 'ArrowRight') return;
                    e.preventDefault();
                    e.stopPropagation();
                    openNow('keys');
                }}
            >
                {label}
                <Icon name="chevron-right" size={14} />
            </div>
            {open && createPortal(
                <div
                    ref={flyoutRef}
                    role="menu"
                    aria-label={label}
                    className="context-menu context-menu-flyout"
                    style={pos}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                        if (e.key === 'ArrowLeft') {
                            e.preventDefault();
                            e.stopPropagation();
                            back();
                        } else {
                            flyoutKeys(e);
                        }
                    }}
                >
                    {children}
                </div>,
                document.body,
            )}
        </div>
    );
};

/** A menu item with a checkmark column. */
export const MenuCheckItem: React.FC<{ checked: boolean; onSelect: () => void; children: React.ReactNode }> = ({ checked, onSelect, children }) => (
    <div role="menuitem" tabIndex={-1} className="context-menu-item context-menu-item-check" onClick={onSelect}>
        <span className="context-menu-check">{checked ? <Icon name="check" size={14} /> : null}</span>
        {children}
    </div>
);

export const KINDS: { value: TrackKind; labelKey: 'contextMenu.kindMusic' | 'contextMenu.kindPodcast' | 'contextMenu.kindOther' }[] = [
    { value: 'music', labelKey: 'contextMenu.kindMusic' },
    { value: 'podcast', labelKey: 'contextMenu.kindPodcast' },
    { value: 'other', labelKey: 'contextMenu.kindOther' },
];

/** Music / Podcast / Other with the current one checked. */
export const KindItems: React.FC<{ kind: TrackKind; onSelect: (kind: TrackKind) => void }> = ({ kind, onSelect }) => {
    const { t } = useTranslation();
    return <>{KINDS.map(k => (
        <MenuCheckItem key={k.value} checked={kind === k.value} onSelect={() => onSelect(k.value)}>{t(k.labelKey)}</MenuCheckItem>
    ))}</>;
};

/** "Add to Playlist ▸" with every hand-made playlist. */
export const AddToPlaylistMenu: React.FC<{ playlists: Playlist[]; disabled?: boolean; onSelect: (playlistId: string) => void }> = ({ playlists, disabled, onSelect }) => {
    const { t } = useTranslation();
    const custom = playlists.filter(p => p.type === 'custom');
    return (
        <SubMenu label={t('contextMenu.addToPlaylist')} disabled={disabled}>
            {custom.length > 0
                ? custom.map(pl => (
                    <div key={pl.id} role="menuitem" tabIndex={-1} className="context-menu-item" onClick={() => onSelect(pl.id)}>{pl.name}</div>
                ))
                : <div role="menuitem" tabIndex={-1} aria-disabled="true" className="context-menu-item disabled">{t('contextMenu.noCustomPlaylists')}</div>}
        </SubMenu>
    );
};
