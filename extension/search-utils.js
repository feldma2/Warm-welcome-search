(function (root) {
  "use strict";

  const base = root.WarmIntrosConnectionUtils;
  const SHOW_TEXT = 4;
  const RANK = { first: 0, second: 1, third: 2, unknown: 3, none: 3 };

  function normalize(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  }

  function guestName(guest) {
    return `${guest.firstName || ""} ${guest.lastName || ""}`.replace(/\s+/g, " ").trim();
  }

  /** "exact" when every guest name word is in the found name, "close" for a shortened first name. */
  function nameMatch(guest, candidateName) {
    const found = normalize(candidateName).split(" ").filter(Boolean);
    const first = normalize(guest.firstName).split(" ").filter(Boolean);
    const last = normalize(guest.lastName).split(" ").filter(Boolean);
    const wanted = first.concat(last);
    if (wanted.length === 0 || found.length === 0) return "none";
    if (wanted.every((word) => found.includes(word))) return "exact";
    const firstWord = first[0] || "";
    const lastMatches = last.length > 0 && last.every((word) => found.includes(word));
    if (
      lastMatches &&
      firstWord &&
      found.some((word) => !last.includes(word) && (word.startsWith(firstWord) || firstWord.startsWith(word)))
    ) {
      return "close";
    }
    return "none";
  }

  function buildSearchUrl(source, guest) {
    const name = encodeURIComponent(guestName(guest));
    if (source === "linkedin") {
      // F and S limit results to 1st- and 2nd-degree connections.
      const network = encodeURIComponent('["F","S"]');
      return `https://www.linkedin.com/search/results/people/?keywords=${name}&network=${network}&origin=FACETED_SEARCH`;
    }
    return `https://www.facebook.com/search/people/?q=${name}`;
  }

  /** Reads "Ann Lee, Bo Chan, and 3 other mutual connections" or "12 mutual friends". */
  function parseMutualText(text) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!/mutual (?:connections?|friends?)/i.test(clean)) return { names: [], others: 0 };
    let head = clean.replace(/\s*(?:is an?|is|are)?\s*mutual (?:connections?|friends?).*$/i, "").trim();
    let others = 0;
    const countOnly = head.match(/^(\d[\d,]*)$/);
    if (countOnly) return { names: [], others: Number(countOnly[1].replace(/,/g, "")) };
    const tail = head.match(/(?:\s*,)?\s*(?:and\s+)?(\d[\d,]*)\s+others?$/i);
    if (tail) {
      others = Number(tail[1].replace(/,/g, ""));
      head = head.slice(0, tail.index).trim();
    }
    const names = head
      .split(/\s*,\s*(?:and\s+)?|\s+and\s+/i)
      .map((part) => base.cleanName(part))
      .filter(Boolean);
    return { names, others };
  }

  function textParts(element) {
    const doc = element.ownerDocument;
    const walker = doc.createTreeWalker(element, SHOW_TEXT);
    const parts = [];
    let node = walker.nextNode();
    while (node) {
      const part = (node.nodeValue || "").replace(/\s+/g, " ").trim();
      if (part) parts.push(part);
      node = walker.nextNode();
    }
    return parts;
  }

  function spacedText(element) {
    return textParts(element).join(" ");
  }

  function readName(anchor) {
    for (const part of textParts(anchor)) {
      const name = base.cleanName(part);
      if (name) return name;
    }
    const label = (anchor.getAttribute("aria-label") || "")
      .replace(/^View\s+/i, "")
      .replace(/(?:'s|’s)\s+profile.*$/i, "");
    return base.cleanName(label);
  }

  function profileUrlsIn(element, source, pageUrl) {
    const urls = new Set();
    for (const anchor of element.querySelectorAll("a[href]")) {
      const url = base.normalizeProfileUrl(anchor.getAttribute("href") || "", pageUrl, source);
      if (url) urls.add(url);
    }
    return urls.size;
  }

  function containerFor(anchor, main, source, pageUrl) {
    const selector =
      source === "linkedin"
        ? "li, [role='listitem'], [data-chameleon-result-urn], [data-view-name='people-search-result']"
        : "[role='article'], [role='listitem'], li";
    const known = anchor.closest(selector);
    if (known && main.contains(known) && known !== main) return known;
    // Unknown layout: grow the card until it would start including another person.
    let node = anchor;
    for (let step = 0; step < 8; step += 1) {
      const parent = node.parentElement;
      if (!parent || parent === main) break;
      if (profileUrlsIn(parent, source, pageUrl) > Math.max(1, profileUrlsIn(node, source, pageUrl))) break;
      node = parent;
    }
    return node;
  }

  function findMutualBlock(container, nameAnchor) {
    const pattern = /mutual (?:connections?|friends?)/i;
    let best = null;
    for (const element of container.querySelectorAll("*")) {
      const text = element.textContent || "";
      if (pattern.test(text) && (!best || text.length < (best.textContent || "").length)) best = element;
    }
    if (!best) return null;
    while (
      best.parentElement &&
      best.parentElement !== container &&
      !best.parentElement.contains(nameAnchor) &&
      (best.parentElement.textContent || "").length <= 240
    ) {
      best = best.parentElement;
    }
    return best;
  }

  function mutualListUrl(container, profileUrl, source, pageUrl) {
    if (source === "linkedin") {
      for (const anchor of container.querySelectorAll("a[href*='/search/results/people']")) {
        try {
          const url = new URL(anchor.getAttribute("href") || "", pageUrl);
          if (url.hostname.endsWith("linkedin.com")) return url.href;
        } catch {
          // Ignore a malformed link and keep looking.
        }
      }
      return "";
    }
    if (profileUrl.includes("/profile.php?id=")) return `${profileUrl}&sk=friends_mutual`;
    if (profileUrl.includes("/people/")) return "";
    return `${profileUrl}/friends_mutual`;
  }

  function readRelationship(text, source, hasMutuals, container) {
    if (source === "linkedin") {
      const degree = text.match(/(1st|2nd|3rd)/);
      if (!degree) return "unknown";
      return degree[1] === "1st" ? "first" : degree[1] === "2nd" ? "second" : "third";
    }
    const canAdd = /add friend/i.test(text) || container.querySelector("[aria-label*='Add friend' i]") !== null;
    const rest = text.replace(/add friend/gi, " ").replace(/mutual friends?/gi, " ");
    if (!canAdd && /(?:^|[^\p{L}])Friends?(?![\p{L}])/u.test(rest)) return "first";
    return hasMutuals ? "second" : "none";
  }

  /** People shown on a LinkedIn or Facebook people-search page, one per result card. */
  function readSearchResults(doc, source, pageUrl) {
    const main = doc.querySelector("main, [role='main']");
    if (!main) return [];
    const anchors = main.querySelectorAll(source === "linkedin" ? "a[href*='/in/']" : "a[href]");
    const usedCards = new Set();
    const usedUrls = new Set();
    const people = [];

    for (const anchor of anchors) {
      const profileUrl = base.normalizeProfileUrl(anchor.getAttribute("href") || "", pageUrl, source);
      if (!profileUrl || usedUrls.has(profileUrl)) continue;
      const fullName = readName(anchor);
      if (!fullName) continue;
      const card = containerFor(anchor, main, source, pageUrl);
      if (usedCards.has(card)) continue;
      usedCards.add(card);
      usedUrls.add(profileUrl);

      const block = findMutualBlock(card, anchor);
      const mutualText = block ? spacedText(block).replace(/\s+,/g, ",") : "";
      const mutual = parseMutualText(mutualText);
      const hasMutuals = mutual.names.length + mutual.others > 0;
      people.push({
        fullName,
        profileUrl,
        relationship: readRelationship(spacedText(card), source, hasMutuals, card),
        mutualNames: mutual.names,
        mutualOthers: mutual.others,
        mutualUrl: hasMutuals || source === "linkedin" ? mutualListUrl(card, profileUrl, source, pageUrl) : "",
      });
    }
    return people;
  }

  /** Names on a "people you both know" page, leaving out the person the page belongs to. */
  function readPeopleList(doc, source, pageUrl, ownerProfileUrl) {
    const people =
      source === "linkedin"
        ? readSearchResults(doc, source, pageUrl)
        : base.extractConnections(doc, source, pageUrl);
    const names = [];
    for (const person of people) {
      if (person.profileUrl === ownerProfileUrl) continue;
      if (!names.includes(person.fullName)) names.push(person.fullName);
    }
    return names;
  }

  function pageState(doc, pageUrl) {
    if (/\/(?:login|authwall|checkpoint|signup|uas\/login)/i.test(pageUrl)) return "signed-out";
    if (doc.querySelector("input[type='password']")) return "signed-out";
    const main = doc.querySelector("main, [role='main']");
    const text = main ? main.textContent || "" : "";
    if (/no results found|we didn.t find any results|no matching results/i.test(text)) return "empty";
    return "ok";
  }

  /** Chooses the most likely person for a guest; needsReview when the choice is not clear-cut. */
  function pickBest(guest, candidates) {
    const scored = [];
    candidates.forEach((candidate, index) => {
      const match = nameMatch(guest, candidate.fullName);
      if (match === "none") return;
      scored.push({ index, match, rank: RANK[candidate.relationship] ?? 3 });
    });
    scored.sort(
      (a, b) =>
        (a.match === b.match ? 0 : a.match === "exact" ? -1 : 1) || a.rank - b.rank || a.index - b.index,
    );
    const best = scored[0];
    if (!best) return { index: -1, needsReview: false, matches: [] };
    const ties = scored.filter((item) => item.match === best.match && item.rank === best.rank).length;
    return {
      index: best.index,
      needsReview: best.match !== "exact" || ties > 1,
      matches: scored.slice(0, 6).map((item) => item.index),
    };
  }

  function relationshipLabel(source, relationship) {
    if (source === "linkedin") {
      if (relationship === "first") return "1st connection";
      if (relationship === "second") return "2nd connection";
      if (relationship === "third") return "3rd or further";
      return "Found, level not shown";
    }
    if (relationship === "first") return "Friend";
    if (relationship === "second") return "Friend of a friend";
    return "No visible link";
  }

  function mutualSummary(result) {
    const names = result.mutualNames || [];
    const others = result.mutualOthers || 0;
    if (names.length === 0) return others > 0 ? `${others} in common (names not shown)` : "";
    return others > 0 ? `${names.join(", ")} + ${others} more` : names.join(", ");
  }

  function isDirectConnection(result) {
    return Boolean(result && result.status === "found" && result.relationship === "first" && !result.needsReview);
  }

  function directGuests(guests) {
    return guests.filter((guest) => isDirectConnection(guest.linkedin) || isDirectConnection(guest.facebook));
  }

  function directSummary(guests) {
    return {
      total: directGuests(guests).length,
      linkedin: guests.filter((guest) => isDirectConnection(guest.linkedin)).length,
      facebook: guests.filter((guest) => isDirectConnection(guest.facebook)).length,
      review: guests.filter((guest) => [guest.linkedin, guest.facebook].some((result) =>
        result && result.status === "found" && result.relationship === "first" && result.needsReview,
      )).length,
    };
  }

  function csvCell(value) {
    const text = String(value || "");
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function siteCells(source, result) {
    if (!result) return ["Not checked", "", "", ""];
    if (result.status === "none") return ["No match found", "", "", ""];
    if (result.status !== "found") return ["Could not check", "", "", ""];
    return [
      relationshipLabel(source, result.relationship),
      result.fullName,
      result.profileUrl,
      mutualSummary(result),
    ];
  }

  function resultsToCsv(guests) {
    const rows = [
      [
        "First Name",
        "Last Name",
        "LinkedIn Status",
        "LinkedIn Match",
        "LinkedIn Profile",
        "LinkedIn People You Both Know",
        "Facebook Status",
        "Facebook Match",
        "Facebook Profile",
        "Facebook People You Both Know",
      ],
      ...guests.map((guest) => [
        guest.firstName,
        guest.lastName,
        ...siteCells("linkedin", guest.linkedin),
        ...siteCells("facebook", guest.facebook),
      ]),
    ];
    return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
  }

  root.WarmIntrosSearchUtils = Object.freeze({
    isDirectConnection,
    directGuests,
    directSummary,
    buildSearchUrl,
    guestName,
    mutualSummary,
    nameMatch,
    pageState,
    parseMutualText,
    pickBest,
    readPeopleList,
    readSearchResults,
    relationshipLabel,
    resultsToCsv,
  });
})(typeof self !== "undefined" ? self : globalThis);
