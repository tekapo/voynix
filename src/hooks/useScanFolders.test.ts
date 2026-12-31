// The background "add new files" pass, run against a real SQLite device: what it
// must leave alone matters as much as what it adds.
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke, resetAppTestMocks } from "../test/renderApp";
import {
    _resetInitForTests,
    addScanFolder,
    addTracksToPlaylist,
    createPlaylist,
    deletePlaylist,
    getAllTracks,
    getPlaylists,
    getScanFolders,
    initDb,
    removeTracksFromPlaylist,
    saveHashCache,
    setFolderDefaultKind,
    setPlaylistKind,
    setPlaylistTrackOrder,
    setTrackKind,
    setTrackPlayState,
} from "../db";
import type { ScanResult, Track } from "../types";
import { useScanFolders } from "./useScanFolders";

const DIR = "/m/pod";

function track(name: string, dir = DIR): Track {
    return { id: `${dir}/${name}`, title: name, artist: "Host", album: "Show", duration: 60, file_path: `${dir}/${name}.mp3`, file_name: `${name}.mp3` };
}

function result(tracks: Track[]): ScanResult {
    return { tracks, scanned_path: DIR, hash_cache: [], cancelled: false, skipped_cloud: 0 };
}

/** Answers `scan_new_files` with `reply`; every other command resolves to null. */
function onNewFiles(reply: (args: { directory: string; knownPaths: string[] }) => unknown) {
    invoke.mockImplementation(async (cmd: string, args?: unknown) =>
        cmd === "scan_new_files" ? reply(args as { directory: string; knownPaths: string[] }) : null);
}

const calls = (cmd: string) => invoke.mock.calls.filter(([c]) => c === cmd);

let playlistId: string;

async function names(id = playlistId): Promise<string[]> {
    return (await getPlaylists()).find(p => p.id === id)!.tracks.map(t => t.title);
}

async function row(name: string): Promise<Track> {
    return (await getAllTracks()).find(t => t.title === name)!;
}

async function setup() {
    const params = {
        playlists: await getPlaylists(),
        refreshPlaylists: vi.fn(async () => {}),
        currentPlaylistId: null,
        setCurrentPlaylistId: vi.fn(),
        setViewMode: vi.fn(),
        deletePlaylist: vi.fn(async () => {}),
        setError: vi.fn(),
        notify: vi.fn(),
    };
    const { result: hook } = renderHook(() => useScanFolders(params));
    await act(async () => { await hook.current.refreshScanFolders(); });
    return { params, hook };
}

beforeEach(async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    resetAppTestMocks();
    _resetInitForTests();
    await initDb();
    playlistId = (await createPlaylist("pod", "folder")).id;
    await addTracksToPlaylist(playlistId, [track("a"), track("b")], "podcast");
    await addScanFolder(DIR, playlistId);
    await setFolderDefaultKind(DIR, "podcast");
    await setPlaylistTrackOrder(playlistId, [track("b").id, track("a").id]);
    await setTrackPlayState(track("a").id, "in_progress", 90);
    onNewFiles(() => result([track("c")]));
});

describe("autoAddNewFiles", () => {
    it("appends only the new file", async () => {
        const { params, hook } = await setup();
        await act(() => hook.current.autoAddNewFiles());

        expect(await names()).toEqual(["b", "a", "c"]);
        expect(await row("a")).toMatchObject({ play_state: "in_progress", resume_position: 90 });
        expect((await row("c")).kind).toBe("podcast");
        const [, args] = calls("scan_new_files")[0] as [string, { directory: string; knownPaths: string[] }];
        expect(args.directory).toBe(DIR);
        expect([...args.knownPaths].sort()).toEqual(["/m/pod/a.mp3", "/m/pod/b.mp3"]);
        expect(params.refreshPlaylists).toHaveBeenCalledTimes(1);
        expect(params.notify.mock.calls).toEqual([["1 new song added", "success"]]);
        expect(params.setViewMode).not.toHaveBeenCalled();
    });

    it("leaves existing kinds alone, even in a playlist marked as Podcast", async () => {
        await setPlaylistKind(playlistId, "podcast");
        await setTrackKind(track("a").id, "music");
        const { hook } = await setup();
        await act(() => hook.current.autoAddNewFiles());
        expect(await names()).toContain("c");
        expect((await row("a")).kind).toBe("music");
    });

    it("uses the playlist's own kind over the folder's", async () => {
        await setFolderDefaultKind(DIR, "music");
        await setPlaylistKind(playlistId, "podcast");
        const { hook } = await setup();
        await act(() => hook.current.autoAddNewFiles());
        expect((await row("c")).kind).toBe("podcast");
    });

    it("removes nothing when the folder looks empty", async () => {
        onNewFiles(() => result([]));
        const { params, hook } = await setup();
        await act(() => hook.current.autoAddNewFiles());
        expect(await names()).toEqual(["b", "a"]);
        expect((await row("a")).resume_position).toBe(90);
        expect(params.notify).not.toHaveBeenCalled();
        expect(params.refreshPlaylists).not.toHaveBeenCalled();
    });

    it("carries on with the other folders when one fails, without an error message", async () => {
        const other = (await createPlaylist("other", "folder")).id;
        await addScanFolder("/m/other", other);
        onNewFiles(({ directory }) => {
            if (directory === DIR) throw new Error("Folder not found");
            return result([track("c", "/m/other")]);
        });
        const { params, hook } = await setup();
        await act(() => hook.current.autoAddNewFiles());
        expect(await names(other)).toEqual(["c"]);
        expect(params.setError).not.toHaveBeenCalled();
    });

    it("does not bring back a track taken off the playlist", async () => {
        await removeTracksFromPlaylist(playlistId, [track("a").id]);
        // Like the native side: report whatever on disk isn't known yet.
        onNewFiles(({ knownPaths }) => result(["a", "b", "c"].map(n => track(n)).filter(t => !knownPaths.includes(t.file_path))));
        const { hook } = await setup();
        await act(() => hook.current.autoAddNewFiles());
        expect(await names()).toEqual(["b", "c"]);
        expect(await row("a")).toMatchObject({ resume_position: 90 }); // off the playlist, still in the library
    });

    it("does not bring it back after deleting some other playlist sweeps it from the library", async () => {
        const cached = (n: string) => ({ file_path: track(n).file_path, size: 1, mtime: 1, content_hash: n, track_key: n });
        await saveHashCache([cached("a"), cached("b")]); // as the scan that added them did
        await removeTracksFromPlaylist(playlistId, [track("a").id]);
        await deletePlaylist((await createPlaylist("unrelated", "custom")).id);
        expect(await row("a")).toBeUndefined();

        onNewFiles(({ knownPaths }) => result(["a", "b", "c"].map(n => track(n)).filter(t => !knownPaths.includes(t.file_path))));
        const { hook } = await setup();
        await act(() => hook.current.autoAddNewFiles());
        expect(await names()).toEqual(["b", "c"]);
    });

    it("adds a file again if it was deleted, rescanned away, and then came back", async () => {
        const cached = (n: string) => ({ file_path: track(n).file_path, size: 1, mtime: 1, content_hash: n, track_key: n });
        await saveHashCache([cached("a"), cached("b")]);
        const { hook } = await setup();
        invoke.mockImplementation(async (cmd: string, args?: unknown) => {
            if (cmd === "scan_music_dir") return { ...result([track("b")]), hash_cache: [cached("b")] };
            if (cmd !== "scan_new_files") return null;
            const { knownPaths } = args as { knownPaths: string[] };
            return result(["a", "b"].map(n => track(n)).filter(t => !knownPaths.includes(t.file_path)));
        });
        await act(() => hook.current.handleRescanFolders());
        expect(await names()).toEqual(["b"]);
        await act(() => hook.current.autoAddNewFiles());
        expect(await names()).toEqual(["b", "a"]);
    });

    it("skips a folder that has no playlist", async () => {
        await addScanFolder(DIR, null);
        const { hook } = await setup();
        await act(() => hook.current.autoAddNewFiles());
        expect(calls("scan_new_files")).toHaveLength(0);
    });

    it("does nothing while a scan the user started is running", async () => {
        const { hook } = await setup();
        await act(async () => {
            hook.current.setIsScanning(true);
            await hook.current.autoAddNewFiles();
        });
        expect(calls("scan_new_files")).toHaveLength(0);
    });
});

describe("a user action during autoAddNewFiles", () => {
    /** Starts a pass that hangs in the native scan until `finish()`. */
    async function startHeld() {
        let finish!: () => void;
        onNewFiles(() => new Promise(resolve => { finish = () => resolve(result([track("c")])); }));
        const { hook } = await setup();
        let adding!: Promise<void>;
        await act(async () => {
            adding = hook.current.autoAddNewFiles();
            await vi.waitFor(() => expect(calls("scan_new_files")).toHaveLength(1));
        });
        return { hook, adding, finish: () => finish() };
    }

    /** Long enough for an action that does not wait to reach the database. */
    const settle = () => new Promise(resolve => setTimeout(resolve, 50));

    it("a manual rescan waits for it", async () => {
        const { hook, adding, finish } = await startHeld();
        await act(async () => {
            const rescan = hook.current.handleRescanFolders();
            await settle();
            expect(calls("scan_music_dir")).toHaveLength(0);
            finish();
            await Promise.all([adding, rescan]);
        });
        expect(calls("scan_music_dir")).toHaveLength(1);
    });

    it("removing the folder waits for it, and leaves nothing behind", async () => {
        const { hook, adding, finish } = await startHeld();
        const [folder] = await getScanFolders();
        await act(async () => {
            const removal = hook.current.handleRemoveScanFolder(folder);
            await settle();
            expect(await getScanFolders()).toHaveLength(1);
            finish();
            await Promise.all([adding, removal]);
        });
        expect(await getScanFolders()).toEqual([]);
        expect(await getPlaylists()).toEqual([]);
        expect(await getAllTracks()).toEqual([]);
    });
});
