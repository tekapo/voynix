package com.voynix.logic

import com.voynix.data.db.TrackEntity
import com.voynix.data.db.TrackWithStats
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

private fun track(
    id: String,
    playCount: Int = 0,
    lastPlayed: Long? = null,
    addedAt: Long? = null,
    kind: String = "music",
    disliked: Boolean = false,
): TrackWithStats =
    TrackWithStats(
        track = TrackEntity(
            id = id,
            title = id,
            artist = null,
            album = null,
            filePath = "content://$id",
            fileName = "$id.mp3",
            duration = null,
            kind = kind,
            addedAt = addedAt,
            disliked = disliked,
        ),
        playCount = playCount,
        lastPlayed = lastPlayed,
    )

class SmartListsTest {
    @Test
    fun `mostPlayed excludes zero-play tracks and sorts descending`() {
        val tracks = listOf(track("a", playCount = 0), track("b", playCount = 5), track("c", playCount = 10))
        assertEquals(listOf("c", "b"), mostPlayed(tracks).map { it.track.id })
    }

    @Test
    fun `mostPlayed caps at 100`() {
        val tracks = (0 until 150).map { track("t$it", playCount = it + 1) }
        assertEquals(100, mostPlayed(tracks).size)
    }

    @Test
    fun `recentlyAdded excludes podcasts and tracks with no addedAt, sorts newest first`() {
        val tracks = listOf(
            track("a", addedAt = 100),
            track("b", addedAt = 300),
            track("c", addedAt = 200, kind = "podcast"),
            track("d"),
        )
        assertEquals(listOf("b", "a"), recentlyAdded(tracks).map { it.track.id })
    }

    @Test
    fun `recentlyPlayed excludes never-played tracks and sorts newest first`() {
        val tracks = listOf(track("a", lastPlayed = 100), track("b", lastPlayed = 300), track("c"))
        assertEquals(listOf("b", "a"), recentlyPlayed(tracks).map { it.track.id })
    }

    @Test
    fun `thumbs-down tracks are kept by default and dropped from all three lists when excluded`() {
        val tracks = listOf(
            track("good", playCount = 2, lastPlayed = 5, addedAt = 10),
            track("bad", playCount = 9, lastPlayed = 8, addedAt = 20, disliked = true),
        )
        assertEquals(listOf("bad", "good"), mostPlayed(tracks).map { it.track.id })
        assertEquals(listOf("bad", "good"), recentlyAdded(tracks).map { it.track.id })
        assertEquals(listOf("bad", "good"), recentlyPlayed(tracks).map { it.track.id })

        assertEquals(listOf("good"), mostPlayed(tracks, excludeDisliked = true).map { it.track.id })
        assertEquals(listOf("good"), recentlyAdded(tracks, excludeDisliked = true).map { it.track.id })
        assertEquals(listOf("good"), recentlyPlayed(tracks, excludeDisliked = true).map { it.track.id })
    }

    @Test
    fun `the exclude setting is on unless explicitly 0`() {
        assertEquals(true, parseExcludeDisliked(null))
        assertEquals(true, parseExcludeDisliked("1"))
        assertEquals(false, parseExcludeDisliked("0"))
    }
}

class SkipExclusionTest {
    private val rule = SkipRule(enabled = true, min = 3, moreThanPlays = true)

    private fun skipped(id: String, skips: Int, plays: Int = 0, favorite: Boolean = false): TrackWithStats {
        val base = track(id, playCount = plays, lastPlayed = 1, addedAt = 1)
        return base.copy(track = base.track.copy(favorite = favorite), skipCount = skips)
    }

    @Test
    fun `needs the minimum skips, and more skips than plays unless that is off`() {
        assertFalse(isOftenSkipped(skipped("a", skips = 2), rule))
        assertTrue(isOftenSkipped(skipped("a", skips = 3), rule))
        assertFalse(isOftenSkipped(skipped("a", skips = 3, plays = 3), rule))
        assertTrue(isOftenSkipped(skipped("a", skips = 3, plays = 3), rule.copy(moreThanPlays = false)))
    }

    @Test
    fun `thumbs-up tracks and a disabled rule are never excluded`() {
        assertFalse(isOftenSkipped(skipped("a", skips = 9, favorite = true), rule))
        assertFalse(isOftenSkipped(skipped("a", skips = 9), rule.copy(enabled = false)))
    }

    @Test
    fun `the three auto lists drop often-skipped tracks`() {
        val tracks = listOf(skipped("keep", skips = 0, plays = 5), skipped("drop", skips = 4, plays = 1))
        assertEquals(listOf("keep"), mostPlayed(tracks, skipRule = rule).map { it.track.id })
        assertEquals(listOf("keep"), recentlyAdded(tracks, skipRule = rule).map { it.track.id })
        assertEquals(listOf("keep"), recentlyPlayed(tracks, skipRule = rule).map { it.track.id })
    }

    @Test
    fun `settings default to on with a minimum of 3`() {
        assertEquals(SkipRule(true, 3, true), parseSkipRule(null, null, null))
        assertEquals(SkipRule(false, 10, false), parseSkipRule("0", "10", "0"))
        assertEquals(3, parseSkipRule(null, "11", null).min)
    }
}
