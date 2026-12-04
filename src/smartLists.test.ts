import { describe, it, expect } from "vitest";
import { isLibrarySyncSource, isOftenSkipped, libraryListTracks, mostPlayed, parseSkipMin, recentlyAdded, recentlyPlayed, SkipRule } from "./smartLists";
import { Track } from "./types";

function track(overrides: Partial<Track>): Track {
    return {
        id: overrides.id ?? "id",
        title: overrides.id ?? "title",
        file_path: `/x/${overrides.id}`,
        file_name: `${overrides.id}.mp3`,
        ...overrides,
    };
}

describe("mostPlayed", () => {
    it("excludes zero-play tracks and sorts descending", () => {
        const tracks = [
            track({ id: "a", play_count: 0 }),
            track({ id: "b", play_count: 5 }),
            track({ id: "c", play_count: 10 }),
        ];
        expect(mostPlayed(tracks).map(t => t.id)).toEqual(["c", "b"]);
    });

    it("caps at 100", () => {
        const tracks = Array.from({ length: 150 }, (_, i) => track({ id: `t${i}`, play_count: i + 1 }));
        expect(mostPlayed(tracks)).toHaveLength(100);
    });
});

describe("recentlyAdded", () => {
    it("excludes podcasts and tracks with no added_at, sorts newest first", () => {
        const tracks = [
            track({ id: "a", added_at: 100 }),
            track({ id: "b", added_at: 300 }),
            track({ id: "c", added_at: 200, kind: "podcast" }),
            track({ id: "d" }),
        ];
        expect(recentlyAdded(tracks).map(t => t.id)).toEqual(["b", "a"]);
    });
});

describe("recentlyPlayed", () => {
    it("excludes never-played tracks and sorts newest first", () => {
        const tracks = [
            track({ id: "a", last_played: 100 }),
            track({ id: "b", last_played: 300 }),
            track({ id: "c" }),
        ];
        expect(recentlyPlayed(tracks).map(t => t.id)).toEqual(["b", "a"]);
    });
});

describe("libraryListTracks", () => {
    const tracks = [
        track({ id: "a", favorite: 1, play_count: 3, added_at: 10, last_played: 5 }),
        track({ id: "b", favorite: 0, play_count: 0 }),
    ];

    it("returns each Library entry's tracks", () => {
        expect(libraryListTracks("all_songs", tracks).map(t => t.id)).toEqual(["a", "b"]);
        expect(libraryListTracks("favorites", tracks).map(t => t.id)).toEqual(["a"]);
        expect(libraryListTracks("most_played", tracks).map(t => t.id)).toEqual(["a"]);
        expect(libraryListTracks("recently_added", tracks).map(t => t.id)).toEqual(["a"]);
        expect(libraryListTracks("recently_played", tracks).map(t => t.id)).toEqual(["a"]);
    });

    it("validates source names", () => {
        expect(isLibrarySyncSource("favorites")).toBe(true);
        expect(isLibrarySyncSource("artists")).toBe(false);
    });
});

describe("excluding thumbs-down tracks", () => {
    const tracks = [
        track({ id: "good", play_count: 2, added_at: 10, last_played: 5 }),
        track({ id: "bad", disliked: 1, play_count: 9, added_at: 20, last_played: 8 }),
    ];

    it("keeps them by default (the option is off unless asked)", () => {
        expect(mostPlayed(tracks).map(t => t.id)).toEqual(["bad", "good"]);
        expect(recentlyAdded(tracks).map(t => t.id)).toEqual(["bad", "good"]);
        expect(recentlyPlayed(tracks).map(t => t.id)).toEqual(["bad", "good"]);
    });

    it("drops them from the three auto lists when excludeDisliked is on", () => {
        expect(mostPlayed(tracks, { excludeDisliked: true }).map(t => t.id)).toEqual(["good"]);
        expect(recentlyAdded(tracks, { excludeDisliked: true }).map(t => t.id)).toEqual(["good"]);
        expect(recentlyPlayed(tracks, { excludeDisliked: true }).map(t => t.id)).toEqual(["good"]);
    });

    it("still lists them in All Songs, and only the auto lists feel the option via libraryListTracks", () => {
        expect(libraryListTracks("all_songs", tracks, { excludeDisliked: true }).map(t => t.id)).toEqual(["good", "bad"]);
        expect(libraryListTracks("most_played", tracks, { excludeDisliked: true }).map(t => t.id)).toEqual(["good"]);
        expect(libraryListTracks("most_played", tracks).map(t => t.id)).toEqual(["bad", "good"]);
    });
});

describe("excluding often-skipped tracks", () => {
    const rule: SkipRule = { enabled: true, min: 3, moreThanPlays: true };

    it("needs the minimum number of skips", () => {
        expect(isOftenSkipped(track({ skip_count: 2 }), rule)).toBe(false);
        expect(isOftenSkipped(track({ skip_count: 3 }), rule)).toBe(true);
    });

    it("keeps a track whose plays caught up, unless that condition is off", () => {
        const t = track({ skip_count: 3, play_count: 3 });
        expect(isOftenSkipped(t, rule)).toBe(false);
        expect(isOftenSkipped(t, { ...rule, moreThanPlays: false })).toBe(true);
    });

    it("never drops a thumbs-up track, and does nothing when the rule is off", () => {
        expect(isOftenSkipped(track({ skip_count: 9, favorite: 1 }), rule)).toBe(false);
        expect(isOftenSkipped(track({ skip_count: 9 }), { ...rule, enabled: false })).toBe(false);
    });

    it("applies to the three auto lists but not All Songs or Favorites", () => {
        const tracks = [
            track({ id: "keep", play_count: 5, added_at: 1, last_played: 1 }),
            track({ id: "skipped", play_count: 1, skip_count: 4, added_at: 2, last_played: 2 }),
        ];
        const filter = { skipRule: rule };
        expect(mostPlayed(tracks, filter).map(t => t.id)).toEqual(["keep"]);
        expect(recentlyAdded(tracks, filter).map(t => t.id)).toEqual(["keep"]);
        expect(recentlyPlayed(tracks, filter).map(t => t.id)).toEqual(["keep"]);
        expect(libraryListTracks("all_songs", tracks, filter)).toHaveLength(2);
    });

    it("falls back to 3 for a missing or out-of-range minimum", () => {
        expect(parseSkipMin(null)).toBe(3);
        expect(parseSkipMin("0")).toBe(3);
        expect(parseSkipMin("11")).toBe(3);
        expect(parseSkipMin("abc")).toBe(3);
        expect(parseSkipMin("1")).toBe(1);
        expect(parseSkipMin("10")).toBe(10);
    });
});
