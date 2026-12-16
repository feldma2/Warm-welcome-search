<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Guest-list name parsing is the pure function in `src/lib/guest-list.ts`, covered by `src/test/guest-list.test.ts`; UI never parses names itself. Why: one tested place decides column order and name splitting.
- Browser companion source is plain Manifest V3 JavaScript in `extension/`; after changing it, run `bun run build:extension` to rebuild `public/warm-intros-companion.zip`. Why: the app serves the packaged ZIP, not the source files.
- `extension/guest-list.js` is generated from `src/lib/guest-list.ts` by `bun run build:extension`; never edit it by hand. Why: the companion and the app must split names the same way.
- Companion code that reads LinkedIn or Facebook pages lives in pure helpers (`extension/connection-utils.js`, `extension/search-utils.js`) tested through `node:vm` in `src/test/`; popup and lookup scripts only orchestrate. Why: page-reading rules are the fragile part and need tests without a browser.
