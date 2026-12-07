import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  FEATURE_FLAG_ATTR,
  FEATURE_FLAG_ON,
  FEATURE_FLAG_STORAGE_KEY,
  FEATURE_FLAGS,
  applyFeatureFlags,
  defaultFeatureFlags,
  parsePersistedFeatureFlags,
  resolveFeatureFlags,
  syncFeatureFlags,
  type FeatureFlagState,
} from "./feature-flags.ts";

const srcRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function query(search: string) {
  return new URLSearchParams(search);
}

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

function flagElement(feature: string, hidden = true) {
  return {
    feature,
    hidden,
    getAttribute(name: string) {
      return name === FEATURE_FLAG_ATTR ? this.feature : null;
    },
  };
}

function allFlags(overrides: Partial<FeatureFlagState> = {}): FeatureFlagState {
  return { ...defaultFeatureFlags(), ...overrides };
}

test("manifest lists notes, labs, main-nav, and richLinks", () => {
  assert.deepEqual([...FEATURE_FLAGS], [
    "notes",
    "labs",
    "main-nav",
    "richLinks",
  ]);
  assert.equal(FEATURE_FLAG_ON, "on");
});

test("flags default to off when the query and session are empty", () => {
  assert.deepEqual(resolveFeatureFlags(query(""), {}), allFlags());
});

test("a query value of on turns that flag on", () => {
  const resolved = resolveFeatureFlags(
    query("notes=on&labs=on&main-nav=on&richLinks=on"),
    {},
  );

  assert.deepEqual(
    resolved,
    allFlags({
      notes: true,
      labs: true,
      "main-nav": true,
      richLinks: true,
    }),
  );
});

test("values other than on do not turn a flag on", () => {
  const resolved = resolveFeatureFlags(
    query("notes=1&labs=true&main-nav=ON&richLinks=1"),
    {},
  );

  assert.equal(resolved.notes, false);
  assert.equal(resolved.labs, false);
  assert.equal(resolved["main-nav"], false);
  assert.equal(resolved.richLinks, false);
});

test("a flag that is already on in the session stays on without a query", () => {
  const resolved = resolveFeatureFlags(query(""), {
    notes: true,
    labs: false,
    "main-nav": true,
    richLinks: true,
  });

  assert.equal(resolved.notes, true);
  assert.equal(resolved.labs, false);
  assert.equal(resolved["main-nav"], true);
  assert.equal(resolved.richLinks, true);
});

test("query on combines with persisted flags rather than replacing them", () => {
  const resolved = resolveFeatureFlags(query("labs=on"), {
    notes: true,
    richLinks: true,
  });

  assert.equal(resolved.notes, true);
  assert.equal(resolved.labs, true);
  assert.equal(resolved["main-nav"], false);
  assert.equal(resolved.richLinks, true);
});

test("an explicit URL value overrides a matching session flag", () => {
  const resolved = resolveFeatureFlags(query("notes=off&richLinks=off"), {
    notes: true,
    labs: true,
    "main-nav": true,
    richLinks: true,
  });

  assert.equal(resolved.notes, false);
  assert.equal(resolved.labs, true);
  assert.equal(resolved["main-nav"], true);
  assert.equal(resolved.richLinks, false);
});

test("an explicit URL on overrides a session that is off", () => {
  const resolved = resolveFeatureFlags(query("notes=on&richLinks=on"), {
    notes: false,
    labs: true,
    richLinks: false,
  });

  assert.equal(resolved.notes, true);
  assert.equal(resolved.labs, true);
  assert.equal(resolved.richLinks, true);
});

test("omitting a param keeps the session value (URL explicit > session > default)", () => {
  const resolved = resolveFeatureFlags(query(""), {
    notes: true,
    richLinks: true,
  });

  assert.equal(resolved.notes, true);
  assert.equal(resolved.labs, false);
  assert.equal(resolved["main-nav"], false);
  assert.equal(resolved.richLinks, true);
});

test("an explicit non-on value including empty string overrides session on", () => {
  assert.equal(
    resolveFeatureFlags(query("notes=1"), { notes: true }).notes,
    false,
  );
  assert.equal(
    resolveFeatureFlags(query("notes="), { notes: true }).notes,
    false,
  );
  assert.equal(
    resolveFeatureFlags(query("richLinks"), { richLinks: true }).richLinks,
    false,
  );
});

test("parsePersistedFeatureFlags keeps only known flags set to true", () => {
  assert.deepEqual(parsePersistedFeatureFlags(null), {});
  assert.deepEqual(parsePersistedFeatureFlags("not-json"), {});
  assert.deepEqual(
    parsePersistedFeatureFlags(
      JSON.stringify({ notes: true, labs: "on", extra: true }),
    ),
    { notes: true },
  );
});

test("applyFeatureFlags shows an element only when every listed flag is on", () => {
  const notes = flagElement("notes");
  const labs = flagElement("labs");
  const nav = flagElement("main-nav");
  const notesInNav = flagElement("main-nav notes");
  const rich = flagElement("richLinks");

  applyFeatureFlags(allFlags({ notes: true, "main-nav": true, richLinks: true }), [
    notes,
    labs,
    nav,
    notesInNav,
    rich,
  ]);

  assert.equal(notes.hidden, false);
  assert.equal(labs.hidden, true);
  assert.equal(nav.hidden, false);
  assert.equal(notesInNav.hidden, false);
  assert.equal(rich.hidden, false);
});

test("syncFeatureFlags persists resolved flags and applies them to elements", () => {
  const storage = memoryStorage();
  const notes = flagElement("notes");

  const flags = syncFeatureFlags({
    search: "?notes=on",
    storage,
    elements: [notes],
  });

  assert.equal(flags.notes, true);
  assert.equal(notes.hidden, false);
  assert.deepEqual(
    JSON.parse(storage.getItem(FEATURE_FLAG_STORAGE_KEY) ?? "{}"),
    allFlags({ notes: true }),
  );

  const later = flagElement("notes");
  syncFeatureFlags({
    search: "",
    storage,
    elements: [later],
  });
  assert.equal(later.hidden, false);
});

test("syncFeatureFlags writes an explicit URL off over a session on", () => {
  const storage = memoryStorage({
    [FEATURE_FLAG_STORAGE_KEY]: JSON.stringify(allFlags({ notes: true })),
  });
  const notes = flagElement("notes", false);

  const flags = syncFeatureFlags({
    search: "?notes=off",
    storage,
    elements: [notes],
  });

  assert.equal(flags.notes, false);
  assert.equal(notes.hidden, true);
  assert.equal(
    JSON.parse(storage.getItem(FEATURE_FLAG_STORAGE_KEY) ?? "{}").notes,
    false,
  );

  const later = flagElement("notes");
  syncFeatureFlags({
    search: "",
    storage,
    elements: [later],
  });
  assert.equal(later.hidden, true);
});

test("syncFeatureFlags still resolves from the query when storage is missing", () => {
  const notes = flagElement("notes");

  const flags = syncFeatureFlags({
    search: "?notes=on",
    storage: null,
    elements: [notes],
  });

  assert.equal(flags.notes, true);
  assert.equal(notes.hidden, false);
});

test("SiteNav gates the list with main-nav and Notes/Labs with their flags", () => {
  const src = readFileSync(join(srcRoot, "components/SiteNav.astro"), "utf8");

  assert.match(src, /data-feature="main-nav"/);
  assert.match(src, /feature: "notes"/);
  assert.match(src, /feature: "labs"/);
  assert.match(src, /Laurence Lord/);
});

test("global CSS keeps [hidden] from being overridden by display rules", () => {
  const css = readFileSync(join(srcRoot, "styles/global.css"), "utf8");

  assert.match(css, /\[hidden\]\s*\{[^}]*display:\s*none\s*!important/);
});

test("BaseLayout applies feature flags in the browser", () => {
  const src = readFileSync(join(srcRoot, "layouts/BaseLayout.astro"), "utf8");

  assert.match(src, /syncFeatureFlagsFromDocument/);
});

test("homepage Explore gates Notes and Labs items", () => {
  const src = readFileSync(join(srcRoot, "pages/index.astro"), "utf8");

  assert.match(
    src,
    /data-feature="notes"[\s\S]*Notes[\s\S]*data-feature="labs"[\s\S]*Labs/,
  );
});

test("homepage rich link cards are gated by the richLinks flag", () => {
  const src = readFileSync(join(srcRoot, "pages/index.astro"), "utf8");

  assert.match(src, /data-links-rich[^>]*data-feature="richLinks"/);
  assert.match(src, /data-feature="richLinks"[^>]*hidden/);
  assert.doesNotMatch(src, /dataset\.richLinks/);
  assert.doesNotMatch(src, /data-rich-links/);
  assert.match(
    src,
    /:has\(\[data-links-rich\]:not\(\[hidden\]\)\)[\s\S]*\[data-links-simple\]/,
  );
});

test("syncFeatureFlags persists richLinks and lets an explicit URL override the session", () => {
  const storage = memoryStorage();
  const cards = flagElement("richLinks");

  const enabled = syncFeatureFlags({
    search: "?richLinks=on",
    storage,
    elements: [cards],
  });

  assert.equal(enabled.richLinks, true);
  assert.equal(cards.hidden, false);
  assert.equal(
    JSON.parse(storage.getItem(FEATURE_FLAG_STORAGE_KEY) ?? "{}").richLinks,
    true,
  );

  const stillOn = flagElement("richLinks");
  syncFeatureFlags({
    search: "",
    storage,
    elements: [stillOn],
  });
  assert.equal(stillOn.hidden, false);

  const overridden = flagElement("richLinks", false);
  const disabled = syncFeatureFlags({
    search: "?richLinks=off",
    storage,
    elements: [overridden],
  });

  assert.equal(disabled.richLinks, false);
  assert.equal(overridden.hidden, true);
});

test("note pages gate the Other notes section", () => {
  const src = readFileSync(join(srcRoot, "pages/notes/[slug].astro"), "utf8");

  assert.match(src, /data-feature="notes"/);
  assert.match(src, /Other notes/);
});
