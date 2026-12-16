import { createFileRoute } from "@tanstack/react-router";

import { ConnectionImport } from "@/components/ConnectionImport";
import { GuestListImport } from "@/components/GuestListImport";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Warm Intros — find who knows your event guests" },
      {
        name: "description",
        content:
          "Upload your fundraising event guest list and see who on your team already knows each guest.",
      },
      { property: "og:title", content: "Warm Intros — find who knows your event guests" },
      {
        property: "og:description",
        content:
          "Upload your fundraising event guest list and see who on your team already knows each guest.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="mx-auto max-w-6xl px-6 py-5">
          <p className="font-display text-xl font-semibold text-primary">Warm Intros</p>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-12">
        <h1 className="max-w-3xl font-display text-4xl leading-tight sm:text-5xl">
          See who already knows the people on your guest list.
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
          Start with the names of the people you hope to see at your fundraising event.
        </p>
        <div className="mt-10">
          <GuestListImport />
        </div>
        <div className="mt-12">
          <ConnectionImport />
        </div>
      </main>
    </div>
  );
}
