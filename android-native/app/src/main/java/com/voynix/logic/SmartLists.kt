package com.voynix.logic

import com.voynix.data.db.TrackWithStats

// The "Most Played" / "Recently Added" / "Recently Played" auto playlists,
// mirroring src/smartLists.ts. Pure functions over TrackWithStats so both the
// phone UI (LibraryViewModel) and Android Auto (BrowseTree) can share one
// implementation instead of each inlining the filter/sort/cap.

private const val SMART_LIST_LIMIT = 100

/** Setting "exclude_disliked_from_lists" (default on): hide thumbs-down songs from the three lists below. */
const val EXCLUDE_DISLIKED_KEY = "exclude_disliked_from_lists"

/** Unset means on; only an explicit "0" turns it off. */
fun parseExcludeDisliked(raw: String?): Boolean = raw != "0"

/** Settings for hiding often-skipped songs from the three lists below — same keys as db/settings.ts. */
const val EXCLUDE_SKIPPED_KEY = "exclude_skipped_from_lists"
const val SKIP_EXCLUDE_MIN_KEY = "skip_exclude_min"
const val SKIP_EXCLUDE_MORE_THAN_PLAYS_KEY = "skip_exclude_more_than_plays"

const val SKIP_MIN_DEFAULT = 3
const val SKIP_MIN_MAX = 10

/** When a track counts as often skipped — see [isOftenSkipped]. */
data class SkipRule(
    val enabled: Boolean = true,
    val min: Int = SKIP_MIN_DEFAULT,
    /** Also require more skips than plays, so a track earns its way back. */
    val moreThanPlays: Boolean = true,
)

/** Unset switches mean on; a missing or out-of-range minimum is the default. */
fun parseSkipRule(enabled: String?, min: String?, moreThanPlays: String?): SkipRule = SkipRule(
    enabled = enabled != "0",
    min = min?.toIntOrNull()?.takeIf { it in 1..SKIP_MIN_MAX } ?: SKIP_MIN_DEFAULT,
    moreThanPlays = moreThanPlays != "0",
)

/** A thumbs-up track is never treated as often skipped. */
fun isOftenSkipped(item: TrackWithStats, rule: SkipRule): Boolean =
    rule.enabled && !item.track.favorite && item.skipCount >= rule.min &&
        (!rule.moreThanPlays || item.skipCount > item.playCount)

/** Applies the "exclude disliked" and "exclude often-skipped" settings (these three lists only). */
private fun List<TrackWithStats>.visible(excludeDisliked: Boolean, skipRule: SkipRule?): List<TrackWithStats> =
    if (!excludeDisliked && skipRule?.enabled != true) {
        this
    } else {
        filterNot { (excludeDisliked && it.track.disliked) || (skipRule != null && isOftenSkipped(it, skipRule)) }
    }

/** Tracks with at least one play, most-played first, capped at 100. */
fun mostPlayed(
    tracks: List<TrackWithStats>,
    excludeDisliked: Boolean = false,
    skipRule: SkipRule? = null,
): List<TrackWithStats> =
    tracks.visible(excludeDisliked, skipRule).filter { it.playCount > 0 }
        .sortedByDescending { it.playCount }
        .take(SMART_LIST_LIMIT)

/**
 * Tracks most-recently added first, capped at 100. Podcasts are excluded —
 * episodes arrive continuously and would otherwise crowd out music (they
 * already have their own playlist + unplayed/in-progress markers). Tracks
 * with no addedAt (not yet backfilled by a sync, see VoynixDatabase's
 * MIGRATION_3_4) are left out rather than sorted arbitrarily.
 */
fun recentlyAdded(
    tracks: List<TrackWithStats>,
    excludeDisliked: Boolean = false,
    skipRule: SkipRule? = null,
): List<TrackWithStats> =
    tracks.visible(excludeDisliked, skipRule).filter { it.track.kind != "podcast" && it.track.addedAt != null }
        .sortedByDescending { it.track.addedAt }
        .take(SMART_LIST_LIMIT)

/**
 * Tracks most-recently played first, capped at 100. lastPlayed is derived
 * from play_events (MAX(played_at) per track_key), so this includes plays
 * synced in from a paired device.
 */
fun recentlyPlayed(
    tracks: List<TrackWithStats>,
    excludeDisliked: Boolean = false,
    skipRule: SkipRule? = null,
): List<TrackWithStats> =
    tracks.visible(excludeDisliked, skipRule).filter { it.lastPlayed != null }
        .sortedByDescending { it.lastPlayed }
        .take(SMART_LIST_LIMIT)
