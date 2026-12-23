package com.voynix.data.db

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class AlbumFavoriteDaoTest {
    private lateinit var db: VoynixDatabase
    private lateinit var dao: AlbumFavoriteDao

    @Before
    fun setUp() {
        db = Room.inMemoryDatabaseBuilder(ApplicationProvider.getApplicationContext(), VoynixDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        dao = db.albumFavoriteDao()
    }

    @After
    fun tearDown() {
        db.close()
    }

    @Test
    fun `a removal keeps its row so it can sync, but leaves the favorites`() = runTest {
        dao.set(AlbumFavoriteEntity("Blue", true, 1L))
        assertEquals(listOf("Blue"), dao.observeFavoriteAlbums().first())
        dao.set(AlbumFavoriteEntity("Blue", false, 2L))
        assertEquals(emptyList<String>(), dao.observeFavoriteAlbums().first())
        assertEquals(listOf(AlbumFavoriteEntity("Blue", false, 2L)), dao.getAll())
    }

    @Test
    fun `upsertIfNewer applies only a strictly newer row`() = runTest {
        dao.upsertIfNewer("Blue", true, 1000L)
        dao.upsertIfNewer("Blue", false, 500L)
        dao.upsertIfNewer("Blue", false, 1000L)
        assertEquals(listOf(AlbumFavoriteEntity("Blue", true, 1000L)), dao.getAll())
        dao.upsertIfNewer("Blue", false, 2000L)
        assertEquals(listOf(AlbumFavoriteEntity("Blue", false, 2000L)), dao.getAll())
    }

    @Test
    fun `names differing only in case are separate albums, as in the list`() = runTest {
        dao.set(AlbumFavoriteEntity("Blue", true, 1L))
        dao.upsertIfNewer("blue", false, 2L)
        assertEquals(listOf("Blue"), dao.observeFavoriteAlbums().first())
    }
}
