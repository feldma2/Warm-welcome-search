import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

interface Connection {
  fullName: string;
  firstName: string;
  lastName: string;
  profileUrl: string;
  source: "linkedin" | "facebook";
}

interface ConnectionUtils {
  detectSource(url: string): "linkedin" | "facebook" | null;
  extractConnections(doc: Document, source: "linkedin" | "facebook", pageUrl: string): Connection[];
  mergeConnections(...lists: Connection[][]): Connection[];
  connectionsToCsv(connections: Connection[]): string;
}

const sandbox = { self: {} as { WarmIntrosConnectionUtils?: ConnectionUtils }, URL };
vm.runInNewContext(
  readFileSync(resolve(process.cwd(), "extension/connection-utils.js"), "utf8"),
  sandbox,
);
const utils = sandbox.self.WarmIntrosConnectionUtils;
if (!utils) throw new Error("Connection utilities did not initialize");

describe("connection companion utilities", () => {
  it("reads a LinkedIn connection name and removes tracking from the profile URL", () => {
    document.body.innerHTML = `
      <main>
        <a href="https://www.linkedin.com/in/ada-lovelace?miniProfileUrn=private">
          <span class="mn-connection-card__name">Ada Lovelace</span>
        </a>
      </main>`;

    const result = utils.extractConnections(
      document,
      "linkedin",
      "https://www.linkedin.com/mynetwork/invite-connect/connections/",
    );

    expect(result).toEqual([
      {
        fullName: "Ada Lovelace",
        firstName: "Ada",
        lastName: "Lovelace",
        profileUrl: "https://www.linkedin.com/in/ada-lovelace",
        source: "linkedin",
      },
    ]);
  });

  it("reads Facebook friend links but excludes navigation links", () => {
    document.body.innerHTML = `
      <div role="main">
        <a href="/ada.lovelace?ref=friends"><span dir="auto">Ada Lovelace</span></a>
        <a href="/profile.php?id=123&amp;ref=friends"><span dir="auto">Grace Hopper</span></a>
        <a href="/friends/requests"><span dir="auto">Friends</span></a>
      </div>`;

    const result = utils.extractConnections(
      document,
      "facebook",
      "https://www.facebook.com/me/friends",
    );

    expect(result.map((person) => person.profileUrl)).toEqual([
      "https://www.facebook.com/ada.lovelace",
      "https://www.facebook.com/profile.php?id=123",
    ]);
  });

  it("keeps only one copy of a repeated profile", () => {
    const person: Connection = {
      fullName: "Ada Lovelace",
      firstName: "Ada",
      lastName: "Lovelace",
      profileUrl: "https://www.linkedin.com/in/ada-lovelace",
      source: "linkedin",
    };

    expect(utils.mergeConnections([person], [person])).toEqual([person]);
  });

  it("exports CSV with the guest importer's headers and escaped quotes", () => {
    const csv = utils.connectionsToCsv([
      {
        fullName: 'Ada "The Countess" Lovelace',
        firstName: 'Ada "The Countess"',
        lastName: "Lovelace",
        profileUrl: "https://www.linkedin.com/in/ada-lovelace",
        source: "linkedin",
      },
    ]);

    expect(csv).toContain("First Name,Last Name,Full Name,Profile URL,Source");
    expect(csv).toContain(
      '"Ada ""The Countess""",Lovelace,"Ada ""The Countess"" Lovelace",https://www.linkedin.com/in/ada-lovelace,LinkedIn',
    );
  });

  it("only enables capture on supported own-connection pages", () => {
    expect(utils.detectSource("https://www.linkedin.com/mynetwork/invite-connect/connections/")).toBe(
      "linkedin",
    );
    expect(utils.detectSource("https://www.facebook.com/me/friends")).toBe("facebook");
    expect(utils.detectSource("https://www.linkedin.com/feed/")).toBeNull();
    expect(utils.detectSource("https://example.com/friends")).toBeNull();
  });
});
