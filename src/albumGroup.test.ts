import { describe, expect, it } from "vitest";
import { groupAlbums } from "./albumGroup";
import { Track } from "./types";

const t = (artist: string, path: string, over: Partial<Track> = {}): Track => ({
    id: path,
    title: path,
    artist,
    album: "OST",
    file_path: path,
    file_name: path.split("/").pop()!,
    ...over,
});

const paths = (tracks: Track[]) => tracks.map(x => x.file_path);

describe("groupAlbums", () => {
    it("joins different artists in one folder", () => {
        const groups = groupAlbums([t("A", "/m/OST/1.mp3"), t("B", "/m/OST/2.mp3")]);
        expect(groups).toHaveLength(1);
        expect(groups[0]).toMatchObject({ album: "OST", compilation: true });
    });

    it("joins disc subfolders of the same parent, disc by disc", () => {
        const groups = groupAlbums([
            t("A", "/m/OST/CD2/1.mp3", { disc_no: 2, track_no: 1 }),
            t("B", "/m/OST/Disc 1/1.mp3", { disc_no: 1, track_no: 1 }),
        ]);
        expect(groups.map(g => paths(g.tracks))).toEqual([["/m/OST/Disc 1/1.mp3", "/m/OST/CD2/1.mp3"]]);
    });

    it("joins folders that share an album artist, ignoring case and outer spaces", () => {
        const groups = groupAlbums([
            t("A", "/m/x/1.mp3", { album_artist: "Various Artists" }),
            t("B", "/m/y/2.mp3", { album_artist: " various artists " }),
        ]);
        expect(groups).toHaveLength(1);
    });

    it("doesn't join on a blank album artist", () => {
        const groups = groupAlbums([
            t("A", "/m/x/1.mp3", { album_artist: "" }),
            t("B", "/m/y/2.mp3", { album_artist: null }),
            t("C", "/m/z/3.mp3", { album_artist: " " }),
        ]);
        expect(groups).toHaveLength(3);
    });

    it("keeps two artists' Greatest Hits apart", () => {
        const groups = groupAlbums([
            t("A", "/m/A/GH/1.mp3", { album: "Greatest Hits" }),
            t("B", "/m/B/GH/1.mp3", { album: "Greatest Hits" }),
        ]);
        expect(groups.map(g => g.compilation)).toEqual([false, false]);
    });

    it("keeps different albums in one folder apart", () => {
        expect(groupAlbums([t("A", "/m/x/1.mp3", { album: "One" }), t("B", "/m/x/2.mp3", { album: "Two" })])).toHaveLength(2);
    });

    it("keeps one artist's album together across folders", () => {
        const groups = groupAlbums([t("A", "/m/x/1.mp3"), t("A", "/m/y/2.mp3")]);
        expect(groups).toHaveLength(1);
        expect(groups[0].compilation).toBe(false);
    });

    it("links transitively, whatever the input order", () => {
        const ax = t("A", "/m/x/1.mp3"), bx = t("B", "/m/x/2.mp3"), by = t("B", "/m/y/3.mp3");
        expect(groupAlbums([ax, by, bx])).toHaveLength(1);
        expect(groupAlbums([bx, ax, by])).toHaveLength(1);
    });

    it("doesn't link untagged tracks that have no folder", () => {
        expect(groupAlbums([t("A", "a.mp3", { album: "" }), t("B", "b.mp3", { album: "" })])).toHaveLength(2);
    });

    it("orders a compilation by disc, then track, then title, not by artist", () => {
        const groups = groupAlbums([
            t("A", "/m/x/three.mp3", { track_no: 3 }),
            t("B", "/m/x/last.mp3", { track_no: null }),
            t("C", "/m/x/two.mp3", { track_no: 2 }),
            t("D", "/m/x/one.mp3", { track_no: 1 }),
        ]);
        expect(paths(groups[0].tracks)).toEqual(["/m/x/one.mp3", "/m/x/two.mp3", "/m/x/three.mp3", "/m/x/last.mp3"]);
    });

    it("names the album artist only when every track agrees", () => {
        const both = groupAlbums([
            t("A", "/m/x/1.mp3", { album_artist: "X" }),
            t("B", "/m/x/2.mp3", { album_artist: "X" }),
        ]);
        expect(both[0].albumArtist).toBe("X");
        const partial = groupAlbums([
            t("A", "/m/x/1.mp3", { album_artist: "X" }),
            t("B", "/m/x/2.mp3"),
        ]);
        expect(partial[0].albumArtist).toBeNull();
    });
});
