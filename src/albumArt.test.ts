import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn(async (_cmd: string, _args?: unknown) => null as unknown);
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: [string, unknown?]) => invoke(...a) }));

const getAlbumCover = vi.fn(async (_artist: string, _album: string) => null as string | null);
const getLatestAlbumCover = vi.fn(async (_refs: unknown) => null as string | null);
vi.mock("./db", () => ({
    getAlbumCover: (...a: [string, string]) => getAlbumCover(...a),
    getLatestAlbumCover: (...a: [unknown]) => getLatestAlbumCover(...a),
}));

import { albumCoverId, albumCoverRefs, invalidateAlbumArt, isCompilationTrack, setCompilations, useAlbumThumb, useNowPlayingArtwork } from "./albumArt";
import { groupAlbums } from "./albumGroup";
import { Track } from "./types";

const track = (over: Partial<Track> = {}): Track => ({
    id: "t1",
    title: "Song",
    artist: "Artist A",
    album: "Album A",
    file_path: "/m/a.mp3",
    file_name: "a.mp3",
    duration: 100,
    ...over,
});

beforeEach(() => {
    invoke.mockReset().mockResolvedValue(null);
    getAlbumCover.mockReset().mockResolvedValue(null);
    getLatestAlbumCover.mockReset().mockResolvedValue(null);
    setCompilations([]);
    invalidateAlbumArt();
});

describe("useNowPlayingArtwork", () => {
    it("prefers a user-set album cover override over anything else", async () => {
        getAlbumCover.mockResolvedValue("data:image/jpeg;base64,OVERRIDE");
        invoke.mockResolvedValue("data:image/jpeg;base64,EMBEDDED");
        const { result } = renderHook(() => useNowPlayingArtwork(track(), true));
        await waitFor(() => expect(result.current).toBe("data:image/jpeg;base64,OVERRIDE"));
        expect(invoke).not.toHaveBeenCalledWith("get_track_artwork", expect.anything());
    });

    it("falls back to the embedded cover when there's no override", async () => {
        invoke.mockImplementation(async (cmd: string) =>
            cmd === "get_track_artwork" ? "data:image/jpeg;base64,EMBEDDED" : null,
        );
        const { result } = renderHook(() => useNowPlayingArtwork(track(), true));
        await waitFor(() => expect(result.current).toBe("data:image/jpeg;base64,EMBEDDED"));
    });

    it("shows a cover found earlier, without going online, while the track is merely armed (online=false)", async () => {
        invoke.mockImplementation(async (cmd: string) => (cmd === "fetch_album_art" ? "data:cached" : null));
        const { result } = renderHook(() => useNowPlayingArtwork(track(), false));
        await waitFor(() => expect(result.current).toBe("data:cached"));
        expect(invoke).toHaveBeenCalledWith("fetch_album_art", { artist: "Artist A", album: "Album A", cachedOnly: true });
        expect(invoke).not.toHaveBeenCalledWith("fetch_album_art", expect.objectContaining({ cachedOnly: false }));
    });

    it("never searches online for a folder name", async () => {
        renderHook(() => useNowPlayingArtwork(track({ album: undefined, file_path: "/m/Folder/a.mp3" }), true));
        await waitFor(() => expect(invoke).toHaveBeenCalledWith("fetch_album_art", { artist: "Artist A", album: "Folder", cachedOnly: true }));
    });

    it("falls back to the online lookup once the track is actually loaded (online=true)", async () => {
        invoke.mockImplementation(async (cmd: string) =>
            cmd === "fetch_album_art" ? "data:image/jpeg;base64,ITUNES" : null,
        );
        const { result } = renderHook(() => useNowPlayingArtwork(track(), true));
        await waitFor(() => expect(result.current).toBe("data:image/jpeg;base64,ITUNES"));
        expect(invoke).toHaveBeenCalledWith("fetch_album_art", { artist: "Artist A", album: "Album A", cachedOnly: false });
    });

    it("clears the previous track's cover immediately when the track changes", async () => {
        invoke.mockResolvedValue("data:image/jpeg;base64,FIRST");
        const { result, rerender } = renderHook(({ t }) => useNowPlayingArtwork(t, true), {
            initialProps: { t: track({ id: "t1" }) },
        });
        await waitFor(() => expect(result.current).toBe("data:image/jpeg;base64,FIRST"));

        invoke.mockResolvedValue("data:image/jpeg;base64,SECOND");
        rerender({ t: track({ id: "t2", album: "Album B" }) });
        // Synchronously cleared, before the new track's async resolution lands.
        expect(result.current).toBeNull();
        await waitFor(() => expect(result.current).toBe("data:image/jpeg;base64,SECOND"));
    });

    it("re-resolves after invalidateAlbumArt() (e.g. Set/Reset Album Cover)", async () => {
        invoke.mockResolvedValue("data:image/jpeg;base64,OLD");
        const { result } = renderHook(() => useNowPlayingArtwork(track(), true));
        await waitFor(() => expect(result.current).toBe("data:image/jpeg;base64,OLD"));

        getAlbumCover.mockResolvedValue("data:image/jpeg;base64,NEW_OVERRIDE");
        act(() => invalidateAlbumArt());
        await waitFor(() => expect(result.current).toBe("data:image/jpeg;base64,NEW_OVERRIDE"));
    });

    it("returns null for no track", () => {
        const { result } = renderHook(() => useNowPlayingArtwork(null, true));
        expect(result.current).toBeNull();
    });
});

describe("useAlbumThumb", () => {
    it("returns null for no track, without calling get_album_thumb", () => {
        const { result } = renderHook(() => useAlbumThumb(null));
        expect(result.current).toBeNull();
        expect(invoke).not.toHaveBeenCalled();
    });

    it("prefers a user-set album cover override over the thumbnail lookup", async () => {
        getAlbumCover.mockResolvedValue("data:image/jpeg;base64,OVERRIDE");
        invoke.mockResolvedValue("data:image/jpeg;base64,THUMB");
        const { result } = renderHook(() => useAlbumThumb(track()));
        await waitFor(() => expect(result.current).toBe("data:image/jpeg;base64,OVERRIDE"));
        expect(invoke).not.toHaveBeenCalledWith("get_album_thumb", expect.anything());
    });

    it("falls back to get_album_thumb when there's no override", async () => {
        invoke.mockResolvedValue("data:image/jpeg;base64,THUMB");
        const { result } = renderHook(() => useAlbumThumb(track(), 256));
        await waitFor(() => expect(result.current).toBe("data:image/jpeg;base64,THUMB"));
        expect(invoke).toHaveBeenCalledWith("get_album_thumb", {
            artist: "Artist A", album: "Album A", path: "/m/a.mp3", size: 256,
        });
    });

    it("caches by (artist, album, size): a second mount with the same key doesn't re-invoke", async () => {
        invoke.mockResolvedValue("data:image/jpeg;base64,THUMB");
        const first = renderHook(() => useAlbumThumb(track()));
        await waitFor(() => expect(first.result.current).toBe("data:image/jpeg;base64,THUMB"));

        const second = renderHook(() => useAlbumThumb(track()));
        expect(second.result.current).toBe("data:image/jpeg;base64,THUMB");
        expect(invoke).toHaveBeenCalledTimes(1);
    });

    it("re-resolves after invalidateAlbumArt()", async () => {
        invoke.mockResolvedValue("data:image/jpeg;base64,OLD");
        const { result } = renderHook(() => useAlbumThumb(track()));
        await waitFor(() => expect(result.current).toBe("data:image/jpeg;base64,OLD"));

        invoke.mockResolvedValue("data:image/jpeg;base64,NEW");
        act(() => invalidateAlbumArt());
        await waitFor(() => expect(result.current).toBe("data:image/jpeg;base64,NEW"));
    });
});

describe("an album with several artists", () => {
    const one = track({ id: "1", artist: "Artist A", album: "OST", file_path: "/ost/1.mp3", track_no: 1 });
    const two = track({ id: "2", artist: "Artist B", album: "OST", file_path: "/ost/2.mp3", track_no: 2 });
    const register = () => act(() => setCompilations(groupAlbums([two, one])));
    const calls = (cmd: string) => invoke.mock.calls.filter(([c]) => c === cmd).map(([, args]) => args);

    it("shows one thumbnail for every track, from the first file with a cover", async () => {
        invoke.mockImplementation(async (cmd: string) =>
            cmd === "first_artwork_path" ? "/ost/2.mp3" : cmd === "get_album_thumb" ? "data:thumb" : null);
        register();
        const a = renderHook(() => useAlbumThumb(one));
        const b = renderHook(() => useAlbumThumb(two));
        await waitFor(() => expect([a.result.current, b.result.current]).toEqual(["data:thumb", "data:thumb"]));
        expect(calls("first_artwork_path")).toEqual([{ paths: ["/ost/1.mp3", "/ost/2.mp3"] }]);
        expect(calls("get_album_thumb")).toEqual([{ artist: "", album: "OST", path: "/ost/2.mp3", size: 96 }]);
    });

    it("asks for the thumbnail by its first track when no file has a cover", async () => {
        register();
        renderHook(() => useAlbumThumb(two));
        await waitFor(() => expect(calls("get_album_thumb")).toEqual([{ artist: "", album: "OST", path: "/ost/1.mp3", size: 96 }]));
    });

    it("looks online once, by album name, when neither its files nor the cache have a cover", async () => {
        let fetched = false;
        invoke.mockImplementation(async (cmd: string) => {
            if (cmd === "ensure_album_art") return (fetched = true);
            return cmd === "get_album_thumb" && fetched ? "data:online" : null;
        });
        register();
        const a = renderHook(() => useAlbumThumb(one));
        const b = renderHook(() => useAlbumThumb(two, 256));
        await waitFor(() => expect([a.result.current, b.result.current]).toEqual(["data:online", "data:online"]));
        expect(calls("ensure_album_art")).toEqual([{ artist: "", album: "OST", path: "/ost/1.mp3", lookupOnline: true }]);
    });

    it("leaves each song its own cover when the album is only a folder of untagged songs", async () => {
        const untagged = [one, two].map(t => ({ ...t, album: undefined }));
        act(() => setCompilations(groupAlbums(untagged)));
        renderHook(() => useAlbumThumb(untagged[1]));
        await waitFor(() => expect(calls("get_album_thumb")).toEqual([{ artist: "Artist B", album: "ost", path: "/ost/2.mp3", size: 96 }]));
        await act(async () => {});
        expect(calls("ensure_album_art")).toEqual([]);
        expect(isCompilationTrack(untagged[0])).toBe(false);
    });

    it("keeps a cover set while an older lookup was still running", async () => {
        let finish = (_found: boolean) => {};
        invoke.mockImplementation((cmd: string) =>
            cmd === "ensure_album_art" ? new Promise(r => { finish = r; }) : Promise.resolve(null));
        register();
        const first = renderHook(() => useAlbumThumb(one));
        await waitFor(() => expect(calls("ensure_album_art")).toHaveLength(1));
        getLatestAlbumCover.mockResolvedValue("data:set");
        act(() => invalidateAlbumArt());
        await waitFor(() => expect(first.result.current).toBe("data:set"));
        await act(async () => finish(false));
        expect(renderHook(() => useAlbumThumb(one)).result.current).toBe("data:set");
    });

    it("prefers the cover set last on any of its artists", async () => {
        getLatestAlbumCover.mockResolvedValue("data:override");
        register();
        const { result } = renderHook(() => useAlbumThumb(two));
        await waitFor(() => expect(result.current).toBe("data:override"));
        expect(getLatestAlbumCover).toHaveBeenCalledWith([{ artist: "Artist A", album: "OST" }, { artist: "Artist B", album: "OST" }]);
        const playing = renderHook(() => useNowPlayingArtwork(one, true));
        await waitFor(() => expect(playing.result.current).toBe("data:override"));
    });

    it("plays with the embedded cover of another track", async () => {
        invoke.mockImplementation(async (cmd: string, args?: unknown) =>
            cmd === "first_artwork_path" ? "/ost/2.mp3"
                : cmd === "get_track_artwork" && (args as { path: string }).path === "/ost/2.mp3" ? "data:embedded" : null);
        register();
        const { result } = renderHook(() => useNowPlayingArtwork(one, true));
        await waitFor(() => expect(result.current).toBe("data:embedded"));
    });

    it("shows the album's online cover in the player before playback starts, sharing the lookup", async () => {
        invoke.mockImplementation(async (cmd: string) =>
            cmd === "ensure_album_art" ? true : cmd === "fetch_album_art" ? "data:online" : null);
        register();
        renderHook(() => useAlbumThumb(two));
        const { result } = renderHook(() => useNowPlayingArtwork(one, false));
        await waitFor(() => expect(result.current).toBe("data:online"));
        expect(calls("fetch_album_art")).toEqual([{ artist: "", album: "OST", cachedOnly: true }]);
        expect(calls("ensure_album_art")).toHaveLength(1);
    });

    it("keeps its covers when the library reloads with the same albums", async () => {
        invoke.mockResolvedValue("data:thumb");
        register();
        const { result } = renderHook(() => useAlbumThumb(one));
        await waitFor(() => expect(result.current).toBe("data:thumb"));
        const before = invoke.mock.calls.length;
        act(() => setCompilations(groupAlbums([{ ...one, favorite: 1 }, two])));
        await act(async () => {});
        expect(invoke.mock.calls).toHaveLength(before);
    });

    it("goes back to the artist's own cover once it is no longer such an album", async () => {
        register();
        renderHook(() => useAlbumThumb(one));
        await waitFor(() => expect(calls("get_album_thumb")).toHaveLength(1));
        act(() => setCompilations(groupAlbums([one])));
        await waitFor(() => expect(calls("get_album_thumb")).toContainEqual({ artist: "Artist A", album: "OST", path: "/ost/1.mp3", size: 96 }));
        expect(isCompilationTrack(one)).toBe(false);
    });

    it("names every (artist, album) a cover change must reach", () => {
        expect(albumCoverRefs(one)).toEqual([{ artist: "Artist A", album: "OST" }]);
        register();
        expect(albumCoverRefs(two)).toEqual([{ artist: "Artist A", album: "OST" }, { artist: "Artist B", album: "OST" }]);
        expect(albumCoverId(one)).toBe(albumCoverId(two));
        expect(albumCoverRefs(track({ album: undefined, file_path: "/m/Folder/a.mp3" }))).toEqual([{ artist: "Artist A", album: "Folder" }]);
    });
});
