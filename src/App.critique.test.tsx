// Behaviour added after the 2026-12 UI critique: clicks that don't interrupt
// playback, confirmed deletes, notices that fit their tone, and going back.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { invoke, listen, open, resetAppTestMocks } from "./test/renderApp";
import { seedLibrary } from "./test/seedLibrary";
import { FakeEngine, installFakeEngine } from "./test/fakeEngine";
import { _resetInitForTests, addScanFolder, addTracksToPlaylist, createPlaylist, getAllTracks, getPlaylists, getScanFolders, initDb } from "./db";

import App from "./App";

let engine: FakeEngine;
beforeEach(async () => {
    resetAppTestMocks();
    _resetInitForTests();
    await initDb();
    engine = installFakeEngine();
});

const trackList = () => document.querySelector(".track-list") as HTMLElement;
const grid = () => document.querySelector(".library-list-container") as HTMLElement;
const sidebar = () => document.querySelector(".sidebar") as HTMLElement;
const playerBar = () => document.querySelector(".player-bar") as HTMLElement;
const row = (title: string) => within(trackList()).getByText(title).closest("li") as HTMLElement;
const playPause = () => screen.getByRole("button", { name: /^(Play|Pause)$/ });
/** Runs a menu bar item the way menu.rs does. */
const menuAction = (name: string) => act(async () => {
    const call = listen.mock.calls.find(([event]) => event === "menu-action");
    call![1]({ payload: name });
});

async function start() {
    const seeded = await seedLibrary();
    render(<App />);
    await screen.findByText("Aurora");
    await waitFor(() => expect(within(playerBar()).getByText("Aurora")).toBeInTheDocument());
    return seeded;
}
async function play(title: string) {
    fireEvent.doubleClick(row(title));
    await waitFor(() => expect(playPause()).toHaveAttribute("aria-label", "Pause"));
}

describe("clicking a row", () => {
    it("only selects it while another song plays", async () => {
        await start();
        await play("Aurora");
        fireEvent.click(row("Cascade"));

        expect(row("Cascade")).toHaveClass("selected");
        expect(row("Aurora")).toHaveClass("active");
        expect(within(playerBar()).getByText("Aurora")).toBeInTheDocument();
        await new Promise(r => setTimeout(r, 30));
        expect(playPause()).toHaveAttribute("aria-label", "Pause");
        expect(engine.isPaused()).toBe(false);

        // The queue still belongs to the song that's playing.
        fireEvent.click(screen.getByRole("button", { name: "Next" }));
        await waitFor(() => expect(row("Borealis")).toHaveClass("active"));
    });

    it("still cues it when nothing is playing", async () => {
        await start();
        fireEvent.click(row("Cascade"));
        await waitFor(() => expect(within(playerBar()).getByText("Cascade")).toBeInTheDocument());
        expect(playPause()).toHaveAttribute("aria-label", "Play");
    });

    it("double-clicking the selected row plays it", async () => {
        await start();
        await play("Aurora");
        fireEvent.click(row("Cascade"));
        fireEvent.doubleClick(row("Cascade"));
        await waitFor(() => expect(row("Cascade")).toHaveClass("active"));
    });
});

describe("deleting a playlist", () => {
    async function askToDelete(name: string) {
        fireEvent.contextMenu(within(sidebar()).getByText(name));
        fireEvent.click(screen.getByText("Delete Playlist…"));
        return await screen.findByRole("alertdialog");
    }

    it("asks first, with Cancel focused, and says what leaves the library", async () => {
        await start();
        const dialog = await askToDelete("Rock Favorites");
        expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
        expect(dialog).toHaveTextContent("3 songs that are in no other playlist also leave the library");

        fireEvent.keyDown(window, { key: "Escape" });
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
        expect((await getPlaylists()).map(p => p.name)).toContain("Rock Favorites");
    });

    it("doesn't count songs another playlist keeps, and the count matches what goes", async () => {
        const seeded = await seedLibrary();
        const aurora = (await getAllTracks()).find(t => t.id === seeded.trackIds.aFavorite)!;
        const mix = await createPlaylist("Mix", "custom");
        await addTracksToPlaylist(mix.id, [aurora]);
        render(<App />);
        await screen.findByText("Aurora");
        const before = (await getAllTracks()).length;

        const dialog = await askToDelete("Rock Favorites");
        expect(dialog).toHaveTextContent("2 songs that are in no other playlist");
        fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
        await waitFor(async () => expect((await getPlaylists()).map(p => p.name)).not.toContain("Rock Favorites"));
        await waitFor(async () => expect((await getAllTracks()).length).toBe(before - 2));
    });
});

it("removing a folder can be cancelled", async () => {
    const seeded = await seedLibrary();
    await addScanFolder("/music/artist-a", seeded.rockPlaylistId);
    render(<App />);
    await screen.findByText("Aurora");
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(await screen.findByRole("tab", { name: "Music Folders" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove folder…" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Its playlist “Rock Favorites” is deleted too.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(await getScanFolders()).toHaveLength(1);
});

it("reports a finished rescan inside Settings, and not as an error", async () => {
    const seeded = await seedLibrary();
    await addScanFolder("/music/artist-a", seeded.rockPlaylistId);
    const tracks = (await getAllTracks()).filter(t => t.kind === "music");
    invoke.mockImplementation(async (cmd: string) =>
        cmd === "scan_music_dir" ? { tracks, scanned_path: "/music/artist-a", hash_cache: [], cancelled: false, skipped_cloud: 0 } : null);
    render(<App />);
    await screen.findByText("Aurora");
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(await screen.findByRole("tab", { name: "Music Folders" }));
    fireEvent.click(await screen.findByRole("button", { name: "Rescan All" }));

    const dialog = screen.getByRole("dialog");
    await waitFor(() => expect(within(dialog).getByRole("status")).toHaveTextContent("Rescan complete"));
    expect(dialog.querySelector(".notice-banner")).toHaveClass("is-success");
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Close" }).pop()!);
    expect(document.querySelector(".notice-banner")).not.toBeInTheDocument();
});

it("renames a playlist", async () => {
    await start();
    fireEvent.contextMenu(within(sidebar()).getByText("Rock Favorites"));
    fireEvent.click(screen.getByText("Rename…"));
    const dialog = await screen.findByRole("dialog", { name: "Rename Playlist" });
    const input = within(dialog).getByRole("textbox");
    expect(input).toHaveValue("Rock Favorites");
    fireEvent.change(input, { target: { value: "  Road Trip " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Rename" }));
    expect(await within(sidebar()).findByText("Road Trip")).toBeInTheDocument();
    expect(await getPlaylists()).toHaveLength(2);
});

describe("going back from an album", () => {
    it("returns to the grid as it was, search included", async () => {
        await start();
        fireEvent.click(within(sidebar()).getByText("Albums"));
        fireEvent.change(await screen.findByPlaceholderText("Search albums"), { target: { value: "pod" } });
        fireEvent.click(within(grid()).getByText("My Podcast"));
        await within(trackList()).findByText("Episode 1");
        fireEvent.click(screen.getByRole("button", { name: "Back to Albums" }));

        expect(within(grid()).getByText("My Podcast")).toBeInTheDocument();
        expect(within(grid()).queryByText("Album A")).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Back to Albums" })).not.toBeInTheDocument();
    });

    it("works from the menu bar, and does nothing elsewhere", async () => {
        await start();
        await menuAction("back");
        expect(trackList()).toBeInTheDocument();
        fireEvent.click(within(sidebar()).getByText("Albums"));
        await waitFor(() => expect(grid()).toBeInTheDocument());
        expect(within(grid()).getByText("Artist B")).toBeInTheDocument(); // the card names its artist
        fireEvent.click(within(grid()).getByText("Album B"));
        await within(trackList()).findByText("Cascade");
        await menuAction("back");
        expect(grid()).toBeInTheDocument();
    });
});

describe("menu bar", () => {
    it("opens Settings and New Playlist, but not over an open dialog", async () => {
        await start();
        await menuAction("settings");
        expect(screen.getByRole("dialog", { name: "Settings" })).toBeInTheDocument();
        await menuAction("new-playlist");
        expect(screen.queryByRole("dialog", { name: "Create Playlist" })).not.toBeInTheDocument();
    });

    it("leaves ⌘→ to the text cursor while the search field has focus", async () => {
        await start();
        await play("Aurora");
        screen.getByRole("searchbox").focus();
        await menuAction("next");
        expect(row("Aurora")).toHaveClass("active");
        (document.activeElement as HTMLElement).blur();
        await menuAction("next");
        await waitFor(() => expect(row("Borealis")).toHaveClass("active"));
    });

    it("mutes and restores the volume", async () => {
        await start();
        const slider = screen.getByRole("slider", { name: "Volume level" });
        fireEvent.change(slider, { target: { value: "0.4" } });
        fireEvent.click(screen.getByRole("button", { name: "Mute" }));
        expect(slider).toHaveValue("0");
        fireEvent.click(screen.getByRole("button", { name: "Unmute" }));
        expect(slider).toHaveValue("0.4");
    });
});

it("opens one docked panel at a time", async () => {
    await start();
    fireEvent.click(screen.getByRole("button", { name: "Lyrics" }));
    expect(await screen.findByRole("complementary", { name: "Lyrics" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play queue" }));
    expect(screen.getByRole("complementary", { name: "Play queue" })).toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "Lyrics" })).not.toBeInTheDocument();
});

describe("empty views", () => {
    it("offers to add a folder when there is no music", async () => {
        render(<App />);
        expect(await screen.findByText("No music yet")).toBeInTheDocument();
        const main = document.querySelector("main") as HTMLElement;
        fireEvent.click(within(main).getByRole("button", { name: "Add Music Folder…" }));
        await waitFor(() => expect(open).toHaveBeenCalled());
    });

    it("says what wasn't found, and clears the search", async () => {
        await start();
        fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
        expect(screen.getByText("Nothing matches “zzz” in this list")).toBeInTheDocument();
        fireEvent.click(within(trackList()).getByRole("button", { name: "Clear Search" }));
        expect(row("Aurora")).toBeInTheDocument();
    });
});
