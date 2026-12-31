import { getDb } from "./core";
import { batchExecute } from "./batch";
import { chunk } from "../sync";
import { HashCacheEntry } from "../types";

// ---- content_hash cache ------------------------------------------------
// Lets a rescan skip re-hashing files whose (size, mtime) are unchanged. The
// Rust scan takes these rows in and hands them back refreshed.

export async function loadHashCache(): Promise<HashCacheEntry[]> {
    const db = await getDb();
    return db.select(
        "SELECT file_path, size, mtime, content_hash, track_key FROM content_hash_cache"
    );
}

export async function saveHashCache(entries: HashCacheEntry[]) {
    const db = await getDb();
    // Multi-row upserts in chunks: one statement per chunk keeps the row count
    // down without relying on an explicit transaction (the sql plugin runs each
    // execute() on a pooled connection, so BEGIN/COMMIT wouldn't be reliable).
    await batchExecute(db, {
        rows: entries,
        cols: 5,
        perChunk: 120, // 120 * 5 = 600 params, well under SQLite's 999 limit
        toParams: e => [e.file_path, e.size, e.mtime, e.content_hash, e.track_key],
        sql: tuples => `
            INSERT INTO content_hash_cache (file_path, size, mtime, content_hash, track_key)
            VALUES ${tuples}
            ON CONFLICT(file_path) DO UPDATE SET
              size = excluded.size, mtime = excluded.mtime,
              content_hash = excluded.content_hash, track_key = excluded.track_key`,
    });
}

/**
 * Every path a scan has already seen: the library, plus files that were scanned
 * but have since left it. The second part keeps a track the user removed from
 * coming back as "new" once its `tracks` row is swept (deleteOrphanedTracks).
 */
export async function getSeenFilePaths(): Promise<string[]> {
    const db = await getDb();
    const rows: { file_path: string }[] = await db.select(
        "SELECT file_path FROM tracks UNION SELECT file_path FROM content_hash_cache"
    );
    return rows.map(r => r.file_path);
}

/**
 * Forget the cached rows under a folder for files a complete scan no longer
 * found, so a file that later returns to the same path counts as new again.
 */
export async function pruneHashCacheUnder(folderPath: string, foundPaths: string[]) {
    const db = await getDb();
    const prefix = folderPath.endsWith("/") ? folderPath : folderPath + "/";
    const found = new Set(foundPaths);
    const rows: { file_path: string }[] = await db.select(
        "SELECT file_path FROM content_hash_cache WHERE substr(file_path, 1, length($1)) = $1", [prefix]
    );
    const gone = rows.map(r => r.file_path).filter(p => !found.has(p));
    for (const part of chunk(gone, 500)) {
        await db.execute(
            `DELETE FROM content_hash_cache WHERE file_path IN (${part.map((_, i) => `$${i + 1}`).join(", ")})`, part
        );
    }
}
