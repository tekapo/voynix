import { useEffect, useRef } from "react";

/** Wait this long after launch before the first check, so it never competes with startup. */
const STARTUP_DELAY_MS = 5000;
const INTERVAL_MS = 15 * 60 * 1000;

/**
 * Calls `run` shortly after launch and then every 15 minutes while the app is
 * open, to pick up files that other programs put in the music folders (see
 * autoAddNewFiles in useScanFolders.ts). The timers start once `settingsLoaded`
 * says the persisted setting has been read, so an opt-out is honoured from the
 * first check. `run` is read fresh each time; changing it doesn't restart them.
 */
export function useAutoRescan(enabled: boolean, settingsLoaded: boolean, run: () => Promise<void>): void {
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => {
    if (!enabled || !settingsLoaded) return;
    const tick = () => { void runRef.current(); };
    const timer = setTimeout(tick, STARTUP_DELAY_MS);
    const interval = setInterval(tick, INTERVAL_MS);
    return () => { clearTimeout(timer); clearInterval(interval); };
  }, [enabled, settingsLoaded]);
}
