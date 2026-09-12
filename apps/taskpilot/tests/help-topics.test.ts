import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { HELP_TOPICS } from "@/lib/help/registry";
import { allSettingsTours } from "@/lib/tour/tours/settings";

const APP_DIR = path.join(process.cwd(), "src", "app");

/** Every path the router can actually serve, ignoring the dynamic ones. */
function routes(dir = APP_DIR, prefix = ""): Set<string> {
  const found = new Set<string>();
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && /^page\.(tsx|ts|jsx|js)$/.test(entry.name)) {
      found.add(prefix || "/");
    }
    if (!entry.isDirectory()) continue;
    // A (group) is organizational and contributes nothing to the URL.
    const segment = /^\(.+\)$/.test(entry.name) ? "" : `/${entry.name}`;
    for (const route of routes(path.join(dir, entry.name), prefix + segment)) {
      found.add(route);
    }
  }
  return found;
}

describe("help topics", () => {
  it("only links to pages that exist", () => {
    // The one mistake a help index cannot recover from is sending someone to a
    // route nobody built. This walks the app directory rather than trusting the
    // strings, so a renamed page fails here instead of in front of a user.
    const real = routes();
    expect(real.size).toBeGreaterThan(20);

    for (const topic of HELP_TOPICS) {
      if (!topic.href) continue;
      expect(real, `${topic.id} -> ${topic.href}`).toContain(topic.href);
    }
  });

  it("gives every topic a question, an answer and a way to be found", () => {
    const ids = new Set<string>();
    for (const topic of HELP_TOPICS) {
      expect(ids.has(topic.id), topic.id).toBe(false);
      ids.add(topic.id);

      expect(topic.question.endsWith("?"), topic.id).toBe(true);
      expect(topic.answer.length, topic.id).toBeGreaterThan(40);
      expect(topic.keywords.length, topic.id).toBeGreaterThan(0);
      // A link with no label reads as "Open" — fine — but a label with no link
      // is a button that goes nowhere.
      if (topic.linkLabel) expect(topic.href, topic.id).toBeTruthy();
    }
  });

  it("marks the unbuilt modules as unbuilt, exactly the ones the tours do", () => {
    // The guided tours are the app's own account of what is finished. If a
    // module ships and its tour drops the "upcoming release" line, this fails
    // until the help index stops telling people they cannot use it yet.
    const tourWip = allSettingsTours
      .filter((tour) =>
        tour.steps.some((step) =>
          step.description.includes("coming in an upcoming release")
        )
      )
      .map((tour) => `/settings/${tour.id.replace(/^settings\./, "")}`)
      .sort();

    const helpWip = HELP_TOPICS.filter(
      (topic) => topic.status === "coming-soon"
    )
      .map((topic) => topic.href)
      .sort();

    expect(helpWip).toEqual(tourWip);
    expect(helpWip.length).toBe(7);
  });

  it("promises nothing of a module that is not built", () => {
    for (const topic of HELP_TOPICS) {
      if (topic.status !== "coming-soon") continue;
      expect(topic.answer.startsWith("Not yet."), topic.id).toBe(true);
    }
  });
});
