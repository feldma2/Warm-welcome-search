import { describe, expect, it } from "vitest";

import { parseGuestList } from "@/lib/guest-list";

describe("parseGuestList", () => {
  it("reads a CSV whose headers are first name, last name", () => {
    const result = parseGuestList("First Name,Last Name\nAda,Lovelace\nGrace,Hopper");
    expect(result.hasHeader).toBe(true);
    expect(result.guests).toEqual([
      { firstName: "Ada", lastName: "Lovelace" },
      { firstName: "Grace", lastName: "Hopper" },
    ]);
  });

  it("reads a CSV whose headers are last name, first name", () => {
    const result = parseGuestList("Last Name,First Name\nLovelace,Ada\n\"Hopper\",\"Grace\"");
    expect(result.guests).toEqual([
      { firstName: "Ada", lastName: "Lovelace" },
      { firstName: "Grace", lastName: "Hopper" },
    ]);
  });

  it("reads pasted names with the first name first", () => {
    const result = parseGuestList("Ada Lovelace\nMary Ann Evans", "first-last");
    expect(result.hasHeader).toBe(false);
    expect(result.guests).toEqual([
      { firstName: "Ada", lastName: "Lovelace" },
      { firstName: "Mary Ann", lastName: "Evans" },
    ]);
  });

  it("reads pasted names with the last name first", () => {
    const result = parseGuestList("Lovelace, Ada\nHopper\tGrace", "last-first");
    expect(result.guests).toEqual([
      { firstName: "Ada", lastName: "Lovelace" },
      { firstName: "Grace", lastName: "Hopper" },
    ]);
  });

  it("skips blank lines and repeated people", () => {
    const result = parseGuestList("Ada Lovelace\n\nada lovelace\n");
    expect(result.guests).toEqual([{ firstName: "Ada", lastName: "Lovelace" }]);
  });
});
