import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

type PageResult = { state: string; items: unknown[] };
type Result = { status: string; relationship?: string; needsReview?: boolean; fullName?: string; profileUrl?: string };
type Guest = { firstName: string; lastName: string; linkedin?: Result | null; facebook?: Result | null };

function setup(guests: Guest[], read: () => Promise<PageResult> = async () => ({ state: "empty", items: [] })) {
  document.documentElement.innerHTML = readFileSync(resolve("extension/lookup.html"), "utf8");
  let updated: ((id: number, info: { status: string }) => void) | undefined;
  let clock = 0;
  const urls: string[] = [];
  const stored = { lookupGuests: guests, connections: [] };
  const save = vi.fn(async (value: { lookupGuests: Guest[] }) => {
    stored.lookupGuests = structuredClone(value.lookupGuests);
  });
  const chrome = {
    storage: { local: { get: async () => structuredClone(stored), set: save } },
    tabs: {
      get: async () => ({ status: "complete", windowId: 1 }),
      getCurrent: async () => ({ windowId: 1 }),
      update: async (_id: number, options: { url: string }) => {
        urls.push(options.url);
        updated?.(1, { status: "complete" });
      },
      onUpdated: {
        addListener: (fn: typeof updated) => { updated = fn; },
        removeListener: () => { updated = undefined; },
      },
      onRemoved: { addListener: () => {} },
    },
    windows: {
      create: async (options: { url: string }) => {
        urls.push(options.url);
        return { tabs: [{ id: 1 }] };
      },
      update: async () => {},
    },
    scripting: { executeScript: async (options: { files?: string[] }) => options.files ? [] : [{ result: await read() }] },
  };
  const scope = { document, window: {}, self: {}, chrome, URL, Blob, setTimeout, clearTimeout, Date: { now: () => (clock += 10000) } };
  scope.self = scope.window;
  const context = vm.createContext(scope);
  for (const file of ["connection-utils.js", "search-utils.js", "guest-list.js", "lookup.js"]) {
    vm.runInContext(readFileSync(resolve("extension", file), "utf8"), context);
  }
  return { urls, stored, save };
}

function button(id: string) {
  const node = document.getElementById(id);
  if (!(node instanceof HTMLButtonElement)) throw new Error(`Missing button ${id}`);
  return node;
}

const guests: Guest[] = [
  { firstName: "Ada", lastName: "Lovelace", linkedin: null, facebook: null },
  { firstName: "Grace", lastName: "Hopper", linkedin: null, facebook: null },
];
const status = () => document.getElementById("status")?.textContent;

beforeEach(() => { document.body.innerHTML = ""; });

describe("whole-list guest lookup", () => {
  it("shows every guest by default and filters to direct connections when the box is turned on", async () => {
    setup([
      { ...guests[0]!, linkedin: { status: "found", relationship: "first", fullName: "Ada Lovelace", profileUrl: "https://www.linkedin.com/in/ada" } },
      { ...guests[1]!, facebook: { status: "found", relationship: "second", fullName: "Grace Hopper", profileUrl: "https://www.facebook.com/grace" } },
    ]);
    await vi.waitFor(() => expect(document.getElementById("direct-summary")?.textContent).toContain("1 direct connection out of 2 guests"));
    const filter = document.getElementById("direct-only") as HTMLInputElement;
    expect(filter.checked).toBe(false);
    expect(document.getElementById("rows")?.textContent).toContain("Ada Lovelace");
    expect(document.getElementById("rows")?.textContent).toContain("Grace Hopper");
    expect(button("export").textContent).toBe("Download results");
    filter.click();
    expect(document.getElementById("rows")?.textContent).toContain("Ada Lovelace");
    expect(document.getElementById("rows")?.textContent).not.toContain("Grace Hopper");
    expect(document.getElementById("direct-summary")?.textContent).toContain("1 direct connection out of 2 guests");
    expect(button("export").textContent).toBe("Download direct connections");
  });

  it("checks every guest on both sites in sequence from a single click", async () => {
    const { urls, stored } = setup(guests);
    await vi.waitFor(() => expect(button("all").disabled).toBe(false));
    button("all").click();
    await vi.waitFor(() => expect(status()).toContain("All guests checked."));
    expect(urls.map((url) => new URL(url).hostname)).toEqual([
      "www.linkedin.com", "www.facebook.com", "www.linkedin.com", "www.facebook.com",
    ]);
    expect(urls.map((url) => new URL(url).searchParams.get("keywords") || new URL(url).searchParams.get("q"))).toEqual([
      "Ada Lovelace", "Ada Lovelace", "Grace Hopper", "Grace Hopper",
    ]);
    expect(stored.lookupGuests.every((guest) => guest.linkedin?.status === "none" && guest.facebook?.status === "none")).toBe(true);
    await vi.waitFor(() => expect(button("stop").hidden).toBe(true));
  });

  it("stops after the current search and resumes without repeating completed searches", async () => {
    let finish: ((result: PageResult) => void) | undefined;
    let reads = 0;
    const { urls } = setup(guests, () => {
      reads += 1;
      return reads === 1 ? new Promise((resolve) => { finish = resolve; }) : Promise.resolve({ state: "empty", items: [] });
    });
    await vi.waitFor(() => expect(button("all").disabled).toBe(false));
    button("all").click();
    await vi.waitFor(() => expect(finish).toBeDefined());
    expect(button("all").disabled).toBe(true);
    expect((document.getElementById("use-facebook") as HTMLInputElement).disabled).toBe(true);
    button("stop").click();
    finish?.({ state: "empty", items: [] });
    await vi.waitFor(() => expect(status()).toContain("Checking stopped."));
    expect(urls).toHaveLength(1);
    await vi.waitFor(() => expect(button("all").disabled).toBe(false));
    button("all").click();
    await vi.waitFor(() => expect(status()).toContain("All guests checked."));
    expect(urls).toHaveLength(4);
  });

  it("pauses the whole list when a site requires sign-in", async () => {
    const { urls, stored } = setup(guests, async () => ({ state: "signed-out", items: [] }));
    await vi.waitFor(() => expect(button("all").disabled).toBe(false));
    button("all").click();
    await vi.waitFor(() => expect(status()).toContain("Checking paused."));
    expect(status()).toContain("Sign in to LinkedIn");
    expect(urls).toHaveLength(1);
    expect(stored.lookupGuests[0]?.linkedin?.status).toBe("error");
    expect(stored.lookupGuests[1]?.linkedin).toBeNull();
  });

  it("uses only selected sites and skips guests whose selected checks are complete", async () => {
    const { urls } = setup([{ ...guests[0]!, linkedin: { status: "none" } }, guests[1]!]);
    await vi.waitFor(() => expect(button("all").disabled).toBe(false));
    const facebook = document.getElementById("use-facebook") as HTMLInputElement;
    facebook.checked = false;
    facebook.dispatchEvent(new Event("change"));
    button("all").click();
    await vi.waitFor(() => expect(status()).toContain("All guests checked."));
    expect(urls).toHaveLength(1);
    expect(new URL(urls[0]!).searchParams.get("keywords")).toBe("Grace Hopper");
  });
});