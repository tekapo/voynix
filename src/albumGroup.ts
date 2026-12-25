// Which tracks make up one album. The album name alone isn't enough (every
// artist has a "Greatest Hits") and (artist, album) is too much (a soundtrack
// would split into one album per artist), so tracks that share an album name
// are joined when they also share an artist, a folder or an album artist.

import { albumFolder, albumOf, isFolderAlbum } from "./albumName";
import { artistLabel, artistOf } from "./names";
import { compareNatural, compareWithinAlbum } from "./trackSort";
import { Track } from "./types";

export type GroupableTrack = Pick<Track, "title" | "artist" | "album" | "album_artist" | "file_path" | "disc_no" | "track_no">;

export interface AlbumGroup<T extends GroupableTrack = Track> {
    album: string;
    /** In playing order: disc -> track -> title for a compilation, else natural order. */
    tracks: T[];
    /** True when the tracks have more than one artist (a soundtrack, a sampler…). */
    compilation: boolean;
    /** The album artist, when every track names the same one. */
    albumArtist: string | null;
}

/** What ties a track to the others with its album name. */
function linkKeys(track: GroupableTrack): string[] {
    const keys = [`artist:${artistOf(track)}`];
    const folder = albumFolder(track.file_path);
    if (folder) keys.push(`folder:${folder}`);
    const albumArtist = track.album_artist?.trim().toLowerCase();
    if (albumArtist) keys.push(`albumArtist:${albumArtist}`);
    return keys;
}

/** Splits tracks that share an album name into the sets connected by a link key. */
function connectedSets<T extends GroupableTrack>(tracks: T[]): T[][] {
    let sets: { keys: Set<string>; tracks: T[] }[] = [];
    for (const track of tracks) {
        const merged = { keys: new Set(linkKeys(track)), tracks: [track] };
        const rest: typeof sets = [];
        for (const set of sets) {
            if (![...merged.keys].some(k => set.keys.has(k))) { rest.push(set); continue; }
            set.keys.forEach(k => merged.keys.add(k));
            merged.tracks = [...set.tracks, ...merged.tracks];
        }
        sets = [...rest, merged];
    }
    return sets.map(s => s.tracks);
}

function toGroup<T extends GroupableTrack>(album: string, tracks: T[]): AlbumGroup<T> {
    const compilation = new Set(tracks.map(artistOf)).size > 1;
    const albumArtists = new Set(tracks.map(t => t.album_artist?.trim() ?? ""));
    return {
        album,
        tracks: [...tracks].sort(compilation ? compareWithinAlbum : compareNatural),
        compilation,
        albumArtist: albumArtists.size === 1 ? [...albumArtists][0] || null : null,
    };
}

/** Groups `tracks` into albums, in natural order of each album's first artist. */
export function groupAlbums<T extends GroupableTrack>(tracks: T[]): AlbumGroup<T>[] {
    const byName = new Map<string, T[]>();
    // Sorted up front, so each set's first track is its natural first.
    for (const track of [...tracks].sort(compareNatural)) {
        const album = albumOf(track);
        const same = byName.get(album);
        if (same) same.push(track);
        else byName.set(album, [track]);
    }
    const groups: { first: T; group: AlbumGroup<T> }[] = [];
    for (const [album, same] of byName) {
        for (const set of connectedSets(same)) {
            const first = set.reduce((a, b) => (compareNatural(b, a) < 0 ? b : a));
            groups.push({ first, group: toGroup(album, set) });
        }
    }
    return groups.sort((a, b) => compareNatural(a.first, b.first)).map(g => g.group);
}

/** Whether an album's tracks all show one cover though their artists differ. Not
 *  when only a folder name ties them together ("Downloads"): those are loose
 *  songs, each with a cover of its own. */
export function sharesCover({ tracks, compilation }: AlbumGroup<GroupableTrack>): boolean {
    return compilation && tracks.some(t => !isFolderAlbum(t));
}

/** Who to credit an album to: its one artist, else the album artist its tracks
 *  agree on, else "Various Artists". */
export function albumArtistLabel(
    { tracks, compilation, albumArtist }: AlbumGroup<GroupableTrack>,
    t: (key: "common.unknownArtist" | "common.variousArtists") => string,
): string {
    if (!compilation) return artistLabel(tracks[0], t);
    return albumArtist ?? t("common.variousArtists");
}
