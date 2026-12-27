import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Track } from '../types';
import { artistLabel } from '../names';
import { Icon } from './Icon';

interface QueuePanelProps {
    open: boolean;
    onClose: () => void;
    /** Immutable track lookup table; `order` indexes into it. */
    queue: Track[];
    /** Play order — indices into `queue`. */
    order: number[];
    /** Cursor into `order`; -1 before playback starts. */
    orderPos: number;
    /** Jump playback to `order[pos]`. */
    onJump: (pos: number) => void;
    /** Move the upcoming entry at `pos` one slot in `dir`. */
    onMove: (pos: number, dir: 1 | -1) => void;
    /** Drag & drop: put the upcoming entry at `from` where `to` is. */
    onDragMove: (from: number, to: number) => void;
    /** Drop the upcoming entry at `pos`. */
    onRemove: (pos: number) => void;
}

/**
 * Docked column to the right of the track list, like the lyrics panel (only one
 * of the two is open at a time), showing the live play queue: what's played,
 * what's playing, and what's next in the order shuffle actually deals. Upcoming
 * rows can be dragged, moved with the chevrons, or removed.
 */
export const QueuePanel: React.FC<QueuePanelProps> = ({
    open,
    onClose,
    queue,
    order,
    orderPos,
    onJump,
    onMove,
    onDragMove,
    onRemove,
}) => {
    const { t } = useTranslation();
    const lastPos = order.length - 1;

    const [dragPos, setDragPos] = useState<number | null>(null);
    const [overPos, setOverPos] = useState<number | null>(null);
    const endDrag = () => { setDragPos(null); setOverPos(null); };

    // A long queue opens at the song that's playing, not at its start.
    const currentRef = useRef<HTMLLIElement>(null);
    useEffect(() => {
        if (open) currentRef.current?.scrollIntoView?.({ block: 'center' });
    }, [open]);

    if (!open) return null;

    // Where the row will land: above the target when moving up, below when moving down.
    const dropMark = (pos: number) =>
        dragPos === null || overPos !== pos || dragPos === pos ? '' : dragPos > pos ? 'drop-above' : 'drop-below';

    return (
        <aside className="queue-panel" aria-label={t('queue.playQueue')}>
            <header className="queue-panel-header">
                <h3>{t('queue.queue')}</h3>
                <button className="close-btn" onClick={onClose} aria-label={t('queue.closeQueue')}>
                    <Icon name="x" size={18} />
                </button>
            </header>

            <div className="queue-panel-body">
                {order.length === 0 ? (
                    <p className="queue-empty">{t('queue.empty')}</p>
                ) : (
                    <ol className="queue-list">
                        {order.map((idx, pos) => {
                            const track = queue[idx];
                            if (!track) return null;
                            const state =
                                pos < orderPos ? 'played' : pos === orderPos ? 'current' : 'upcoming';
                            return (
                                <li
                                    key={pos}
                                    ref={state === 'current' ? currentRef : undefined}
                                    className={`queue-row is-${state} ${dragPos === pos ? 'is-dragging' : ''} ${dropMark(pos)}`}
                                    draggable={state === 'upcoming'}
                                    onDragStart={(e) => {
                                        setDragPos(pos);
                                        e.dataTransfer.effectAllowed = 'move';
                                    }}
                                    onDragOver={(e) => {
                                        if (dragPos === null || state !== 'upcoming') return;
                                        e.preventDefault();
                                        e.dataTransfer.dropEffect = 'move';
                                        if (overPos !== pos) setOverPos(pos);
                                    }}
                                    onDrop={(e) => {
                                        e.preventDefault();
                                        if (dragPos !== null && state === 'upcoming') onDragMove(dragPos, pos);
                                        endDrag();
                                    }}
                                    onDragEnd={endDrag}
                                >
                                    <button
                                        className="queue-row-main"
                                        onClick={() => onJump(pos)}
                                        disabled={state === 'current'}
                                        title={state === 'current' ? t('queue.nowPlaying') : t('queue.jumpToTrack')}
                                    >
                                        <span className="queue-row-mark">
                                            {state === 'current' ? <Icon name="play" size={11} /> : ''}
                                        </span>
                                        <span className="queue-row-text">
                                            <span className="queue-row-title">{track.title}</span>
                                            <span className="queue-row-artist">
                                                {artistLabel(track, t)}
                                            </span>
                                        </span>
                                    </button>
                                    {state === 'upcoming' && (
                                        <span className="queue-row-actions">
                                            <button
                                                className="queue-mini-btn"
                                                onClick={() => onMove(pos, -1)}
                                                disabled={pos === orderPos + 1}
                                                aria-label={t('queue.moveUp')}
                                            >
                                                <Icon name="chevron-up" size={16} />
                                            </button>
                                            <button
                                                className="queue-mini-btn"
                                                onClick={() => onMove(pos, 1)}
                                                disabled={pos === lastPos}
                                                aria-label={t('queue.moveDown')}
                                            >
                                                <Icon name="chevron-down" size={16} />
                                            </button>
                                            <button
                                                className="queue-mini-btn"
                                                onClick={() => onRemove(pos)}
                                                aria-label={t('queue.removeFromQueue')}
                                            >
                                                <Icon name="x" size={15} />
                                            </button>
                                        </span>
                                    )}
                                </li>
                            );
                        })}
                    </ol>
                )}
            </div>
        </aside>
    );
};
