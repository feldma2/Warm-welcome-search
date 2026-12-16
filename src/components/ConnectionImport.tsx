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
          The browser companion reads names and profile links already visible on your own connections
          pages. You choose what to capture and which CSV to upload here.
        </p>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border bg-card p-6 shadow-xs">
          <h3 className="font-display text-2xl">1. Get the browser companion</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Works in Chrome, Edge, and other Chromium browsers. It cannot read passwords, hidden
            connections, second-degree networks, or mutual friends.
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
              <li>When capture finishes, choose Download CSV.</li>
            </ol>
            <p className="mt-3 text-xs text-muted-foreground">
              Use the companion only with your own account and follow each site's terms. Site layout
              changes can affect what it captures.
            </p>
          </details>
        </div>

        <div className="rounded-xl border bg-card p-6 shadow-xs">
          <h3 className="font-display text-2xl">2. Add your connection CSV</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Upload the companion's CSV, or a connections export with first-name and last-name headers.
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
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
