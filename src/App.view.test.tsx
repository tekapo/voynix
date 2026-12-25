// Characterization tests for App.tsx's view-switching / search / sort
// cluster (the `useView` boundary). Written against DOM
// output and db.ts calls only — never App's internal state shape — so they
// keep passing across the planned useView/useLibrary hook split.
//
// QueuePanel and LibraryView stay mounted (CSS-toggled) even when not the
// active view, and can repeat a track/artist name the track list also shows
// (e.g. the cold-start queue). Track-row assertions are scoped to
// `.track-list`, grid assertions to `.library-list-container`, to avoid
// matching the wrong panel.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { invoke, resetAppTestMocks } from "./test/renderApp";
import { seedLibrary } from "./test/seedLibrary";
import { _resetInitForTests, addTracksToPlaylist, createPlaylist, createSmartPlaylist, getAllTracks, getFavoriteAlbums, initDb, setAlbumFavorite } from "./db";
import { DEFAULT_SMART_RULES } from "./smartPlaylist";

import App from "./App";

beforeEach(async () => {
    resetAppTestMocks();
    _resetInitForTests();
    await initDb();
});

function trackList(): HTMLElement {
    const el = document.querySelector(".track-list");
    if (!el) throw new Error(".track-list not found — is a track view rendered?");
    return el as HTMLElement;
}

function libraryGrid(): HTMLElement {
    const el = document.querySelector(".library-list-container");
    if (!el) throw new Error(".library-list-container not found — is a grid view rendered?");
    return el as HTMLElement;
}

describe("view switching", () => {
    it("shows a seeded playlist's tracks when its sidebar entry is clicked", async () => {
        await seedLibrary();
        render(<App />);

        // Boots into the first playlist (App.tsx's cold-start default).
        await screen.findByText("Aurora");
        const list = trackList();
        expect(within(list).getByText("Borealis")).toBeInTheDocument();
        expect(within(list).getByText("Cascade")).toBeInTheDocument();
    });

    it("All Songs shows tracks from every playlist, deduped", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("All Songs"));
        await within(trackList()).findByText("Episode 1");

        const list = trackList();
        expect(within(list).getByText("Aurora")).toBeInTheDocument();
        expect(within(list).getByText("Cascade")).toBeInTheDocument();
        expect(within(list).getByText("Episode 2")).toBeInTheDocument();
    });

    it("Favorites shows only the favorited track", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("Favorites"));
        await within(trackList()).findByText("Aurora");

        const list = trackList();
        expect(within(list).queryByText("Borealis")).not.toBeInTheDocument();
        expect(within(list).queryByText("Cascade")).not.toBeInTheDocument();
    });

    it("Artists drills down into an artist's tracks", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("Artists"));
        const artistBCard = await within(libraryGrid()).findByText("Artist B");
        fireEvent.click(artistBCard);

        await waitFor(() => expect(trackList()).toBeTruthy());
        const list = trackList();
        expect(within(list).getByText("Cascade")).toBeInTheDocument();
        expect(within(list).queryByText("Aurora")).not.toBeInTheDocument();
    });

    it("header title reflects the current view", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("Most Played"));
        const header = document.querySelector("header.header") as HTMLElement;
        expect(within(header).getByText("Most Played")).toBeInTheDocument();
    });

    it("a smart playlist shows its evaluated rule results, not stored membership", async () => {
        await seedLibrary();
        await createSmartPlaylist("Favorites Mix", {
            ...DEFAULT_SMART_RULES,
            conditions: [{ field: "favorite", op: "is_true" }],
        });
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("Favorites Mix"));
        await within(trackList()).findByText("Aurora");

        const list = trackList();
        // Only "Aurora" is favorited in the seed fixture — everything else,
        // including tracks from other playlists, must be excluded.
        expect(within(list).queryByText("Borealis")).not.toBeInTheDocument();
        expect(within(list).queryByText("Cascade")).not.toBeInTheDocument();
        expect(within(list).queryByText("Episode 1")).not.toBeInTheDocument();
    });
});

describe("collection hero", () => {
    function heroHeading(name: string): HTMLElement {
        return screen.getByRole("heading", { level: 2, name });
    }

    it("tops a playlist with its name, and the header title steps aside", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        expect(document.querySelector(".collection-hero")).toBeInTheDocument();
        expect(heroHeading("Rock Favorites")).toBeInTheDocument();
        expect(document.querySelector("header.header .view-title")?.textContent).toBe("");
    });

    it("is absent on flat views like All Songs, whose header keeps the title", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("All Songs"));
        await within(trackList()).findByText("Episode 1");

        expect(document.querySelector(".collection-hero")).not.toBeInTheDocument();
        const header = document.querySelector("header.header") as HTMLElement;
        expect(within(header).getByText("All Songs")).toBeInTheDocument();
    });

    it("tops an artist's detail with the artist's name", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("Artists"));
        fireEvent.click(await within(libraryGrid()).findByText("Artist B"));
        await waitFor(() => expect(trackList()).toBeTruthy());

        expect(heroHeading("Artist B")).toBeInTheDocument();
        expect(document.querySelector(".collection-hero-artist")).toBeInTheDocument();
        expect(document.querySelector("header.header .view-title")?.textContent).toBe("");
    });

    it("hides Shuffle on a podcast playlist, which always plays in order", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("My Podcast"));
        await within(trackList()).findByText("Episode 1");

        expect(screen.getByRole("button", { name: "Play My Podcast" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /^Shuffle My Podcast/ })).not.toBeInTheDocument();
    });

    it("starts playing the playlist when its Play button is pressed", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByRole("button", { name: "Play Rock Favorites" }));
        await waitFor(() => expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument());
    });

    it("fills an empty playlist through Add Songs, then swaps back to Play / Shuffle", async () => {
        await seedLibrary();
        await createPlaylist("Empty Mix", "folder");
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("Empty Mix"));
        fireEvent.click(await screen.findByRole("button", { name: "Add Songs" }));
        const dialog = await screen.findByRole("dialog", { name: "Add Songs" });
        fireEvent.change(within(dialog).getByRole("searchbox"), { target: { value: "cascade" } });
        fireEvent.click(within(dialog).getByRole("checkbox", { name: /Cascade/ }));
        fireEvent.click(within(dialog).getByRole("button", { name: "Add 1 song" }));

        await within(trackList()).findByText("Cascade");
        expect(screen.queryByRole("dialog", { name: "Add Songs" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Add Songs" })).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Play Empty Mix" })).toBeEnabled();
    });

    it("offers no Add Songs on an empty smart playlist, whose songs come from its rules", async () => {
        await seedLibrary();
        await createSmartPlaylist("Nothing Yet", {
            ...DEFAULT_SMART_RULES,
            conditions: [{ field: "title", op: "contains", value: "no such song" }],
        });
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("Nothing Yet"));
        await screen.findByRole("heading", { level: 2, name: "Nothing Yet" });
        expect(screen.queryByRole("button", { name: "Add Songs" })).not.toBeInTheDocument();
    });
});

describe("flat list header count", () => {
    const headerSubtitle = () => document.querySelector("header.header .view-subtitle")?.textContent ?? null;

    it("shows the song count and total time next to the All Songs title, whatever the search says", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("All Songs"));
        await within(trackList()).findByText("Episode 1");
        const before = headerSubtitle();
        // 3 music tracks x 3 min + 2 podcast episodes x 30 min = 69 min.
        expect(before).toBe("5 songs · 1 hr 9 min");

        fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "cascade" } });
        await waitFor(() => expect(within(trackList()).queryByText("Aurora")).not.toBeInTheDocument());
        expect(headerSubtitle()).toBe(before);
    });

    it("is absent where a hero already carries the count", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        expect(document.querySelector(".collection-hero")).toBeInTheDocument();
        expect(headerSubtitle()).toBeNull();
    });
});

describe("library list layout", () => {
    function libraryColumns(): HTMLElement {
        const el = document.querySelector(".library-columns");
        if (!el) throw new Error(".library-columns not found — is list layout active?");
        return el as HTMLElement;
    }

    it("switches Artists to the two-pane list and shows an artist's albums on selection", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("Artists"));
        await within(libraryGrid()).findByText("Artist B");

        fireEvent.click(screen.getByRole("button", { name: "List view" }));
        const columns = await waitFor(() => libraryColumns());
        expect(within(columns).getByText("Artist A")).toBeInTheDocument();
        expect(within(columns).getByText("Artist B")).toBeInTheDocument();
        // Nothing selected yet — no track rows.
        expect(within(columns).queryByText("Aurora")).not.toBeInTheDocument();

        fireEvent.click(within(columns).getByText("Artist B"));
        await within(columns).findByText("Cascade");
        expect(within(columns).queryByText("Aurora")).not.toBeInTheDocument();
        expect(within(columns).getByText("Album B")).toBeInTheDocument();
    });

    it("switches Albums to the two-pane list and shows an album's tracks on selection", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("Albums"));
        await within(libraryGrid()).findByText("Album A");

        fireEvent.click(screen.getByRole("button", { name: "List view" }));
        const columns = await waitFor(() => libraryColumns());
        fireEvent.click(within(columns).getByText("Album A"));

        await within(columns).findByText("Aurora");
        expect(within(columns).getByText("Borealis")).toBeInTheDocument();
        expect(within(columns).queryByText("Cascade")).not.toBeInTheDocument();
    });

    it("keeps list layout on grid button and reverts to the card grid", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("Artists"));
        await within(libraryGrid()).findByText("Artist B");
        fireEvent.click(screen.getByRole("button", { name: "List view" }));
        await waitFor(() => libraryColumns());

        fireEvent.click(screen.getByRole("button", { name: "Grid view" }));
        await within(libraryGrid()).findByText("Artist B");
        expect(document.querySelector(".library-columns")).not.toBeInTheDocument();
    });

    it("typing in search still narrows the left-pane names list", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        fireEvent.click(screen.getByText("Artists"));
        await within(libraryGrid()).findByText("Artist B");
        fireEvent.click(screen.getByRole("button", { name: "List view" }));
        const columns = await waitFor(() => libraryColumns());
        fireEvent.click(within(columns).getByText("Artist A"));
        await within(columns).findByText("Aurora");

        fireEvent.click(screen.getByRole("button", { name: "Search" }));
        const input = screen.getByPlaceholderText("Search title, artist, album");
        fireEvent.change(input, { target: { value: "Artist B" } });

        const leftPane = () => columns.querySelector(".library-col-list") as HTMLElement;
        await waitFor(() => {
            expect(within(leftPane()).queryByText("Artist A")).not.toBeInTheDocument();
            expect(within(leftPane()).getByText("Artist B")).toBeInTheDocument();
        });
        // Selection (and its track list) isn't cleared by the search text.
        expect(within(columns).getByText("Aurora")).toBeInTheDocument();
    });
});

describe("favorite albums", () => {
    async function openAlbums() {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");
        fireEvent.click(screen.getByText("Albums"));
        await within(libraryGrid()).findByText("Album A");
    }
    const filter = (name: "All" | "Favorite albums") =>
        within(screen.getByRole("group", { name: "Filter albums" })).getByRole("button", { name });

    it("marks an album from its context menu, stars it, and filters the grid to it", async () => {
        await openAlbums();
        const before = (await getAllTracks()).map(t => t.favorite);
        fireEvent.contextMenu(within(libraryGrid()).getByText("Album B"));
        fireEvent.click(screen.getByText("Add to Favorite Albums"));

        await within(libraryGrid()).findByRole("img", { name: "Favorite" });
        fireEvent.click(filter("Favorite albums"));
        expect(filter("Favorite albums")).toHaveAttribute("aria-pressed", "true");
        expect(within(libraryGrid()).getByText("Album B")).toBeInTheDocument();
        expect(within(libraryGrid()).queryByText("Album A")).not.toBeInTheDocument();
        // The songs' own ratings are untouched.
        expect((await getAllTracks()).map(t => t.favorite)).toEqual(before);

        // Search narrows within the favorites (a name outside them finds nothing).
        fireEvent.change(screen.getByPlaceholderText("Search title, artist, album"), { target: { value: "My Podcast" } });
        expect(document.querySelector(".library-list-item")).not.toBeInTheDocument();
    });

    it("says so when nothing is marked, and All brings the albums back", async () => {
        await openAlbums();
        fireEvent.click(filter("Favorite albums"));
        expect(screen.getByText("No favorite albums.")).toBeInTheDocument();
        fireEvent.click(filter("All"));
        expect(within(libraryGrid()).getByText("Album A")).toBeInTheDocument();
    });

    it("toggles from the album's hero, where the filter is hidden", async () => {
        await openAlbums();
        fireEvent.click(within(libraryGrid()).getByText("Album A"));
        const star = await screen.findByRole("button", { name: "Favorite album: Album A" });
        expect(screen.queryByRole("group", { name: "Filter albums" })).not.toBeInTheDocument();
        expect(star).toHaveAttribute("aria-pressed", "false");
        fireEvent.click(star);
        await waitFor(() => expect(star).toHaveAttribute("aria-pressed", "true"));
        expect([...await getFavoriteAlbums()]).toEqual(["Album A"]);
        fireEvent.click(star);
        await waitFor(() => expect(star).toHaveAttribute("aria-pressed", "false"));
    });

    it("list layout: un-marking the open album under the filter drops its row but keeps its tracks", async () => {
        await setAlbumFavorite("Album A", true);
        await openAlbums();
        fireEvent.click(screen.getByRole("button", { name: "List view" }));
        fireEvent.click(filter("Favorite albums"));
        const left = () => document.querySelector(".library-columns-left") as HTMLElement;
        const right = () => document.querySelector(".library-columns-right") as HTMLElement;
        expect(within(left()).queryByText("Album B")).not.toBeInTheDocument();
        fireEvent.click(within(left()).getByText("Album A"));
        await within(right()).findByText("Aurora");

        fireEvent.click(within(right()).getByRole("button", { name: "Favorite album: Album A" }));
        await within(left()).findByText("No favorite albums.");
        expect(within(right()).getByText("Aurora")).toBeInTheDocument();
    });

    it("offers no album filter on Artists", async () => {
        await openAlbums();
        fireEvent.click(screen.getByText("Artists"));
        await within(libraryGrid()).findByText("Artist A");
        expect(screen.queryByRole("group", { name: "Filter albums" })).not.toBeInTheDocument();
    });
});

describe("search and sort", () => {
    it("header search narrows the visible rows", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");
        fireEvent.click(screen.getByText("All Songs"));
        await within(trackList()).findByText("Aurora");

        const toggle = screen.getByRole("button", { name: "Search" });
        fireEvent.click(toggle);
        const input = screen.getByPlaceholderText("Search title, artist, album");
        fireEvent.change(input, { target: { value: "casc" } });

        const list = trackList();
        expect(await within(list).findByText("Cascade")).toBeInTheDocument();
        expect(within(list).queryByText("Aurora")).not.toBeInTheDocument();
        expect(within(list).queryByText("Episode 1")).not.toBeInTheDocument();
    });

    it("clicking a column header sorts and marks aria-sort", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        // Re-query after the click: TrackList defines its sortable header cell
        // as a component created fresh every render (SortHeader), so a click
        // that changes sortState remounts the header cells — any DOM reference
        // captured before the click goes stale.
        const findTitleButton = () => {
            const header = trackList().parentElement as HTMLElement;
            return within(header).getByText("Title").closest("button") as HTMLElement;
        };
        const findTitleCell = () => findTitleButton().closest("[aria-sort]") as HTMLElement;

        expect(findTitleCell()).toHaveAttribute("aria-sort", "none");

        fireEvent.click(findTitleButton());
        expect(findTitleCell()).toHaveAttribute("aria-sort", expect.stringMatching(/ascending|descending/));
    });

    it("switching views resets any active sort", async () => {
        await seedLibrary();
        render(<App />);
        await screen.findByText("Aurora");

        const findTitleCell = () => {
            const header = trackList().parentElement as HTMLElement;
            return within(header).getByText("Title").closest("[aria-sort]") as HTMLElement;
        };
        const findTitleButton = () => {
            const header = trackList().parentElement as HTMLElement;
            return within(header).getByText("Title").closest("button") as HTMLElement;
        };

        fireEvent.click(findTitleButton());
        expect(findTitleCell()).toHaveAttribute("aria-sort", expect.stringMatching(/ascending|descending/));

        fireEvent.click(screen.getByText("All Songs"));
        await within(trackList()).findByText("Episode 1");
        expect(findTitleCell()).toHaveAttribute("aria-sort", "none");
    });
});

describe("an album with several artists", () => {
    const song = (id: string, title: string, artist: string, track_no: number) => ({
        id, title, artist, album: "OST", track_no, disc_no: 1, duration: 180,
        file_path: `/music/OST/${id}.mp3`, file_name: `${id}.mp3`,
        track_key: id, content_hash: `hash-${id}`, kind: "music" as const, extra_tags_read: 1,
    });

    async function openSoundtrack() {
        await seedLibrary();
        const pl = await createPlaylist("Soundtracks", "folder");
        await addTracksToPlaylist(pl.id, [song("s1", "Closing", "Artist A", 2), song("s2", "Opening", "Artist Z", 1)]);
        render(<App />);
        await screen.findAllByText("Aurora"); // also in the queue and the player by now
        fireEvent.click(screen.getByText("Albums"));
        fireEvent.click(await within(libraryGrid()).findByText("OST"));
        await within(trackList()).findByText("Opening");
    }

    it("lists the songs in track order under a shared artist label", async () => {
        await openSoundtrack();
        const text = trackList().textContent!;
        expect(text.indexOf("Opening")).toBeLessThan(text.indexOf("Closing"));
        expect(document.querySelector(".collection-hero-meta")).toHaveTextContent(/^Various Artists · /);
    });

    it("plays on in track order", async () => {
        await openSoundtrack();
        const playing = () => document.querySelector(".player-bar")!;
        fireEvent.click(screen.getByRole("button", { name: "Play OST" }));
        await waitFor(() => expect(playing()).toHaveTextContent("Opening"));
        fireEvent.click(screen.getByRole("button", { name: "Next" }));
        await waitFor(() => expect(playing()).toHaveTextContent("Closing"));
    });
});

describe("Get Info on one of two unrelated albums with the same name", () => {
    it("covers only the album it was opened on", async () => {
        const song = (id: string, artist: string) => ({
            id, title: `Song ${id}`, artist, album: "Greatest Hits", track_no: 1, disc_no: 1, duration: 180,
            file_path: `/music/${artist}/Hits/${id}.mp3`, file_name: `${id}.mp3`,
            track_key: id, content_hash: `hash-${id}`, kind: "music" as const, extra_tags_read: 1,
        });
        const pl = await createPlaylist("Hits", "folder");
        await addTracksToPlaylist(pl.id, [song("a", "Ann"), song("b", "Bob")]);
        render(<App />);
        await screen.findAllByText("Song a");
        fireEvent.click(screen.getByText("Albums"));
        fireEvent.click(screen.getByRole("button", { name: "List view" }));
        const columns = await waitFor(() => {
            const el = document.querySelector<HTMLElement>(".library-columns");
            if (!el) throw new Error("list layout not shown yet");
            return el;
        });
        fireEvent.click(within(columns).getByText("Greatest Hits"));
        await within(columns).findByText("Song b");

        fireEvent.click(within(columns).getAllByRole("button", { name: "More options for Greatest Hits" })[1]);
        fireEvent.click(await screen.findByText("Get Info…"));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByLabelText("Artist")).toHaveValue("Bob");
        expect(within(dialog).getByText("1 track")).toBeInTheDocument();
    });
});

describe("a partly failed album rename", () => {
    it("keeps the dialog open on the whole album, with the error", async () => {
        const song = (id: string, artist: string, track_no: number) => ({
            id, title: `Song ${id}`, artist, album: "OST", track_no, disc_no: 1, duration: 180,
            file_path: `/music/OST/${id}.mp3`, file_name: `${id}.mp3`,
            track_key: id, content_hash: `hash-${id}`, kind: "music" as const, extra_tags_read: 1,
        });
        const pl = await createPlaylist("OST list", "folder");
        await addTracksToPlaylist(pl.id, [song("a", "Ann", 1), song("b", "Bob", 2), song("c", "Cid", 3)]);
        invoke.mockImplementation(async (cmd: string, args?: unknown) => {
            if (cmd !== "write_track_tags") return null;
            const { path } = args as { path: string };
            if (path.endsWith("b.mp3")) throw new Error("locked");
            return { track_key: `new-${path}`, content_hash: `new-${path}` };
        });
        render(<App />);
        await screen.findAllByText("Song a");
        fireEvent.click(screen.getByText("Albums"));
        fireEvent.click(screen.getByRole("button", { name: "List view" }));
        const columns = await waitFor(() => {
            const el = document.querySelector<HTMLElement>(".library-columns");
            if (!el) throw new Error("list layout not shown yet");
            return el;
        });
        fireEvent.click(within(columns).getByText("OST"));
        await within(columns).findByText("Song b");
        fireEvent.click(within(columns).getByRole("button", { name: "More options for OST" }));
        fireEvent.click(await screen.findByText("Get Info…"));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("Album"), { target: { value: "New" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

        await within(dialog).findByText(/1\/3 files failed/);
        await new Promise(r => setTimeout(r, 50)); // let the library reload settle
        expect(within(screen.getByRole("dialog")).getByText(/1\/3 files failed/)).toBeInTheDocument();
        expect(within(screen.getByRole("dialog")).getByText("3 tracks")).toBeInTheDocument();
        expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" })).toBeEnabled();
    });
});
