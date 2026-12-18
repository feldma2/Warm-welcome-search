import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

type Source = "linkedin" | "facebook";

interface Candidate {
  fullName: string;
  profileUrl: string;
  relationship: "first" | "second" | "third" | "unknown" | "none";
  mutualNames: string[];
  mutualOthers: number;
  mutualUrl: string;
}

interface GuestName {
  firstName: string;
  lastName: string;
}

interface SearchUtils {
  directGuests(guests: unknown[]): unknown[];
  directSummary(guests: unknown[]): { total: number; linkedin: number; facebook: number; review: number };
  buildSearchUrl(source: Source, guest: GuestName): string;
  nameMatch(guest: GuestName, name: string): "exact" | "close" | "none";
  parseMutualText(text: string): { names: string[]; others: number };
  pickBest(
    guest: GuestName,
    candidates: Candidate[],
  ): { index: number; needsReview: boolean; matches: number[] };
  readSearchResults(doc: Document, source: Source, pageUrl: string): Candidate[];
  readPeopleList(doc: Document, source: Source, pageUrl: string, owner: string): string[];
  resultsToCsv(guests: unknown[]): string;
}

const sandbox = { self: {} as { WarmIntrosSearchUtils?: SearchUtils }, URL };
for (const file of ["connection-utils.js", "search-utils.js"]) {
  vm.runInNewContext(readFileSync(resolve(process.cwd(), "extension", file), "utf8"), sandbox);
}
const utils = sandbox.self.WarmIntrosSearchUtils;
if (!utils) throw new Error("Search utilities did not initialize");

const ada: GuestName = { firstName: "Ada", lastName: "Lovelace" };
const LINKEDIN_SEARCH = "https://www.linkedin.com/search/results/people/?keywords=Ada%20Lovelace";
const FACEBOOK_SEARCH = "https://www.facebook.com/search/people/?q=Ada%20Lovelace";

function person(fullName: string, relationship: Candidate["relationship"]): Candidate {
  return {
    fullName,
    profileUrl: `https://www.linkedin.com/in/${fullName.toLowerCase().replace(/\W+/g, "-")}-${relationship}`,
    relationship,
    mutualNames: [],
    mutualOthers: 0,
    mutualUrl: "",
  };
}

describe("guest lookup search utilities", () => {
  it("counts direct guests once across both sites and excludes second-level and uncertain matches", () => {
    const first = { status: "found", relationship: "first" };
    const second = { status: "found", relationship: "second" };
    const guests = [
      { ...ada, linkedin: first, facebook: first },
      { firstName: "Grace", lastName: "Hopper", facebook: first },
      { firstName: "Alan", lastName: "Turing", linkedin: second, facebook: second },
      { firstName: "Chris", lastName: "Wren", linkedin: { ...first, needsReview: true } },
      { firstName: "Pending", lastName: "Guest", linkedin: null },
      { firstName: "Failed", lastName: "Guest", linkedin: { status: "error", relationship: "first" } },
    ];
    expect(utils.directSummary(guests)).toEqual({ total: 2, linkedin: 1, facebook: 2, review: 1 });
    expect(utils.directGuests(guests)).toEqual(guests.slice(0, 2));
    const csv = utils.resultsToCsv(utils.directGuests(guests));
    expect(csv).toContain("Ada,Lovelace");
    expect(csv).toContain("Grace,Hopper");
    expect(csv).not.toContain("Alan,Turing");
    expect(csv).not.toContain("Chris,Wren");
  });

  it("includes a direct match after confirmation and handles empty lists", () => {
    const guest = { ...ada, linkedin: { status: "found", relationship: "first", needsReview: true } };
    expect(utils.directSummary([guest]).total).toBe(0);
    guest.linkedin.needsReview = false;
    expect(utils.directSummary([guest]).total).toBe(1);
    expect(utils.directSummary([])).toEqual({ total: 0, linkedin: 0, facebook: 0, review: 0 });
  });

  it("reads a LinkedIn 2nd connection with the people both know", () => {
    document.body.innerHTML = `
      <main><ul>
        <li>
          <a href="/in/ada-lovelace?miniProfileUrn=x"><img alt="" /></a>
          <a href="/in/ada-lovelace?miniProfileUrn=x"><span aria-hidden="true">Ada Lovelace</span><span>View Ada Lovelace’s profile</span></a>
          <span>• 2nd</span><span>2nd degree connection</span>
          <div>Mathematician</div>
          <p><a href="/search/results/people/?connectionOf=%5B%22abc%22%5D"><strong>Grace Hopper</strong>, <strong>Alan Turing</strong>, and 3 other mutual connections</a></p>
        </li>
        <li>
          <a href="/in/ada-l"><span aria-hidden="true">Ada Lovelace</span></a><span>• 1st</span>
        </li>
      </ul></main>`;

    const result = utils.readSearchResults(document, "linkedin", LINKEDIN_SEARCH);

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      fullName: "Ada Lovelace",
      profileUrl: "https://www.linkedin.com/in/ada-lovelace",
      relationship: "second",
      mutualNames: ["Grace Hopper", "Alan Turing"],
      mutualOthers: 3,
    });
    expect(result[0]?.mutualUrl).toContain("connectionOf");
    expect(result[1]).toMatchObject({ relationship: "first", mutualNames: [], mutualOthers: 0 });
  });

  it("tells Facebook friends, friends of friends and strangers apart", () => {
    document.body.innerHTML = `
      <div role="main"><div role="feed">
        <div role="article"><a href="/ada.lovelace?__cft__=1"><span>Ada Lovelace</span></a><span>Friend</span><span>London</span><div role="button">Message</div></div>
        <div role="article"><a href="/profile.php?id=42&amp;__cft__=1"><span>Ada Lovelace</span></a><span>12 mutual friends</span><div role="button" aria-label="Add friend">Add friend</div></div>
        <div role="article"><a href="/ada.three"><span>Ada Lovelace</span></a><span>Paris</span><div role="button">Add friend</div></div>
      </div></div>`;

    const result = utils.readSearchResults(document, "facebook", FACEBOOK_SEARCH);

    expect(result.map((item) => item.relationship)).toEqual(["first", "second", "none"]);
    expect(result[1]).toMatchObject({
      mutualOthers: 12,
      mutualUrl: "https://www.facebook.com/profile.php?id=42&sk=friends_mutual",
    });
  });

  it("reads names and counts from mutual-contact wording", () => {
    expect(utils.parseMutualText("Grace Hopper, Alan Turing, and 12 other mutual connections")).toEqual({
      names: ["Grace Hopper", "Alan Turing"],
      others: 12,
    });
    expect(utils.parseMutualText("Grace Hopper and Alan Turing are mutual connections")).toEqual({
      names: ["Grace Hopper", "Alan Turing"],
      others: 0,
    });
    expect(utils.parseMutualText("Grace Hopper is a mutual connection")).toEqual({
      names: ["Grace Hopper"],
      others: 0,
    });
    expect(utils.parseMutualText("5 mutual friends")).toEqual({ names: [], others: 5 });
    expect(utils.parseMutualText("Lives in London")).toEqual({ names: [], others: 0 });
  });

  it("matches names regardless of accents, case and middle names", () => {
    expect(utils.nameMatch({ firstName: "José", lastName: "García" }, "jose GARCIA")).toBe("exact");
    expect(utils.nameMatch(ada, "Ada King Lovelace")).toBe("exact");
    expect(utils.nameMatch({ firstName: "Chris", lastName: "Wren" }, "Christopher Wren")).toBe("close");
    expect(utils.nameMatch(ada, "Grace Hopper")).toBe("none");
  });

  it("prefers the closest connection and asks for review when unsure", () => {
    const clear = utils.pickBest(ada, [
      person("Grace Hopper", "first"),
      person("Ada Lovelace", "second"),
      person("Ada Lovelace", "first"),
    ]);
    expect(clear).toMatchObject({ index: 2, needsReview: false });

    const tied = utils.pickBest(ada, [person("Ada Lovelace", "second"), person("Ada Lovelace", "second")]);
    expect(tied).toMatchObject({ index: 0, needsReview: true });

    expect(utils.pickBest(ada, [person("Grace Hopper", "first")]).index).toBe(-1);
  });

  it("lists the people both know without the profile owner", () => {
    document.body.innerHTML = `
      <div role="main">
        <a href="/ada.lovelace"><span dir="auto">Ada Lovelace</span></a>
        <a href="/grace.hopper"><span dir="auto">Grace Hopper</span></a>
        <a href="/alan.turing"><span dir="auto">Alan Turing</span></a>
      </div>`;

    const names = utils.readPeopleList(
      document,
      "facebook",
      "https://www.facebook.com/ada.lovelace/friends_mutual",
      "https://www.facebook.com/ada.lovelace",
    );

    expect(names).toEqual(["Grace Hopper", "Alan Turing"]);
  });

  it("limits LinkedIn searches to 1st and 2nd connections", () => {
    const url = new URL(utils.buildSearchUrl("linkedin", ada));
    expect(url.searchParams.get("keywords")).toBe("Ada Lovelace");
    expect(url.searchParams.get("network")).toBe('["F","S"]');
    expect(new URL(utils.buildSearchUrl("facebook", ada)).searchParams.get("q")).toBe("Ada Lovelace");
  });

  it("exports one results row per guest", () => {
    const csv = utils.resultsToCsv([
      {
        ...ada,
        linkedin: {
          status: "found",
          fullName: "Ada Lovelace",
          profileUrl: "https://www.linkedin.com/in/ada-lovelace",
          relationship: "second",
          mutualNames: ["Grace Hopper", "Alan Turing"],
          mutualOthers: 3,
        },
        facebook: { status: "none" },
      },
    ]);

    expect(csv).toContain(
      'Ada,Lovelace,2nd connection,Ada Lovelace,https://www.linkedin.com/in/ada-lovelace,"Grace Hopper, Alan Turing + 3 more",No match found,,,',
    );
  });
});
