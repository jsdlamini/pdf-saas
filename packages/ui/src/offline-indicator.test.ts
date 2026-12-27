import { describe, expect, it, vi } from "vitest";
import { isOriginReachable } from "./offline-indicator";

describe("isOriginReachable", () => {
  it("returns true when the same-origin fetch resolves", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }));

    await expect(
      isOriginReachable(fetchImpl as unknown as typeof fetch, new AbortController().signal)
    ).resolves.toBe(true);

    expect(fetchImpl).toHaveBeenCalledWith("/", {
      method: "HEAD",
      cache: "no-store",
      signal: expect.any(AbortSignal),
    });
  });

  it("returns false when the fetch rejects (network failure)", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });

    await expect(
      isOriginReachable(fetchImpl as unknown as typeof fetch, new AbortController().signal)
    ).resolves.toBe(false);
  });

  it("returns false when the request is aborted (timeout)", async () => {
    const fetchImpl = vi.fn(
      (_url: unknown, init?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError"))
          );
        })
    );
    const controller = new AbortController();
    const promise = isOriginReachable(
      fetchImpl as unknown as typeof fetch,
      controller.signal
    );
    controller.abort();

    await expect(promise).resolves.toBe(false);
  });
});
