import type { TFunction } from "i18next";
import type { Track } from "./types";

/** "12 songs · 48 min" / "1 song · 3 min". */
export function collectionMeta(tracks: Track[], t: TFunction): string {
    const songs = tracks.length;
    const totalSeconds = tracks.reduce((sum, t) => sum + (t.duration || 0), 0);
    const totalMinutes = Math.round(totalSeconds / 60);
    if (totalMinutes < 60) return t('libraryColumns.meta', { count: songs, minutes: totalMinutes });
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return minutes === 0
        ? t('libraryColumns.metaHoursOnly', { count: songs, hours })
        : t('libraryColumns.metaHours', { count: songs, hours, minutes });
}
