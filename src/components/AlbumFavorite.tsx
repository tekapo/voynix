import React from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './Icon';

/** The star shown before a favorite album's name in the Albums grid / list. */
export const AlbumFavoriteMark: React.FC = () => {
    const { t } = useTranslation();
    return (
        <span className="album-favorite-mark" role="img" aria-label={t('albumFavorite.mark')}>
            <Icon name="star-filled" size={13} />
        </span>
    );
};

/** Star toggle for one album. A mark on the album itself: its songs' thumbs stay as they are. */
export const AlbumFavoriteButton: React.FC<{
    album: string;
    favorite: boolean;
    onToggle: (album: string) => void;
    className: string;
    size?: number;
}> = ({ album, favorite, onToggle, className, size = 18 }) => {
    const { t } = useTranslation();
    return (
        <button
            type="button"
            className={`${className} ${favorite ? 'is-favorite' : ''}`}
            aria-label={t('albumFavorite.named', { name: album })}
            title={favorite ? t('albumFavorite.remove') : t('albumFavorite.add')}
            aria-pressed={favorite}
            onClick={() => onToggle(album)}
        >
            <Icon name={favorite ? 'star-filled' : 'star'} size={size} />
        </button>
    );
};
