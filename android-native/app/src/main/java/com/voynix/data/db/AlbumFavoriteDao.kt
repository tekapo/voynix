package com.voynix.data.db

import androidx.room.Dao
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

@Dao
interface AlbumFavoriteDao {
    @Query("SELECT album FROM album_favorites WHERE favorite = 1")
    fun observeFavoriteAlbums(): Flow<List<String>>

    @Query("SELECT * FROM album_favorites")
    suspend fun getAll(): List<AlbumFavoriteEntity>

    /** The user's own tap: always wins locally. */
    @Upsert
    suspend fun set(row: AlbumFavoriteEntity)

    // LWW upsert — matches applyAlbumFavorites's guard in db/albumFavorites.ts.
    @Query(
        """
        INSERT INTO album_favorites (album, favorite, updated_at)
        VALUES (:album, :favorite, :updatedAt)
        ON CONFLICT(album) DO UPDATE SET
          favorite = excluded.favorite, updated_at = excluded.updated_at
        WHERE excluded.updated_at > album_favorites.updated_at
        """
    )
    suspend fun upsertIfNewer(album: String, favorite: Boolean, updatedAt: Long)
}
