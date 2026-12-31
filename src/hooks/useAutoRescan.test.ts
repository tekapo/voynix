import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAutoRescan } from "./useAutoRescan";

const HOUR = 60 * 60 * 1000;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function setup(enabled = true, loaded = true) {
    const run = vi.fn(async () => {});
    const hook = renderHook(
        (p: { enabled: boolean; loaded: boolean; run: () => Promise<void> }) => useAutoRescan(p.enabled, p.loaded, p.run),
        { initialProps: { enabled, loaded, run } });
    return { run, hook };
}

describe("useAutoRescan", () => {
    it("runs 5 s after the settings load, then every 15 minutes", () => {
        const { run } = setup();
        vi.advanceTimersByTime(4_999);
        expect(run).toHaveBeenCalledTimes(0);
        vi.advanceTimersByTime(1);
        expect(run).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(900_000 - 5_000);
        expect(run).toHaveBeenCalledTimes(2);
        vi.advanceTimersByTime(900_000);
        expect(run).toHaveBeenCalledTimes(3);
    });

    it("never runs while off, or before the settings load", () => {
        const off = setup(false, true);
        const early = setup(true, false);
        vi.advanceTimersByTime(HOUR);
        expect(off.run).not.toHaveBeenCalled();
        expect(early.run).not.toHaveBeenCalled();
    });

    it("stops when turned off", () => {
        const { run, hook } = setup();
        vi.advanceTimersByTime(5_000);
        hook.rerender({ enabled: false, loaded: true, run });
        vi.advanceTimersByTime(HOUR);
        expect(run).toHaveBeenCalledTimes(1);
    });

    it("calls the latest function without restarting the timer", () => {
        const { run, hook } = setup();
        vi.advanceTimersByTime(4_000);
        const latest = vi.fn(async () => {});
        hook.rerender({ enabled: true, loaded: true, run: latest });
        vi.advanceTimersByTime(1_000);
        expect(run).not.toHaveBeenCalled();
        expect(latest).toHaveBeenCalledTimes(1);
    });
});
