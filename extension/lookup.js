(function () {
  "use strict";

  const base = window.WarmIntrosConnectionUtils;
  const search = window.WarmIntrosSearchUtils;
  const guestList = window.WarmIntrosGuestList;
  const SOURCES = ["linkedin", "facebook"];
  const SITE = { linkedin: "LinkedIn", facebook: "Facebook" };
  const PAUSE_MS = 2500;

  const namesInput = document.getElementById("names");
  const orderSelect = document.getElementById("order");
  const addButton = document.getElementById("add");
  const fileInput = document.getElementById("file");
  const nextButton = document.getElementById("next");
  const allButton = document.getElementById("all");
  const stopButton = document.getElementById("stop");
  const exportButton = document.getElementById("export");
  const clearButton = document.getElementById("clear");
  const status = document.getElementById("status");
  const table = document.getElementById("results");
  const rows = document.getElementById("rows");
  const empty = document.getElementById("empty");
  const directOnly = document.getElementById("direct-only");
  const summary = document.getElementById("direct-summary");
  const useSource = {
    linkedin: document.getElementById("use-linkedin"),
    facebook: document.getElementById("use-facebook"),
  };

  let guests = [];
  let connections = [];
  let busy = false;
  let batchRunning = false;
  let stopRequested = false;
  let searchTabId = null;
  let lastSearchAt = 0;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function guestKey(guest) {
    return `${guest.firstName}|${guest.lastName}`.toLowerCase();
  }

  function activeSources() {
    return SOURCES.filter((source) => useSource[source].checked);
  }

  function needsCheck(guest) {
    return activeSources().some((source) => !guest[source] || guest[source].status === "error");
  }

  async function save() {
    await chrome.storage.local.set({ lookupGuests: guests });
  }

  function setStatus(text) {
    status.textContent = text;
  }

  async function addGuests(text) {
    const parsed = guestList.parseGuestList(text, orderSelect.value).guests;
    const known = new Set(guests.map(guestKey));
    let added = 0;
    for (const guest of parsed) {
      if (known.has(guestKey(guest))) continue;
      known.add(guestKey(guest));
      guests.push({ firstName: guest.firstName, lastName: guest.lastName, linkedin: null, facebook: null });
      added += 1;
    }
    await save();
    render();
    setStatus(added === 0 ? "No new names were found to add." : `${added} ${added === 1 ? "guest" : "guests"} added.`);
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function waitForLoad(tabId) {
    return new Promise((resolve) => {
      const timer = setTimeout(done, 25000);
      function done() {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
      function listener(id, info) {
        if (id === tabId && info.status === "complete") done();
      }
      chrome.tabs.onUpdated.addListener(listener);
    });
  }

  /** Shows a page in the companion's own search window and waits for it to load. */
  async function openInSearchWindow(url) {
    const pause = lastSearchAt + PAUSE_MS - Date.now();
    if (pause > 0) await wait(pause);
    lastSearchAt = Date.now();

    if (searchTabId !== null) {
      try {
        const tab = await chrome.tabs.get(searchTabId);
        await chrome.windows.update(tab.windowId, { focused: true });
        const loaded = waitForLoad(searchTabId);
        await chrome.tabs.update(searchTabId, { url, active: true });
        await loaded;
        return searchTabId;
      } catch {
        searchTabId = null;
      }
    }
    const created = await chrome.windows.create({ url, focused: true, width: 1100, height: 900 });
    const tab = created.tabs && created.tabs[0];
    if (!tab || tab.id === undefined) throw new Error("No search window");
    searchTabId = tab.id;
    const current = await chrome.tabs.get(searchTabId);
    if (current.status !== "complete") await waitForLoad(searchTabId);
    return searchTabId;
  }

  // Runs inside the LinkedIn or Facebook page; waits until the list of people stops changing.
  async function pollPage(source, mode, ownerProfileUrl) {
    const utils = self.WarmIntrosSearchUtils;
    const read = () =>
      mode === "people"
        ? utils.readPeopleList(document, source, location.href, ownerProfileUrl)
        : utils.readSearchResults(document, source, location.href);
    const deadline = Date.now() + 12000;
    let last = -1;
    let steady = 0;
    while (Date.now() < deadline) {
      const state = utils.pageState(document, location.href);
      if (state === "signed-out") return { state, items: [] };
      const items = read();
      if (items.length > 0 && items.length === last) {
        steady += 1;
        if (steady >= 2) return { state: "ok", items };
      } else {
        steady = 0;
      }
      if (items.length === 0 && state === "empty") return { state, items: [] };
      last = items.length;
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
    const items = read();
    return { state: items.length > 0 ? "ok" : "empty", items };
  }

  async function readPage(tabId, source, mode, ownerProfileUrl) {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["connection-utils.js", "search-utils.js"],
    });
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: pollPage,
      args: [source, mode, ownerProfileUrl || ""],
    });
    const first = results[0];
    return first && first.result ? first.result : { state: "empty", items: [] };
  }

  function toResult(candidate, extra) {
    return {
      status: "found",
      fullName: candidate.fullName,
      profileUrl: candidate.profileUrl,
      relationship: candidate.relationship,
      mutualNames: candidate.mutualNames || [],
      mutualOthers: candidate.mutualOthers || 0,
      mutualUrl: candidate.mutualUrl || "",
      ...extra,
    };
  }

  function savedContact(guest, source) {
    return connections.find(
      (person) => person.source === source && search.nameMatch(guest, person.fullName) === "exact",
    );
  }

  async function searchSite(guest, source) {
    const saved = savedContact(guest, source);
    if (saved) {
      return toResult(
        { fullName: saved.fullName, profileUrl: saved.profileUrl, relationship: "first" },
        { fromSaved: true, needsReview: false, candidates: [] },
      );
    }
    const searchUrl = search.buildSearchUrl(source, guest);
    try {
      const tabId = await openInSearchWindow(searchUrl);
      const page = await readPage(tabId, source, "search");
      if (page.state === "signed-out") {
        return {
          status: "error",
          searchUrl,
          message: `Sign in to ${SITE[source]} in the search window, then check again.`,
        };
      }
      const pick = search.pickBest(guest, page.items);
      if (pick.index === -1) return { status: "none", searchUrl };
      const candidates = pick.matches.map((index) => page.items[index]);
      return toResult(page.items[pick.index], { needsReview: pick.needsReview, candidates, searchUrl });
    } catch {
      return {
        status: "error",
        searchUrl,
        message: `The ${SITE[source]} page couldn't be read. Open it yourself, then check again.`,
      };
    }
  }

  async function returnHere() {
    try {
      const tab = await chrome.tabs.getCurrent();
      if (tab) await chrome.windows.update(tab.windowId, { focused: true });
    } catch {
      // Staying on the search window is harmless.
    }
  }

  async function run(label, work) {
    if (busy) return;
    busy = true;
    render();
    setStatus(label);
    try {
      await work();
    } finally {
      busy = false;
      batchRunning = false;
      await save();
      await returnHere();
      render();
    }
  }

  function checkGuest(guest, sources) {
    const name = search.guestName(guest);
    return run(`Checking ${name}…`, async () => {
      for (const source of sources) {
        setStatus(`Checking ${name} on ${SITE[source]}…`);
        guest[source] = await searchSite(guest, source);
        await save();
        render();
      }
      const left = guests.filter(needsCheck).length;
      setStatus(
        left === 0 ? `Checked ${name}. Every guest has been checked.` : `Checked ${name}. ${left} still to check.`,
      );
    });
  }

  function checkAllGuests() {
    if (busy) return;
    const sources = activeSources();
    const pending = guests.filter(needsCheck);
    if (sources.length === 0 || pending.length === 0) return;
    batchRunning = true;
    stopRequested = false;
    return run(`Checking ${pending.length} guests…`, async () => {
      let completed = 0;
      for (const guest of pending) {
        for (const source of sources) {
          if (stopRequested) break;
          if (guest[source] && guest[source].status !== "error") continue;
          setStatus(`Guest ${completed + 1} of ${pending.length}: checking ${search.guestName(guest)} on ${SITE[source]}…`);
          guest[source] = await searchSite(guest, source);
          await save();
          render();
          if (guest[source].status === "error") {
            setStatus(`Checking paused. ${guest[source].message} Your results are saved; choose Check all guests to resume.`);
            return;
          }
        }
        if (!needsCheck(guest)) completed += 1;
        if (stopRequested) {
          setStatus(`Checking stopped. ${completed} of ${pending.length} guests completed in this run. Your results are saved; choose Check all guests to resume.`);
          return;
        }
      }
      setStatus(`All guests checked. ${completed} ${completed === 1 ? "guest" : "guests"} completed in this run. Review any uncertain matches before downloading results.`);
    });
  }

  function listMutuals(guest, source) {
    const result = guest[source];
    return run(`Listing the people you and ${result.fullName} both know…`, async () => {
      try {
        const tabId = await openInSearchWindow(result.mutualUrl);
        const page = await readPage(tabId, source, "people", result.profileUrl);
        if (page.items.length === 0) {
          setStatus(`${SITE[source]} didn't show a list of people you both know.`);
          return;
        }
        const total = result.mutualNames.length + result.mutualOthers;
        result.mutualNames = page.items;
        result.mutualOthers = Math.max(0, total - page.items.length);
        result.mutualListed = true;
        setStatus(`Found ${page.items.length} people you both know.`);
      } catch {
        setStatus(`The ${SITE[source]} list couldn't be read. Use the profile link to look yourself.`);
      }
    });
  }

  function renderResult(guest, source) {
    const cell = el("td");
    const result = guest[source];
    if (!result) {
      cell.append(el("span", "muted", "Not checked"));
      return cell;
    }
    if (result.status === "error") {
      cell.append(el("span", "review", result.message));
      return cell;
    }
    if (result.status === "none") {
      cell.append(el("span", "badge quiet", "No match found"));
    } else {
      const strong = result.relationship === "first" || result.relationship === "second";
      cell.append(el("span", strong ? "badge strong" : "badge", search.relationshipLabel(source, result.relationship)));
      const who = el("p");
      const link = el("a", "", result.fullName);
      link.href = result.profileUrl;
      link.target = "_blank";
      link.rel = "noreferrer";
      who.append(link);
      if (result.fromSaved) who.append(" — in your saved contacts");
      cell.append(who);

      const mutual = search.mutualSummary(result);
      if (mutual) cell.append(el("p", "", `You both know: ${mutual}`));
      if (result.mutualUrl && !result.mutualListed && result.relationship !== "first") {
        const more = el("button", "secondary small", "List people you both know");
        more.type = "button";
        more.disabled = busy;
        more.addEventListener("click", () => void listMutuals(guest, source));
        cell.append(more);
      }
      if (result.needsReview) cell.append(el("p", "review", "Please confirm this is the right person."));
    }

    const candidates = result.candidates || [];
    if (result.status === "found" && candidates.length > 0 && (candidates.length > 1 || result.needsReview)) {
      const picker = el("select");
      picker.setAttribute("aria-label", `Choose the ${SITE[source]} match for ${search.guestName(guest)}`);
      candidates.forEach((candidate, index) => {
        const option = el("option", "", `${candidate.fullName} — ${search.relationshipLabel(source, candidate.relationship)}`);
        option.value = String(index);
        option.selected = candidate.profileUrl === result.profileUrl;
        picker.append(option);
      });
      const none = el("option", "", "None of these");
      none.value = "none";
      picker.append(none);
      picker.disabled = busy;
      picker.addEventListener("change", async () => {
        if (picker.value === "none") {
          guest[source] = { status: "none", searchUrl: result.searchUrl };
        } else {
          const chosen = candidates[Number(picker.value)];
          guest[source] = toResult(chosen, { needsReview: false, candidates, searchUrl: result.searchUrl });
        }
        await save();
        render();
      });
      cell.append(picker);
    }
    if (result.searchUrl) {
      const open = el("p");
      const link = el("a", "", "Open the search");
      link.href = result.searchUrl;
      link.target = "_blank";
      link.rel = "noreferrer";
      open.append(link);
      cell.append(open);
    }
    return cell;
  }

  function render() {
    const sources = activeSources();
    const waiting = guests.filter(needsCheck).length;
    const visibleGuests = directOnly.checked ? search.directGuests(guests) : guests;
    const counts = search.directSummary(guests);
    summary.textContent = `${counts.total} direct ${counts.total === 1 ? "connection" : "connections"} out of ${guests.length} guests — LinkedIn: ${counts.linkedin} · Facebook: ${counts.facebook}${counts.review ? ` · ${counts.review} possible direct ${counts.review === 1 ? "match needs" : "matches need"} review` : ""}.`;
    table.hidden = visibleGuests.length === 0;
    empty.hidden = visibleGuests.length > 0;
    empty.textContent = guests.length === 0 ? "Add your guest list to begin." :
      "No confirmed direct connections yet. Check your guests, or uncheck the filter to see all results and review uncertain matches.";
    nextButton.disabled = busy || waiting === 0 || sources.length === 0;
    allButton.disabled = nextButton.disabled;
    stopButton.hidden = !batchRunning;
    stopButton.disabled = stopRequested;
    exportButton.disabled = visibleGuests.length === 0;
    exportButton.textContent = directOnly.checked ? "Download direct connections" : "Download results";
    clearButton.disabled = busy || guests.length === 0;
    addButton.disabled = busy;
    fileInput.disabled = busy;
    orderSelect.disabled = busy;
    for (const source of SOURCES) useSource[source].disabled = busy;

    rows.replaceChildren(
      ...visibleGuests.map((guest) => {
        const row = el("tr");
        const name = el("th", "", search.guestName(guest));
        name.scope = "row";
        const action = el("td");
        const checked = sources.every((source) => guest[source]);
        const button = el("button", "secondary small", checked ? "Check again" : "Check");
        button.type = "button";
        button.disabled = busy || sources.length === 0;
        button.setAttribute("aria-label", `${checked ? "Check again" : "Check"}: ${search.guestName(guest)}`);
        button.addEventListener("click", () => void checkGuest(guest, activeSources()));
        action.append(button);
        row.append(name, renderResult(guest, "linkedin"), renderResult(guest, "facebook"), action);
        return row;
      }),
    );
  }

  addButton.addEventListener("click", async () => {
    await addGuests(namesInput.value);
    namesInput.value = "";
  });

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    try {
      await addGuests(await file.text());
    } catch {
      setStatus("That file couldn't be read. Use a CSV with a name column.");
    }
    fileInput.value = "";
  });

  nextButton.addEventListener("click", () => {
    const guest = guests.find(needsCheck);
    if (!guest) return;
    const sources = activeSources().filter((source) => !guest[source] || guest[source].status === "error");
    void checkGuest(guest, sources);
  });

  allButton.addEventListener("click", () => void checkAllGuests());
  stopButton.addEventListener("click", () => {
    stopRequested = true;
    setStatus("Stopping after the current search finishes. Your results will be kept.");
    render();
  });

  exportButton.addEventListener("click", () => {
    const visibleGuests = directOnly.checked ? search.directGuests(guests) : guests;
    const blob = new Blob([search.resultsToCsv(visibleGuests)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `warm-intros-${directOnly.checked ? "direct-connections" : "guest-results"}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("Results downloaded.");
  });

  clearButton.addEventListener("click", async () => {
    if (!window.confirm("Remove every guest and result from this list?")) return;
    guests = [];
    await save();
    render();
    setStatus("Guest list cleared.");
  });

  for (const source of SOURCES) useSource[source].addEventListener("change", render);
  directOnly.addEventListener("change", render);

  chrome.tabs.onRemoved.addListener((tabId) => {
    if (tabId === searchTabId) searchTabId = null;
  });

  chrome.storage.local.get({ lookupGuests: [], connections: [] }).then((stored) => {
    guests = stored.lookupGuests;
    connections = base.mergeConnections(stored.connections);
    render();
  });
})();
