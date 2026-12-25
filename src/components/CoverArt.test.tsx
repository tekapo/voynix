import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getArtistCover = vi.fn(async (_artist: string) => null as string | null);
vi.mock("../db", () => ({
    getArtistCover: (...a: [string]) => getArtistCover(...a),
    getAlbumCover: async () => null,
    getLatestAlbumCover: async () => null,
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: async () => null }));

import { setCompilations } from "../albumArt";
import { groupAlbums } from "../albumGroup";
import { invalidateArtistArt } from "../artistArt";
import { initialOf, placeholderHue, TrackCover } from "./CoverArt";
import { AlbumThumb } from "./LibraryView";
import { CollectionHero } from "./CollectionHero";

beforeEach(() => {
    getArtistCover.mockReset().mockResolvedValue(null);
    invalidateArtistArt();
});

describe("TrackCover", () => {
    it("shows the cover when there is one, without asking for the artist image", () => {
        render(<TrackCover track={{ artist: "Ann", title: "T" }} artUrl="data:cover" className="c" alt="cover" />);
        expect(screen.getByAltText("cover")).toHaveAttribute("src", "data:cover");
        expect(getArtistCover).not.toHaveBeenCalled();
    });

    it("falls back to the artist's image when there is no cover", async () => {
        getArtistCover.mockResolvedValue("data:artist");
        render(<TrackCover track={{ artist: "Ann", title: "T" }} artUrl={null} className="c" alt="cover" />);
        await waitFor(() => expect(screen.getByAltText("cover")).toHaveAttribute("src", "data:artist"));
    });

    it("falls back to the artist's initial when neither image exists", async () => {
        render(<TrackCover track={{ artist: "ann", title: "Zed" }} artUrl={null} className="c" />);
        await waitFor(() => expect(getArtistCover).toHaveBeenCalledWith("ann"));
        expect(screen.getByText("A")).toHaveClass("c", "library-thumb-placeholder");
    });

    it("uses the title's initial when the track has no artist", () => {
        render(<TrackCover track={{ title: "Zed" }} artUrl={null} className="c" />);
        expect(screen.getByText("Z")).toBeInTheDocument();
        expect(getArtistCover).not.toHaveBeenCalled();
    });
});

describe("placeholder helpers", () => {
    it("derives a stable hue and an upper-case initial", () => {
        expect(placeholderHue("Ann")).toBe(placeholderHue("Ann"));
        expect(placeholderHue("Ann")).toBeGreaterThanOrEqual(0);
        expect(placeholderHue("Ann")).toBeLessThan(360);
        expect(initialOf("  bob")).toBe("B");
        expect(initialOf("")).toBe("?");
    });
});

describe("an album with several artists and no cover", () => {
    const song = (id: string, artist: string) =>
        ({ id, title: "Zed", artist, album: "OST", file_path: `/ost/${id}.mp3`, file_name: `${id}.mp3` });
    const tracks = [song("1", "Ann"), song("2", "Bob")];

    beforeEach(() => {
        getArtistCover.mockResolvedValue("data:artist");
        setCompilations(groupAlbums(tracks));
    });
    afterEach(() => setCompilations([]));

    it("shows the album's initial, not one artist's photo", async () => {
        const { container } = render(<AlbumThumb track={tracks[0]} />);
        await waitFor(() => expect(container).toHaveTextContent("O"));
        await new Promise(r => setTimeout(r));
        expect(container.querySelector("img")).toBeNull();
        expect(getArtistCover).not.toHaveBeenCalled();
    });

    it("doesn't borrow the artist's photo in the player either", async () => {
        const { container } = render(<TrackCover track={tracks[0]} artUrl={null} className="c" />);
        await new Promise(r => setTimeout(r));
        expect(container.querySelector("img")).toBeNull();
    });

    it("takes up a single tile on a playlist", () => {
        const { container } = render(
            <CollectionHero kind="playlist" title="Mix" tracks={tracks} onPlay={() => {}} onShuffle={() => {}} />,
        );
        expect(container.querySelector(".collection-hero-cover")).toHaveAttribute("data-count", "1");
    });
});
