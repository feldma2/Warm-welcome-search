(function (root) {
  "use strict";

  const FACEBOOK_RESERVED_PATHS = new Set([
    "bookmarks",
    "events",
    "friends",
    "gaming",
    "groups",
    "help",
    "login",
    "marketplace",
    "me",
    "messages",
    "notifications",
    "pages",
    "policies",
    "recover",
    "settings",
    "watch",
  ]);

  function cleanName(value) {
    let name = String(value || "").replace(/\s+/g, " ").trim();
    name = name.replace(/\s*[•·|]\s*(?:1st|2nd|3rd).*$/i, "").trim();
    name = name.replace(/\s+(?:1st|2nd|3rd)(?:\s+connection)?$/i, "").trim();
    if (name.length < 2 || name.length > 100 || name.split(" ").length > 8) return "";
    if (!/[\p{L}]/u.test(name) || /https?:\/\//i.test(name)) return "";
    if (
      /^(?:add friend|connect|connection|connections|follow|friend|friends|linkedin member|message|more|mutual friends|pending|remove|view profile)$/i.test(
        name,
      )
    ) {
      return "";
    }
    return name;
  }

  function splitFullName(fullName) {
    const words = cleanName(fullName).split(" ").filter(Boolean);
    if (words.length <= 1) return { firstName: words[0] || "", lastName: "" };
    return {
      firstName: words.slice(0, -1).join(" "),
      lastName: words[words.length - 1] || "",
    };
  }

  function detectSource(pageUrl) {
    try {
      const url = new URL(pageUrl);
      const host = url.hostname.toLowerCase();
      if ((host === "linkedin.com" || host.endsWith(".linkedin.com")) && url.pathname.startsWith("/mynetwork/")) {
        return "linkedin";
      }
      if ((host === "facebook.com" || host.endsWith(".facebook.com")) && /\/friends(?:_|\/|$)/.test(url.pathname)) {
        return "facebook";
      }
    } catch {
      // An unsupported or unavailable tab URL simply has no capture source.
    }
    return null;
  }

  function normalizeProfileUrl(rawUrl, pageUrl, source) {
    try {
      const url = new URL(rawUrl, pageUrl);
      const host = url.hostname.toLowerCase();
      if (source === "linkedin") {
        if (host !== "linkedin.com" && !host.endsWith(".linkedin.com")) return "";
        const match = url.pathname.match(/^\/in\/([^/]+)/);
        if (!match || !match[1]) return "";
        return `https://www.linkedin.com/in/${match[1]}`;
      }

      if (host !== "facebook.com" && !host.endsWith(".facebook.com")) return "";
      if (url.pathname === "/profile.php") {
        const id = url.searchParams.get("id");
        return id ? `https://www.facebook.com/profile.php?id=${encodeURIComponent(id)}` : "";
      }
      const parts = url.pathname.split("/").filter(Boolean);
      const first = parts[0] || "";
      if (!first || FACEBOOK_RESERVED_PATHS.has(first.toLowerCase())) return "";
      if (first === "people" && parts.length >= 3) {
        return `https://www.facebook.com/people/${parts[1]}/${parts[2]}`;
      }
      if (parts.length !== 1) return "";
      return `https://www.facebook.com/${first}`;
    } catch {
      return "";
    }
  }

  function readName(anchor, source) {
    const selectors =
      source === "linkedin"
        ? [
            ".mn-connection-card__name",
            "[data-anonymize='person-name']",
            ".artdeco-entity-lockup__title",
            "span[aria-hidden='true']",
          ]
        : ["span[dir='auto']", "strong", "span"];

    const candidates = selectors.map((selector) => {
      const element = anchor.querySelector(selector);
      return element ? element.textContent : "";
    });
    candidates.push(anchor.textContent || "");

    const ariaLabel = anchor.getAttribute("aria-label") || "";
    candidates.push(
      ariaLabel
        .replace(/^View\s+/i, "")
        .replace(/(?:'s|’s)\s+profile.*$/i, "")
        .replace(/\s+profile.*$/i, ""),
    );

    for (const candidate of candidates) {
      const name = cleanName(candidate);
      if (name) return name;
    }
    return "";
  }

  function mergeConnections(...lists) {
    const people = new Map();
    for (const list of lists) {
      for (const person of list) {
        const fullName = cleanName(person.fullName);
        if (!fullName || (person.source !== "linkedin" && person.source !== "facebook")) continue;
        const key = `${person.source}|${(person.profileUrl || fullName).toLowerCase()}`;
        const names = splitFullName(fullName);
        people.set(key, {
          fullName,
          firstName: names.firstName,
          lastName: names.lastName,
          profileUrl: person.profileUrl || "",
          source: person.source,
        });
      }
    }
    return Array.from(people.values());
  }

  function extractConnections(doc, source, pageUrl) {
    const main = doc.querySelector("main, [role='main']");
    if (!main) return [];
    const anchors = main.querySelectorAll(source === "linkedin" ? "a[href*='/in/']" : "a[href]");
    const found = [];

    for (const anchor of anchors) {
      const profileUrl = normalizeProfileUrl(anchor.getAttribute("href") || "", pageUrl, source);
      if (!profileUrl) continue;
      const fullName = readName(anchor, source);
      if (!fullName) continue;
      found.push({ fullName, profileUrl, source });
    }
    return mergeConnections(found);
  }

  function csvCell(value) {
    const text = String(value || "");
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function connectionsToCsv(connections) {
    const rows = [
      ["First Name", "Last Name", "Full Name", "Profile URL", "Source"],
      ...connections.map((person) => [
        person.firstName,
        person.lastName,
        person.fullName,
        person.profileUrl,
        person.source === "linkedin" ? "LinkedIn" : "Facebook",
      ]),
    ];
    return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  }

  root.WarmIntrosConnectionUtils = Object.freeze({
    cleanName,
    connectionsToCsv,
    detectSource,
    extractConnections,
    mergeConnections,
    normalizeProfileUrl,
    splitFullName,
  });
})(typeof self !== "undefined" ? self : globalThis);
