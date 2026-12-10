import { Track } from "./types";

const SMART_LIST_LIMIT = 100;

/** When a track counts as "often skipped" — see isOftenSkipped. */
export interface SkipRule {
    enabled: boolean;
    /** Minimum number of skips. */
    min: number;
    /** Also require more skips than plays, so a track earns its way back. */
    moreThanPlays: boolean;
}

export const SKIP_MIN_DEFAULT = 3;
export const SKIP_MIN_MAX = 10;

/** Stored setting -> minimum skips; anything missing or out of range is the default. */
export function parseSkipMin(raw: string | null | undefined): number {
    const n = Number(raw);
    return Number.isInteger(n) && n >= 1 && n <= SKIP_MIN_MAX ? n : SKIP_MIN_DEFAULT;
}

/** A thumbs-up track is never treated as often skipped. */
export function isOftenSkipped(t: Track, rule: SkipRule): boolean {
    if (!rule.enabled || t.favorite) return false;
    const skips = t.skip_count || 0;
    return skips >= rule.min && (!rule.moreThanPlays || skips > (t.play_count || 0));
}

/** What the auto lists leave out; both off when omitted. */
export interface AutoListFilter {
    excludeDisliked?: boolean;
    skipRule?: SkipRule;
}

/**
 * Applies the "exclude disliked" and "exclude often-skipped" settings. Only the
 * three auto lists (most played / recently added / recently played) use it —
 * "All Songs", playlists and Favorites always show everything.
 */
function visible(tracks: Track[], { excludeDisliked, skipRule }: AutoListFilter): Track[] {
    if (!excludeDisliked && !skipRule?.enabled) return tracks;
    return tracks.filter(t =>
        !(excludeDisliked && t.disliked) && !(skipRule && isOftenSkipped(t, skipRule)));
}

/**
 * Tracks with at least one play, most-played first, capped at 100 —
 * App.tsx's inline logic for viewMode === 'most_played', extracted so the
 * same rule is unit-testable without a DB (mirrors Android's
 * logic/SmartLists.kt, which is the source of truth for the sibling client).
 */
export function mostPlayed(tracks: Track[], filter: AutoListFilter = {}): Track[] {
    return visible(tracks, filter)
        .filter(t => (t.play_count || 0) > 0)
        .sort((a, b) => (b.play_count || 0) - (a.play_count || 0))
        .slice(0, SMART_LIST_LIMIT);
}

/**
 * Tracks most-recently added first, capped at 100. Podcasts are excluded —
 * episodes arrive continuously and would otherwise crowd out music (they
 * already have their own playlist + unplayed/in-progress markers). Tracks
 * with no added_at (pre-migration rows that had no content_hash_cache entry
 * to backfill from) are left out rather than sorted arbitrarily.
 */
export function recentlyAdded(tracks: Track[], filter: AutoListFilter = {}): Track[] {
    return visible(tracks, filter)
        .filter(t => t.kind !== 'podcast' && !!t.added_at)
        .sort((a, b) => (b.added_at || 0) - (a.added_at || 0))
        .slice(0, SMART_LIST_LIMIT);
}

/**
 * Tracks most-recently played first, capped at 100. last_played is derived
 * from play_events (MAX(played_at) per track_key), so this includes plays
 * synced in from a paired device.
 */
export function recentlyPlayed(tracks: Track[], filter: AutoListFilter = {}): Track[] {
    return visible(tracks, filter)
        .filter(t => !!t.last_played)
        .sort((a, b) => (b.last_played || 0) - (a.last_played || 0))
        .slice(0, SMART_LIST_LIMIT);
}

/** Sidebar Library entries that can be flagged "Sync to Device". */
export const LIBRARY_SYNC_SOURCES = [
    "all_songs", "favorites", "most_played", "recently_added", "recently_played",
] as const;
export type LibrarySyncSource = typeof LIBRARY_SYNC_SOURCES[number];

export function isLibrarySyncSource(v: unknown): v is LibrarySyncSource {
    return (LIBRARY_SYNC_SOURCES as readonly unknown[]).includes(v);
}

/** The tracks a Library entry shows — same rules as App.tsx's view filters. */
export function libraryListTracks(source: LibrarySyncSource, tracks: Track[], filter: AutoListFilter = {}): Track[] {
    switch (source) {
        case "all_songs": return tracks;
        case "favorites": return tracks.filter(t => t.favorite);
        case "most_played": return mostPlayed(tracks, filter);
        case "recently_added": return recentlyAdded(tracks, filter);
        case "recently_played": return recentlyPlayed(tracks, filter);
    }
}
