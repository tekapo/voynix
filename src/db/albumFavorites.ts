import { getDb } from "./core";
import { batchExecute } from "./batch";

// ---- Favorite albums ---------------------------------------------------------
// A mark on the album itself, independent of its songs' thumbs up/down. Keyed by
// the exact name the Albums view groups cards by (albumOf() in albumName.ts) —
// deliberately NOT album_covers' normalized (artist, album) key, which would let
// one card carry several marks. Un-marking keeps the row (favorite = 0) so the
// removal syncs too; LWW via updated_at.

export interface AlbumFavorite {
    album: string;
    favorite: number;
    updated_at: number;
}

export async function getAllAlbumFavorites(): Promise<AlbumFavorite[]> {
    const db = await getDb();
    return db.select("SELECT album, favorite, updated_at FROM album_favorites");
}

/** Names of the albums currently marked as favorites. */
export async function getFavoriteAlbums(): Promise<Set<string>> {
    return new Set((await getAllAlbumFavorites()).filter(r => r.favorite).map(r => r.album));
}

export async function setAlbumFavorite(album: string, favorite: boolean) {
    const db = await getDb();
    await db.execute(
        `INSERT INTO album_favorites (album, favorite, updated_at) VALUES ($1, $2, $3)
         ON CONFLICT(album) DO UPDATE SET favorite = excluded.favorite, updated_at = excluded.updated_at`,
        [album, favorite ? 1 : 0, Date.now()]
    );
}

/** Carry the mark over when an album is renamed. `keepOld` leaves the old name
 *  marked as well, for when some of its files still carry it. */
export async function moveAlbumFavorite(oldAlbum: string, newAlbum: string, keepOld: boolean) {
    const favorites = await getFavoriteAlbums();
    if (oldAlbum === newAlbum || !favorites.has(oldAlbum)) return;
    if (!favorites.has(newAlbum)) await setAlbumFavorite(newAlbum, true);
    if (!keepOld) await setAlbumFavorite(oldAlbum, false);
}

/** Merge a peer's favorite albums by LWW (same convention as applyAlbumCovers). */
export async function applyAlbumFavorites(rows: AlbumFavorite[], onChunk?: (done: number, total: number) => void) {
    const db = await getDb();
    await batchExecute(db, {
        rows,
        cols: 3,
        perChunk: 300, // 300 * 3 = 900 params
        toParams: r => [r.album, r.favorite ? 1 : 0, r.updated_at],
        sql: tuples => `
            INSERT INTO album_favorites (album, favorite, updated_at) VALUES ${tuples}
            ON CONFLICT(album) DO UPDATE SET
              favorite = excluded.favorite, updated_at = excluded.updated_at
            WHERE excluded.updated_at > album_favorites.updated_at`,
        onChunk,
    });
}
