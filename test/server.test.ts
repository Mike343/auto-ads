import { afterEach, describe, expect, it, vi } from "vitest";
import { buildRequest, readResponse, server } from "../src/providers/server.js";
import type { ProviderEnv } from "../src/providers/types.js";
import type { SpotInfo } from "../src/types.js";

function env(granted = true): ProviderEnv {
  return {
    page: { site: "example.com", path: "/post", url: "https://example.com/post", referrer: "", template: "post", device: "desktop", language: "en-US" },
    consent: { granted },
    loadScript: () => Promise.resolve(),
    emit: vi.fn()
  };
}

function spot(id: string): SpotInfo {
  return { id, index: 1, slot: "inline", device: "desktop", template: "post", firstScreen: false, width: 728, sizes: [[728, 90]], targeting: {}, key: "d:x:1" };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("buildRequest", () => {
  it("describes the page, the device and every spot", () => {
    const request = buildRequest(env(), [spot("a"), spot("b")], { endpoint: "/ads", targeting: { section: "news" } }, ["creative-1"]);

    expect(request.site).toBe("example.com");
    expect(request.page.template).toBe("post");
    expect(request.device.type).toBe("desktop");
    expect(request.spots.map((s) => s.id)).toEqual(["a", "b"]);
    expect(request.targeting).toEqual({ section: "news" });
    expect(request.exclude).toEqual(["creative-1"]);
  });

  it("only sends a user key once the visitor has given consent", () => {
    expect(buildRequest(env(false), [spot("a")], { endpoint: "/ads", userKey: true }, []).user).toBeUndefined();
    expect(buildRequest(env(true), [spot("a")], { endpoint: "/ads", userKey: true }, []).user?.key).toMatch(/.{8,}/);
  });
});

describe("readResponse", () => {
  it("takes a list of ads or an object keyed by spot", () => {
    expect(readResponse({ ads: [{ spot: "a", type: "image", src: "x.png" }] })).toHaveLength(1);
    expect(readResponse({ ads: { a: { type: "html", html: "<b>hi</b>" }, b: null } })).toEqual([{ spot: "a", type: "html", html: "<b>hi</b>" }]);
    expect(readResponse(null)).toEqual([]);
    expect(readResponse({ ads: [{ type: "image" }] })).toEqual([]);
  });
});

describe("server", () => {
  it("asks for every spot that comes near together in one request", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ads: [] }), { status: 200 }));
    const provider = server({ endpoint: "https://ads.example.com/decide" });
    const current = env();
    const done = { filled: vi.fn(), empty: vi.fn(), lost: vi.fn() };

    provider.pageStart?.(current);
    provider.render(document.createElement("div"), spot("a"), done, current);
    provider.render(document.createElement("div"), spot("b"), done, current);
    await flush();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)).spots).toHaveLength(2);
    expect(done.empty).toHaveBeenCalledTimes(2);
  });

  it("draws the ad the server sends for a spot", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ads: [{ spot: "a", type: "html", html: "<p>Sale</p>", height: 90 }] }), { status: 200 }));

    const provider = server({ endpoint: "/ads" });
    const container = document.createElement("div");
    const done = { filled: vi.fn(), empty: vi.fn(), lost: vi.fn() };

    provider.render(container, spot("a"), done, env());
    await flush();

    expect(container.querySelector("iframe")?.getAttribute("sandbox")).toContain("allow-scripts");
    expect(container.querySelector("iframe")?.getAttribute("sandbox")).not.toContain("allow-same-origin");
    expect(done.empty).not.toHaveBeenCalled();
  });

  it("lets mapRequest and mapResponse speak another server's format", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ decisions: { a: null } }), { status: 200 }));
    const mapResponse = vi.fn(() => []);
    const provider = server({
      endpoint: "/ads",
      mapRequest: (request) => ({ url: "https://other.example/api", init: { method: "POST", body: JSON.stringify({ placements: request.spots.map((s) => s.id) }) } }),
      mapResponse
    });

    provider.render(document.createElement("div"), spot("a"), { filled: vi.fn(), empty: vi.fn(), lost: vi.fn() }, env());
    await flush();

    expect(fetchMock.mock.calls[0]?.[0]).toBe("https://other.example/api");
    expect(mapResponse).toHaveBeenCalledWith({ decisions: { a: null } }, expect.objectContaining({ site: "example.com" }));
  });

  it("gives up on a slow server and leaves the spot to its next source", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((_, init) => new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))));

    const provider = server({ endpoint: "/ads", timeoutMs: 10 });
    const done = { filled: vi.fn(), empty: vi.fn(), lost: vi.fn() };

    provider.render(document.createElement("div"), spot("a"), done, env());
    await flush();
    await flush();

    expect(done.empty).toHaveBeenCalledOnce();
  });
});
