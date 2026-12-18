import { useRef, useState } from "react";
import { Download, FileCheck2, Upload, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { parseGuestList, type Guest } from "@/lib/guest-list";

function mergePeople(current: Guest[], additions: Guest[]): Guest[] {
  const people = new Map<string, Guest>();
  for (const person of [...current, ...additions]) {
    const key = `${person.firstName}|${person.lastName}`.toLowerCase();
    if (!people.has(key)) people.set(key, person);
  }
  return Array.from(people.values());
}

export function ConnectionImport() {
  const [connections, setConnections] = useState<Guest[]>([]);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function downloadCompanion() {
    setError(null);
    try {
      const response = await fetch("/warm-intros-companion.zip");
      if (!response.ok) throw new Error("Download failed");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "warm-intros-companion.zip";
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("The companion couldn't be downloaded. Please try again.");
    }
  }

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setError(null);
    try {
      const selected = Array.from(files);
      const parsed = await Promise.all(
        selected.map(async (file) => parseGuestList(await file.text()).guests),
      );
      setConnections((current) => mergePeople(current, parsed.flat()));
      setFileNames((current) => Array.from(new Set([...current, ...selected.map((file) => file.name)])));
    } catch {
      setError("That connection file couldn't be read. Use the CSV downloaded by the companion.");
    }
  }

  function clear() {
    setConnections([]);
    setFileNames([]);
    setError(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  return (
    <section aria-labelledby="connections-heading" className="border-t pt-10">
      <div className="max-w-2xl">
        <p className="text-sm font-medium text-primary">Your own network</p>
        <h2 id="connections-heading" className="mt-2 font-display text-3xl">
          Bring in your LinkedIn and Facebook connections.
        </h2>
        <p className="mt-3 text-muted-foreground">
          Choose either option 1 or option 2 to get your contacts — you do not need to do both.
          Then upload your CSV files below, whichever option you used.
        </p>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border bg-card p-6 shadow-xs">
          <h3 className="font-display text-2xl">1. Use the browser companion</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Works in Chrome, Edge, and other Chromium browsers. It reads only what LinkedIn and
            Facebook already show your own account, and cannot read passwords or anything hidden
            from you.
          </p>
          <Button type="button" className="mt-5" onClick={() => void downloadCompanion()}>
            <Download /> Download the companion
          </Button>
          <details className="mt-5 text-sm">
            <summary className="cursor-pointer font-medium">Installation and capture steps</summary>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-muted-foreground">
              <li>Unzip the downloaded file.</li>
              <li>Open chrome://extensions and turn on Developer mode.</li>
              <li>Choose Load unpacked and select the unzipped folder.</li>
              <li>Open your own connections page from the companion, then choose Capture &amp; scroll.</li>
              <li>When capture finishes, choose Download CSV, then upload it below.</li>
            </ol>
            <p className="mt-3 text-xs text-muted-foreground">
              Use the companion only with your own account and follow each site's terms. Site layout
              changes can affect what it captures.
            </p>
          </details>
          <details className="mt-5 text-sm">
            <summary className="cursor-pointer font-medium">
              Check all guests on LinkedIn and Facebook
            </summary>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-muted-foreground">
              <li>Sign in to LinkedIn and Facebook in the same browser.</li>
              <li>Open the companion and choose Open guest lookup.</li>
              <li>Paste your guest list or choose its CSV file.</li>
              <li>
                Choose Check all guests to check the whole list automatically. Searches run in
                sequence with pauses in one window; keep the guest lookup page open.
              </li>
              <li>Use Stop checking to pause after the current search. Results are saved in the companion; choose Check all guests to resume unfinished checks.</li>
              <li>
                For each guest you see a 1st or 2nd connection on LinkedIn, a friend or friend of a
                friend on Facebook, and the people you both know when the site shows them.
              </li>
              <li>The results summary counts direct connections: LinkedIn 1st connections or Facebook friends. Show direct connections only starts off, so every guest is visible.</li>
              <li>Turn the filter on to see only direct connections. Confirm any uncertain match, then use Download direct connections to save only those guests.</li>
            </ol>
            <p className="mt-3 text-xs text-muted-foreground">
              Both sites limit automated searching and may restrict accounts. The companion pauses
              if a search fails or asks you to sign in. If you already installed it, download the
              updated companion, unzip it, then reload it at chrome://extensions (or load the new
              folder). Close and reopen guest lookup to see Check all guests and the direct-connection summary.
            </p>
          </details>
        </div>

        <div className="rounded-xl border bg-card p-6 shadow-xs">
          <h3 className="font-display text-2xl">2. Download directly from each site</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            No companion needed. Follow the instructions for LinkedIn, Facebook, or both.
          </p>
          <details className="mt-5 text-sm">
            <summary className="cursor-pointer font-medium">How to download LinkedIn connections</summary>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-muted-foreground">
              <li>On LinkedIn, open Me → Settings &amp; Privacy → Data privacy.</li>
              <li>Under How LinkedIn uses your data, choose Download your data (sometimes called Get a copy of your data).</li>
              <li>Select Connections if offered, or the larger data archive that includes connections, then choose Request archive.</li>
              <li>Wait for LinkedIn's email, follow its download link, and unzip the archive.</li>
              <li>Find Connections.csv. If there are notes above the First Name and Last Name header row, remove those notes in a spreadsheet and save as CSV. Upload that CSV below.</li>
            </ol>
            <a className="mt-3 inline-block text-primary underline underline-offset-4" href="https://www.linkedin.com/help/linkedin/answer/a566336/export-connections-from-linkedin" target="_blank" rel="noreferrer">LinkedIn's official download guide</a>
          </details>
          <details className="mt-5 text-sm">
            <summary className="cursor-pointer font-medium">How to download Facebook friends</summary>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-muted-foreground">
              <li>On Facebook, open Settings &amp; privacy → Settings, then Accounts Center (or Meta Account settings).</li>
              <li>Open Your information and permissions → Export your information (sometimes called Download your information).</li>
              <li>Create an export, choose your Facebook profile, and select Export to device or Download to device.</li>
              <li>Select only Friends or Friends and followers if available. Choose All time and HTML for an easy-to-read list, then start the export.</li>
              <li>When Facebook notifies you it is ready, download and unzip it. Open the friends list and copy the names into a spreadsheet with a Name column, or First Name and Last Name columns. Save as CSV and upload below.</li>
            </ol>
            <p className="mt-3 text-xs text-muted-foreground">Facebook exports HTML or JSON, not a ready-to-upload CSV. This app cannot upload those files or the ZIP directly; option 1 avoids the spreadsheet conversion.</p>
            <a className="mt-3 inline-block text-primary underline underline-offset-4" href="https://www.facebook.com/help/212802592074644" target="_blank" rel="noreferrer">Facebook's official download guide</a>
          </details>
        </div>
      </div>

      <div className="mt-6 rounded-xl border bg-card p-6 shadow-xs">
          <h3 className="font-display text-2xl">Upload your CSV — after either option</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Choose one or more CSV files from either option. You can select your LinkedIn and Facebook files together.
          </p>
          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            multiple
            aria-label="Upload connection CSV files"
            className="sr-only"
            onChange={(event) => void handleFiles(event.target.files)}
          />
          <div className="mt-5 flex flex-wrap gap-3">
            <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
              <Upload /> Choose CSV files
            </Button>
            {connections.length > 0 && (
              <Button type="button" variant="ghost" onClick={clear}>
                <X /> Clear
              </Button>
            )}
          </div>

          {connections.length > 0 && (
            <div className="mt-5 rounded-lg border bg-background p-4" aria-live="polite">
              <p className="flex items-center gap-2 font-medium">
                <FileCheck2 className="size-5 text-primary" />
                {connections.length} {connections.length === 1 ? "connection" : "connections"} ready
              </p>
              <p className="mt-2 break-words text-sm text-muted-foreground">{fileNames.join(", ")}</p>
            </div>
          )}
          <p className="mt-4 text-xs text-muted-foreground">
            Files are read in this page and are not saved if you reload.
          </p>
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
