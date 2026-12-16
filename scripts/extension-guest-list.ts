// Entry point bundled into extension/guest-list.js so the companion reuses the app's name parsing.
import { parseGuestList } from "../src/lib/guest-list";

(globalThis as { WarmIntrosGuestList?: unknown }).WarmIntrosGuestList = { parseGuestList };
