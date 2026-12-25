import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AlbumInfoModal } from "./AlbumInfoModal";
import { Track } from "../types";

const makeTrack = (over: Partial<Track>): Track => ({
    id: over.id ?? "t1",
    title: "Song",
    artist: "The Artist",
    album: "The Album",
    file_path: "/music/song.mp3",
    file_name: "song.mp3",
    duration: 180,
    track_no: 1,
    play_count: 0,
    ...over,
});

const tracks: Track[] = [
    makeTrack({ id: "t1", title: "Track One", track_no: 1, duration: 180, play_count: 3, favorite: 1, added_at: 2000 }),
    makeTrack({ id: "t2", title: "Track Two", track_no: 2, duration: 220, play_count: 1, added_at: 1000 }),
];

describe("AlbumInfoModal", () => {
    it("renders nothing when tracks is empty", () => {
        const { container } = render(
            <AlbumInfoModal tracks={[]} onClose={() => {}} onSave={async () => {}} />
        );
        expect(container.querySelector(".modal-overlay")).toBeNull();
    });

    it("shows aggregated stats on the Details tab and disables Save until edited", async () => {
        render(<AlbumInfoModal tracks={tracks} onClose={() => {}} onSave={async () => {}} />);
        expect(await screen.findByDisplayValue("The Artist")).toBeInTheDocument();
        expect(screen.getByDisplayValue("The Album")).toBeInTheDocument();
        expect(screen.getByText("2 tracks")).toBeInTheDocument();
        expect(screen.getByText("1 thumbs up")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    });

    it("lists every track on the Tracks tab", async () => {
        render(<AlbumInfoModal tracks={tracks} onClose={() => {}} onSave={async () => {}} />);
        await screen.findByDisplayValue("The Artist");
        fireEvent.click(screen.getByRole("tab", { name: "Tracks" }));
        expect(screen.getByText("Track One")).toBeInTheDocument();
        expect(screen.getByText("Track Two")).toBeInTheDocument();
    });

    it("enables Save after editing Artist/Album and calls onSave with every track", async () => {
        const onSave = vi.fn().mockResolvedValue(undefined);
        const onClose = vi.fn();
        render(<AlbumInfoModal tracks={tracks} onClose={onClose} onSave={onSave} />);
        const albumInput = await screen.findByDisplayValue("The Album");
        fireEvent.change(albumInput, { target: { value: "New Album" } });

        const saveBtn = screen.getByRole("button", { name: "Save" });
        expect(saveBtn).not.toBeDisabled();
        fireEvent.click(saveBtn);

        await waitFor(() => expect(onSave).toHaveBeenCalledWith(
            tracks,
            { album: "New Album" }, // the fields left alone are omitted
            expect.any(Function)
        ));
        await waitFor(() => expect(onClose).toHaveBeenCalled());
    });

    it("shows save progress via the onProgress callback", async () => {
        let progressCb: ((done: number, total: number) => void) | undefined;
        const onSave = vi.fn((_tracks, _fields, onProgress) => {
            progressCb = onProgress;
            return new Promise<void>((resolve) => {
                onProgress(1, 2);
                setTimeout(resolve, 0);
            });
        });
        render(<AlbumInfoModal tracks={tracks} onClose={() => {}} onSave={onSave} />);
        const albumInput = await screen.findByDisplayValue("The Album");
        fireEvent.change(albumInput, { target: { value: "New Album" } });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));

        await waitFor(() => expect(screen.getByRole("button", { name: /Saving… 1\/2/ })).toBeInTheDocument());
        expect(progressCb).toBeDefined();
    });

    it("surfaces a partial-failure error and keeps the modal open", async () => {
        const onSave = vi.fn().mockRejectedValue(new Error("1/2 files failed: track-two.mp3"));
        const onClose = vi.fn();
        render(<AlbumInfoModal tracks={tracks} onClose={onClose} onSave={onSave} />);
        const albumInput = await screen.findByDisplayValue("The Album");
        fireEvent.change(albumInput, { target: { value: "New Album" } });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));

        await screen.findByText(/1\/2 files failed/);
        expect(onClose).not.toHaveBeenCalled();
    });

    it("asks to discard unsaved changes on Escape", async () => {
        const onClose = vi.fn();
        render(<AlbumInfoModal tracks={tracks} onClose={onClose} onSave={async () => {}} />);
        const albumInput = await screen.findByDisplayValue("The Album");
        fireEvent.change(albumInput, { target: { value: "New Album" } });

        fireEvent.keyDown(window, { key: "Escape" });
        expect(onClose).not.toHaveBeenCalled();
        expect(screen.getByText("Unsaved changes")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "Discard" }));
        expect(onClose).toHaveBeenCalled();
    });

    it("closes immediately on Escape when nothing changed", async () => {
        const onClose = vi.fn();
        render(<AlbumInfoModal tracks={tracks} onClose={onClose} onSave={async () => {}} />);
        await screen.findByDisplayValue("The Artist");
        fireEvent.keyDown(window, { key: "Escape" });
        expect(onClose).toHaveBeenCalled();
    });

    it("shows a shared genre, and sends genre only when it was changed", async () => {
        const rock = tracks.map(t => ({ ...t, genre: "Rock" }));
        const onSave = vi.fn().mockResolvedValue(undefined);
        render(<AlbumInfoModal tracks={rock} onClose={() => {}} onSave={onSave} />);
        const genreInput = await screen.findByDisplayValue("Rock");
        expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
        fireEvent.change(genreInput, { target: { value: "Jazz" } });
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        await waitFor(() => expect(onSave).toHaveBeenCalledWith(
            rock,
            { genre: "Jazz" },
            expect.any(Function)
        ));
    });

    it("leaves the genre field blank with a placeholder when tracks differ", async () => {
        const mixed = [{ ...tracks[0], genre: "Rock" }, { ...tracks[1], genre: "Jazz" }];
        render(<AlbumInfoModal tracks={mixed} onClose={() => {}} onSave={async () => {}} />);
        await screen.findByDisplayValue("The Artist");
        expect(screen.getByPlaceholderText("(Multiple)")).toHaveValue("");
        expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    });

    describe("on an album with several artists", () => {
        const mixed = [
            makeTrack({ id: "t1", artist: "Ann", genre: "Pop" }),
            makeTrack({ id: "t2", artist: "Bob", genre: "Pop" }),
        ];
        const open = async () => {
            const onSave = vi.fn().mockResolvedValue(undefined);
            render(<AlbumInfoModal tracks={mixed} onClose={() => {}} onSave={onSave} />);
            await screen.findByDisplayValue("The Album");
            return onSave;
        };
        const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

        it("leaves each song's artist alone when only the genre changes", async () => {
            const onSave = await open();
            const artist = screen.getByLabelText("Artist");
            expect(artist).toHaveValue("");
            expect(artist).toHaveAttribute("placeholder", "Various Artists");
            fireEvent.change(screen.getByLabelText("Genre"), { target: { value: "Soundtrack" } });
            save();
            await waitFor(() => expect(onSave).toHaveBeenCalled());
            expect(onSave.mock.calls[0][1]).toEqual({ genre: "Soundtrack" });
        });

        it("sets one artist on every song when the user types one", async () => {
            const onSave = await open();
            fireEvent.change(screen.getByLabelText("Artist"), { target: { value: "Cid" } });
            save();
            await waitFor(() => expect(onSave).toHaveBeenCalled());
            expect(onSave.mock.calls[0][1]).toEqual({ artist: "Cid" });
        });

        it("keeps the form and the error when the library reloads after a failed save", async () => {
            const onSave = vi.fn().mockRejectedValue(new Error("1/2 files failed: b.mp3"));
            const props = { onClose: () => {}, onSave };
            const { rerender } = render(<AlbumInfoModal tracks={mixed} {...props} />);
            fireEvent.change(await screen.findByDisplayValue("The Album"), { target: { value: "New" } });
            save();
            await screen.findByText(/1\/2 files failed/);
            rerender(<AlbumInfoModal tracks={[{ ...mixed[0], album: "New" }, mixed[1]]} {...props} />);
            expect(screen.getByText(/1\/2 files failed/)).toBeInTheDocument();
            expect(screen.getByLabelText("Album")).toHaveValue("New");
            expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
        });
    });
});
