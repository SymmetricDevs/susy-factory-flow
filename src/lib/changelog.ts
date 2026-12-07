/**
 * What's new, in players' words.
 *
 * Read by people planning factories, not by developers: say what changed on
 * THEIR board, never how it was built. Newest first. ONE entry per release,
 * where a release is a deploy to the live site, not a commit (see version.ts).
 *
 * Default to a short headline and at most four one-sentence notes. Put long
 * engineering explanations behind an action link; keep the in-app notes
 * scannable.
 *
 * Keep the full history; do not prune old entries. The dialog opens on the
 * releases this reader has not seen and keeps the rest behind "Full history",
 * so the length costs nothing and answers "when did that change?".
 *
 * ACTIONS are links for anything that lives outside the app, shown as
 * buttons.
 */
export interface ChangelogAction {
  label: string;
  href: string;
}

export interface ChangelogEntry {
  version: string;
  /** ISO date, rendered in the reader's locale. */
  date: string;
  headline: string;
  notes: string[];
  /**
   * For a release that changed what the app MEANS rather than what it can do:
   * reserve it for changes that make an old saved plan read differently, so
   * the reader does not mistake it for a bug. Rendered loudly, with the
   * entry's actions inside the same block.
   */
  warning?: string;
  /** Offered as buttons under the notes. */
  actions?: ChangelogAction[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "1.0.0",
    date: "2026-12-07",
    headline: "Standalone SUSY Planner release",
    notes: [
      "Rebranded as SUSY Planner for Supersymmetry with independent branding, storage, and plan links.",
      "Updated machine math to follow Supersymmetry, GTCEu, and GCYM overclocking and parallel rules.",
      "Replaced legacy generators in the Power picker with Supersymmetry and GTCEu power sources.",
    ],
  },
];
