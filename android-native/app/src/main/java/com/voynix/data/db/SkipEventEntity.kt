package com.voynix.data.db

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query

// Mirrors the `skip_events` table (migration 14 in db/migrations.ts): the twin
// of play_events, one row per "next" pressed before the play counted.
// skip_count is derived by joining on track_key.
@Entity(
    tableName = "skip_events",
    indices = [
        Index(value = ["track_key"]),
        Index(value = ["device_id", "skipped_at", "track_key"], unique = true),
    ],
)
data class SkipEventEntity(
    @PrimaryKey
    val id: String,
    @ColumnInfo(name = "track_key")
    val trackKey: String,
    @ColumnInfo(name = "skipped_at")
    val skippedAt: Long,
    @ColumnInfo(name = "device_id")
    val deviceId: String,
)

data class SkipEventRow(
    @ColumnInfo(name = "track_key") val trackKey: String,
    @ColumnInfo(name = "skipped_at") val skippedAt: Long,
)

@Dao
interface SkipEventDao {
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insert(event: SkipEventEntity)

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertAll(events: List<SkipEventEntity>)

    /** This device's own skips since the last successful push — see PlayEventDao.getLocalPlayEventsSince. */
    @Query("SELECT track_key, skipped_at FROM skip_events WHERE device_id = :deviceId AND skipped_at > :sinceMillis")
    suspend fun getLocalSkipEventsSince(deviceId: String, sinceMillis: Long): List<SkipEventRow>
}
