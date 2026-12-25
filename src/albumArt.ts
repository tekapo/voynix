// Album art. Two flavors share the same resolution order and the same
// invalidation signal:
//   - useAlbumThumb: small, disk-cached-only thumbnails for the album/artist
//     grid (see `get_album_thumb`, never hits the network).
//   - useNowPlayingArtwork: the full-size cover for the player bar / now
//     playing screen, which additionally falls back to an online lookup
//     (`fetch_album_art`) once a track is actually loaded.
//
// Both prefer a user-set album cover override (db.ts's album_covers table)
// over the file's own embedded art. An album whose tracks have several artists
// (a compilation, see setCompilations) resolves to one cover for all of them.
// Cached in memory for the session, deduped
// so many rows/cards of one album make one call, and capped so a huge library
// can't pin every cover.

import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState, useSyncExternalStore } from "react";
import { effectiveAlbum, isFolderAlbum } from "./albumName";
import { AlbumGroup, sharesCover } from "./albumGroup";
import { AlbumCoverRef, getAlbumCover, getLatestAlbumCover } from "./db";
import { createCappedCache, resolveCached } from "./lib/cappedCache";
import { createChangeSignal } from "./lib/changeSignal";
import { Track } from "./types";

const SEP = "␟";
const DEFAULT_SIZE = 96;

// `get_album_thumb` decodes/resizes on the Rust side; even off the main
// thread there, firing one invoke per visible row/card at once (a library
// grid can have thousands) floods the IPC channel and the disk. Cap how many
// are in flight at a time, queuing the rest — same idea as sync.ts's `pool`,
// but for calls that arrive one at a time from many independent components
// rather than a known-upfront batch.
const MAX_CONCURRENT_THUMBS = 4;
let activeThumbCalls = 0;
const thumbQueue: (() => void)[] = [];

function drainThumbQueue() {
    if (activeThumbCalls >= MAX_CONCURRENT_THUMBS) return;
    const next = thumbQueue.shift();
    if (next) next();
}

function runThumbCall<T>(task: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        const run = () => {
            activeThumbCalls++;
            task().then(
                (v) => { activeThumbCalls--; drainThumbQueue(); resolve(v); },
                (e) => { activeThumbCalls--; drainThumbQueue(); reject(e); },
            );
        };
        if (activeThumbCalls < MAX_CONCURRENT_THUMBS) run();
        else thumbQueue.push(run);
    });
}

const cache = createCappedCache<string>({ max: 600 });

// Bumped whenever an album cover override changes (Set/Reset Album Cover, or
// the destructive Set Artwork), so components already showing a (possibly now
// stale) cover know to re-resolve rather than just serving whatever they
// resolved once on mount. Shared with the full-size cache below — one
// invalidate() covers both.
const changeSignal = createChangeSignal();

// ---- which cover a track uses ----------------------------------------------

/** The artist a compilation's cover is cached and searched under: none, so its
 *  files and the online lookup go by the album name alone. */
export const COMPILATION_ARTIST = "";

interface Compilation {
    album: string;
    /** Every track's file, in album order. */
    paths: string[];
    refs: AlbumCoverRef[];
    /** Which file to take the cover from, once looked up. */
    artworkPath?: Promise<string | null>;
    /** Whether a cover was found online, once looked up. */
    online?: Promise<boolean>;
}

let compilations = new Map<string, Compilation>();
let compilationsSignature = "";

/** Tell the cover lookup which albums have several artists. Call whenever the
 *  library changes; covers are only re-resolved when those albums did. */
export function setCompilations(groups: AlbumGroup[]): void {
    const next = new Map<string, Compilation>();
    const signature: string[] = [];
    for (const group of groups) {
        if (!sharesCover(group)) continue;
        const artists = new Set(group.tracks.map(t => t.artist ?? ""));
        const entry: Compilation = {
            album: group.album,
            paths: group.tracks.map(t => t.file_path),
            refs: [...artists].map(artist => ({ artist, album: group.album })),
        };
        for (const path of entry.paths) next.set(path, entry);
        signature.push(JSON.stringify(entry));
    }
    const joined = signature.join("\n");
    if (joined === compilationsSignature) return;
    compilations = next;
    compilationsSignature = joined;
    invalidateAlbumArt();
}

/** Whether `track` is on an album with several artists that share one cover. */
export function isCompilationTrack(track: Pick<Track, "file_path">): boolean {
    return compilations.has(track.file_path);
}

/** Every (artist, album) a cover set on `track`'s album has to be stored under. */
export function albumCoverRefs(track: Track): AlbumCoverRef[] {
    return compilations.get(track.file_path)?.refs
        ?? [{ artist: track.artist ?? "", album: effectiveAlbum(track) ?? "" }];
}

/** Identifies the cover a track shows: tracks with the same id share one. By
 *  (artist, album), or by file path when both tags are blank (so untagged
 *  files don't all collapse onto one entry). */
export function albumCoverId(track: Track): string {
    const compilation = compilations.get(track.file_path);
    if (compilation) return `compilation${SEP}${compilation.paths[0]}`;
    const a = (track.artist ?? "").trim().toLowerCase();
    const b = (effectiveAlbum(track) ?? "").trim().toLowerCase();
    return a || b ? `${a}${SEP}${b}` : `path${SEP}${track.file_path}`;
}

/** Bumps when covers may have changed, for memos that depend on the functions above. */
export function useAlbumArtVersion(): number {
    return useSyncExternalStore(changeSignal.subscribe, changeSignal.getVersion, changeSignal.getVersion);
}

const thumbKey = (track: Track, size: number) => `${albumCoverId(track)}${SEP}${size}`;

/** The file of a compilation that carries a cover, or null when none does. */
function artworkPathOf(compilation: Compilation): Promise<string | null> {
    compilation.artworkPath ??= invoke<string | null>("first_artwork_path", { paths: compilation.paths })
        .then(path => path ?? null, () => null);
    return compilation.artworkPath;
}

/** Look a compilation's cover up online, once. A library scan does this too, but
 *  a library scanned before compilations shared a cover has none cached. */
function fetchOnline(compilation: Compilation): Promise<boolean> {
    compilation.online ??= invoke<boolean>("ensure_album_art", {
        artist: COMPILATION_ARTIST, album: compilation.album, path: compilation.paths[0], lookupOnline: true,
    }).then(found => found === true, () => false);
    return compilation.online;
}

/** A user-set album cover (see setAlbumCover / the "Set Album Cover" context
 *  menu item) always wins — it's a deliberate per-album override, not a
 *  fallback like the embedded tag or the iTunes lookup below it. */
async function resolveOverride(track: Track): Promise<string | null> {
    try {
        const compilation = compilations.get(track.file_path);
        return compilation
            ? await getLatestAlbumCover(compilation.refs)
            : await getAlbumCover(track.artist ?? "", effectiveAlbum(track) ?? "");
    } catch {
        return null; // fall through to the default resolution
    }
}

// ---- thumbnails ------------------------------------------------------------

async function resolveUncached(track: Track, size: number): Promise<string | null> {
    const compilation = compilations.get(track.file_path);
    const override = await resolveOverride(track);
    if (override) return override;
    try {
        const load = () => runThumbCall(async () => {
            const source = compilation
                ? { artist: COMPILATION_ARTIST, album: compilation.album, path: (await artworkPathOf(compilation)) ?? compilation.paths[0] }
                : { artist: track.artist ?? "", album: effectiveAlbum(track) ?? "", path: track.file_path };
            return invoke<string | null>("get_album_thumb", { ...source, size });
        });
        const thumb = await load();
        if (thumb || !compilation) return thumb ?? null;
        return (await fetchOnline(compilation)) ? (await load()) ?? null : null;
    } catch {
        return null;
    }
}

/** The album thumbnail data URI for a track, or null while loading / absent.
 *  `size` defaults to 96px; pass a larger value for bigger renders like the
 *  desktop album grid. */
export function useAlbumThumb(track: Track | null, size: number = DEFAULT_SIZE): string | null {
    const gen = useAlbumArtVersion();
    const key = track ? thumbKey(track, size) : null;
    const [uri, setUri] = useState<string | null>(() => {
        const hit = key === null ? null : cache.get(key);
        return typeof hit === "string" ? hit : null;
    });

    useEffect(() => {
        if (!track || key === null) { setUri(null); return; }
        const hit = cache.get(key);
        if (typeof hit === "string" || hit === null) { setUri(hit); return; }
        let alive = true;
        resolveCached(cache, key, () => resolveUncached(track, size)).then((v) => { if (alive) setUri(v); });
        return () => { alive = false; };
    }, [track, key, size, gen]);

    return uri;
}

// ---- full-size "now playing" artwork --------------------------------------
// Separate, small cache: full-size data URIs are much heavier than 96/256px
// thumbnails, and there's only ever one or a couple of "current" tracks at a
// time (armed + actually loaded), unlike the whole visible track list.

// A `null` (nothing found yet) is deliberately NOT cached: an armed track
// resolves without the online fallback (see `online` below), and caching that
// miss would keep the online lookup from ever running once the same track is
// actually loaded and plays.
const fullCache = createCappedCache<string>({ max: 8, cacheNull: false });

async function resolveFullUncached(track: Track, online: boolean): Promise<string | null> {
    const compilation = compilations.get(track.file_path);
    const override = await resolveOverride(track);
    if (override) return override;
    try {
        const path = compilation ? await artworkPathOf(compilation) : track.file_path;
        const embedded = path === null ? null : await invoke<string | null>("get_track_artwork", { path });
        if (embedded) return embedded;
    } catch {
        /* fall through */
    }
    // A compilation's thumbnail already goes online, so the player matches it
    // without waiting for playback.
    if (compilation && !(await fetchOnline(compilation))) return null;
    try {
        const source = compilation
            ? { artist: COMPILATION_ARTIST, album: compilation.album }
            : { artist: track.artist ?? "", album: effectiveAlbum(track) ?? "" };
        // What an earlier lookup found shows at once, as in the lists; only a
        // loaded track with a real album name starts a new one.
        const cachedOnly = !!compilation || !online || isFolderAlbum(track);
        return (await invoke<string | null>("fetch_album_art", { ...source, cachedOnly })) ?? null;
    } catch {
        return null;
    }
}

/**
 * Full-size cover for the currently armed/playing track: a user override,
 * else the file's embedded art, else — only once `online` is true (the track
 * is actually loaded, not merely selected) — an iTunes lookup cached on disk
 * by the Rust side. Switching tracks clears the result immediately so a
 * stale cover never lingers from the previous selection.
 *
 * The iTunes lookup is skipped entirely for a track with no album tag of its
 * own: its "album" is just the containing folder's name (see albumName.ts),
 * and searching iTunes for a folder name would likely match an unrelated
 * release rather than leave the cover blank.
 */
export function useNowPlayingArtwork(track: Track | null, online: boolean): string | null {
    const gen = useAlbumArtVersion();
    // `online` only ever adds a fallback step, so a cache hit found without it
    // is still valid once `online` turns true — no need to key by it.
    const key = track ? albumCoverId(track) : null;
    const [uri, setUri] = useState<string | null>(null);

    useEffect(() => {
        if (!track || key === null) { setUri(null); return; }
        setUri(null); // don't show the previous track's cover while resolving
        let alive = true;
        resolveCached(fullCache, key, () => resolveFullUncached(track, online)).then((v) => { if (alive) setUri(v); });
        return () => { alive = false; };
    }, [track, key, online, gen]);

    return uri;
}

/** Drop both the thumbnail and now-playing caches and tell every subscribed
 *  component to re-resolve — call after setAlbumCover()/clearing an override,
 *  or after set_track_artwork rewrites a file's embedded cover, so already
 *  rendered art picks up the change. */
export function invalidateAlbumArt() {
    cache.clear();
    fullCache.clear();
    for (const compilation of compilations.values()) {
        compilation.artworkPath = undefined;
        compilation.online = undefined;
    }
    changeSignal.bump();
}

/** Test-only alias, kept for existing test call sites. */
export const _resetAlbumThumbCache = invalidateAlbumArt;
