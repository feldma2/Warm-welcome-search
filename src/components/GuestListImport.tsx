import { useMemo, useRef, useState } from "react";
import { Upload, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { parseGuestList, type NameOrder } from "@/lib/guest-list";

const ORDERS: { value: NameOrder; label: string }[] = [
  { value: "first-last", label: "First name, last name" },
  { value: "last-first", label: "Last name, first name" },
];

export function GuestListImport() {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [order, setOrder] = useState<NameOrder>("first-last");
  const fileInput = useRef<HTMLInputElement>(null);

  const { guests, hasHeader } = useMemo(() => parseGuestList(text, order), [text, order]);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    try {
      setText(await file.text());
      setFileName(file.name);
      setFileError(null);
    } catch {
      setFileError("That file couldn't be read. Try saving it as a CSV and uploading again.");
    }
  }

  function clear() {
    setText("");
    setFileName(null);
    setFileError(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <section className="rounded-xl border bg-card p-6 shadow-xs">
        <h2 className="font-display text-2xl">Add your guest list</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Paste one person per line, or upload a CSV file with a header row.
        </p>

        <div className="mt-5 grid gap-2">
          <Label htmlFor="guest-text">Names</Label>
          <Textarea
            id="guest-text"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setFileName(null);
            }}
            placeholder={"Ada Lovelace\nGrace Hopper\nKatherine Johnson"}
            className="min-h-56 font-mono text-sm"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <input
            ref={fileInput}
            type="file"
            accept=".csv,.tsv,.txt,text/csv,text/plain"
            aria-label="Upload a CSV file"
            className="sr-only"
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
          <Button type="button" variant="outline" onClick={() => fileInput.current?.click()}>
            <Upload /> Upload a CSV file
          </Button>
          {text !== "" && (
            <Button type="button" variant="ghost" onClick={clear}>
              <X /> Clear
            </Button>
          )}
          {fileName && <span className="min-w-0 truncate text-sm text-muted-foreground">{fileName}</span>}
        </div>
        {fileError && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {fileError}
          </p>
        )}

        <fieldset className="mt-6">
          <legend className="text-sm font-medium">Name order</legend>
          {hasHeader ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Read from the column headings in your list.
            </p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {ORDERS.map((option) => (
                <Button
                  key={option.value}
                  type="button"
                  size="sm"
                  variant={order === option.value ? "default" : "outline"}
                  aria-pressed={order === option.value}
                  onClick={() => setOrder(option.value)}
                >
                  {option.label}
                </Button>
              ))}
            </div>
          )}
        </fieldset>
      </section>

      <section className="rounded-xl border bg-card p-6 shadow-xs" aria-live="polite">
        <h2 className="font-display text-2xl">
          {guests.length === 0
            ? "Your guests"
            : `${guests.length} ${guests.length === 1 ? "guest" : "guests"}`}
        </h2>
        {guests.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">
            Names appear here as you add them, so you can check they were read correctly.
          </p>
        ) : (
          <div className="mt-4 max-h-[28rem] overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>First name</TableHead>
                  <TableHead>Last name</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {guests.map((guest) => (
                  <TableRow key={`${guest.firstName}|${guest.lastName}`}>
                    <TableCell>{guest.firstName}</TableCell>
                    <TableCell>{guest.lastName}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
