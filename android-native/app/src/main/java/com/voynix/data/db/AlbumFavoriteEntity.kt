package com.voynix.data.db

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.PrimaryKey

// Mirrors db/albumFavorites.ts's `album_favorites`: a mark on the album itself,
// independent of its songs' thumbs. Keyed by the exact name the Albums list shows
// (albumOf), not album_covers' normalized key. A removal keeps the row with
// favorite = false so it syncs too (LWW by updated_at, both directions).
@Entity(tableName = "album_favorites")
data class AlbumFavoriteEntity(
    @PrimaryKey val album: String,
    val favorite: Boolean,
    @ColumnInfo(name = "updated_at")
    val updatedAt: Long,
)
