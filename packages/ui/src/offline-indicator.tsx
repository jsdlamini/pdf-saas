"use client";

import { useEffect, useRef, useState } from "react";

const CHECK_INTERVAL_MS = 30_000;
const CHECK_TIMEOUT_MS = 5_000;
const BACK_ONLINE_MS = 3_000;

/**
 * Decide whether our own origin is reachable by issuing a lightweight
 * same-origin request. We deliberately do NOT trust `navigator.onLine`: it
 * only reflects the OS/network interface state and is unreliable even when a
 * real connection works fine.
 *
 * The fetch resolving at all means the origin is reachable (even a 4xx/5xx
 * proves the server responded); only a network failure or timeout means
 * offline. This is a standalone export so it can be tested without React.
 */
export async function isOriginReachable(
  fetchImpl: typeof fetch,
  signal: AbortSignal
): Promise<boolean> {
  try {
    await fetchImpl("/", { method: "HEAD", cache: "no-store", signal });
    return true;
  } catch {
    return false;
  }
}

export default function OfflineIndicator() {
  // Initial state is "unknown", not derived from navigator.onLine, so the
  // badge never renders until a real reachability check completes. Both values
  // are constants here, keeping the SSR/hydration output identical (null).
  const [offline, setOffline] = useState(false);
  const [show, setShow] = useState(false);
  const wasOfflineRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let hideTimer: ReturnType<typeof setTimeout> | null = null;

    const checkReachability = async () => {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
      const reachable = await isOriginReachable(fetch, controller.signal);
      clearTimeout(timeoutId);

      if (cancelled) return;

      if (hideTimer) clearTimeout(hideTimer);
      setOffline(!reachable);

      if (!reachable) {
        wasOfflineRef.current = true;
        setShow(true);
      } else if (wasOfflineRef.current) {
        // Just came back online: keep the "Back online" message visible
        // briefly so users notice, then hide it.
        wasOfflineRef.current = false;
        setShow(true);
        hideTimer = setTimeout(() => {
          if (!cancelled) setShow(false);
        }, BACK_ONLINE_MS);
      } else {
        setShow(false);
      }
    };

    checkReachability();

    const intervalId = setInterval(checkReachability, CHECK_INTERVAL_MS);
    window.addEventListener("online", checkReachability);
    window.addEventListener("offline", checkReachability);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      if (hideTimer) clearTimeout(hideTimer);
      window.removeEventListener("online", checkReachability);
      window.removeEventListener("offline", checkReachability);
    };
  }, []);

  if (!show) return null;

  return (
    <div
      className={`fixed bottom-20 left-4 right-4 z-[100] mx-auto max-w-md rounded-xl px-4 py-3 text-center text-sm font-semibold shadow-lg transition-all duration-300 md:left-4 md:right-auto ${
        offline
          ? "bg-orange-100 text-orange-800 border border-orange-300"
          : "bg-green-100 text-green-800 border border-green-300"
      }`}
    >
      {offline ? (
        <span>⚡ You are offline. Browser tools still work.</span>
      ) : (
        <span>✓ Back online. Server tools available again.</span>
      )}
    </div>
  );
}
