export type NameOrder = "first-last" | "last-first";

export interface Guest {
  firstName: string;
  lastName: string;
}

export interface ParsedGuestList {
  guests: Guest[];
  /** True when the first row named its columns, so the order was read from it. */
  hasHeader: boolean;
}

const FIRST_HEADERS = new Set(["firstname", "first", "givenname", "forename"]);
const LAST_HEADERS = new Set(["lastname", "last", "surname", "familyname"]);
const FULL_HEADERS = new Set(["name", "fullname", "guest", "guestname"]);

function detectDelimiter(line: string): string | null {
  if (line.includes("\t")) return "\t";
  if (line.includes(",")) return ",";
  if (line.includes(";")) return ";";
  return null;
}

function splitRow(line: string, delimiter: string | null): string[] {
  if (delimiter === null) return [line.trim()];
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line.charAt(i);
    if (quoted) {
      if (ch === '"' && line.charAt(i + 1) === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function splitFullName(full: string, order: NameOrder): Guest {
  const name = full.trim();
  if (name.includes(",")) {
    const comma = name.indexOf(",");
    return { lastName: name.slice(0, comma).trim(), firstName: name.slice(comma + 1).trim() };
  }
  const words = name.split(/\s+/).filter(Boolean);
  if (words.length <= 1) return { firstName: name, lastName: "" };
  if (order === "last-first") {
    return { lastName: words[0] ?? "", firstName: words.slice(1).join(" ") };
  }
  return { firstName: words.slice(0, -1).join(" "), lastName: words[words.length - 1] ?? "" };
}

/**
 * Reads a pasted list or the text of a CSV file. A header row decides the column
 * order; without one, `order` says which name comes first.
 */
export function parseGuestList(text: string, order: NameOrder = "first-last"): ParsedGuestList {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const firstLine = lines[0];
  if (firstLine === undefined) return { guests: [], hasHeader: false };

  const delimiter = detectDelimiter(firstLine);
  const headerCells = splitRow(firstLine, delimiter).map((cell) =>
    cell.toLowerCase().replace(/[^a-z]/g, ""),
  );
  const firstIdx = headerCells.findIndex((cell) => FIRST_HEADERS.has(cell));
  const lastIdx = headerCells.findIndex((cell) => LAST_HEADERS.has(cell));
  const fullIdx = headerCells.findIndex((cell) => FULL_HEADERS.has(cell));
  const hasHeader = firstIdx !== -1 || lastIdx !== -1 || fullIdx !== -1;

  const guests: Guest[] = [];
  const seen = new Set<string>();
  for (const line of hasHeader ? lines.slice(1) : lines) {
    let guest: Guest;
    if (hasHeader) {
      const cells = splitRow(line, delimiter);
      if (firstIdx !== -1 || lastIdx !== -1) {
        guest = { firstName: cells[firstIdx] ?? "", lastName: cells[lastIdx] ?? "" };
      } else {
        guest = splitFullName(cells[fullIdx] ?? "", order);
      }
    } else {
      const cells = splitRow(line, detectDelimiter(line)).filter((cell) => cell.length > 0);
      const a = cells[0] ?? "";
      const b = cells[1];
      if (b === undefined) guest = splitFullName(a, order);
      else if (order === "last-first") guest = { lastName: a, firstName: b };
      else guest = { firstName: a, lastName: b };
    }
    if (guest.firstName === "" && guest.lastName === "") continue;
    const key = `${guest.firstName}|${guest.lastName}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    guests.push(guest);
  }
  return { guests, hasHeader };
}
