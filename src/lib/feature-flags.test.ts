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
  parsePersistedFeatureFlags,
  resolveFeatureFlags,
  syncFeatureFlags,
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

test("manifest lists notes, labs, and main-nav as the only flags", () => {
  assert.deepEqual([...FEATURE_FLAGS], ["notes", "labs", "main-nav"]);
  assert.equal(FEATURE_FLAG_ON, "on");
});

test("flags default to off when the query and session are empty", () => {
  assert.deepEqual(resolveFeatureFlags(query(""), {}), {
    notes: false,
    labs: false,
    "main-nav": false,
  });
});

test("a query value of on turns that flag on", () => {
  const flags = resolveFeatureFlags(
    query("notes=on&labs=on&main-nav=on"),
    {},
  );

  assert.deepEqual(flags, {
    notes: true,
    labs: true,
    "main-nav": true,
  });
});

test("values other than on do not turn a flag on", () => {
  const flags = resolveFeatureFlags(
    query("notes=1&labs=true&main-nav=ON"),
    {},
  );

  assert.equal(flags.notes, false);
  assert.equal(flags.labs, false);
  assert.equal(flags["main-nav"], false);
});

test("a flag that is already on in the session stays on without a query", () => {
  const flags = resolveFeatureFlags(query(""), {
    notes: true,
    labs: false,
    "main-nav": true,
  });

  assert.equal(flags.notes, true);
  assert.equal(flags.labs, false);
  assert.equal(flags["main-nav"], true);
});

test("query on combines with persisted flags rather than replacing them", () => {
  const flags = resolveFeatureFlags(query("labs=on"), {
    notes: true,
  });

  assert.equal(flags.notes, true);
  assert.equal(flags.labs, true);
  assert.equal(flags["main-nav"], false);
});

test("an explicit URL value overrides a matching session flag", () => {
  const flags = resolveFeatureFlags(query("notes=off"), {
    notes: true,
    labs: true,
    "main-nav": true,
  });

  assert.equal(flags.notes, false);
  assert.equal(flags.labs, true);
  assert.equal(flags["main-nav"], true);
});

test("an explicit URL on overrides a session that is off", () => {
  const flags = resolveFeatureFlags(query("notes=on"), {
    notes: false,
    labs: true,
  });

  assert.equal(flags.notes, true);
  assert.equal(flags.labs, true);
});

test("omitting a param keeps the session value (URL explicit > session > default)", () => {
  const flags = resolveFeatureFlags(query(""), {
    notes: true,
  });

  assert.equal(flags.notes, true);
  assert.equal(flags.labs, false);
  assert.equal(flags["main-nav"], false);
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

  applyFeatureFlags(
    { notes: true, labs: false, "main-nav": true },
    [notes, labs, nav, notesInNav],
  );

  assert.equal(notes.hidden, false);
  assert.equal(labs.hidden, true);
  assert.equal(nav.hidden, false);
  assert.equal(notesInNav.hidden, false);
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
  assert.equal(
    storage.getItem(FEATURE_FLAG_STORAGE_KEY),
    JSON.stringify({
      notes: true,
      labs: false,
      "main-nav": false,
    }),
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
    [FEATURE_FLAG_STORAGE_KEY]: JSON.stringify({
      notes: true,
      labs: false,
      "main-nav": false,
    }),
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

test("note pages gate the Other notes section", () => {
  const src = readFileSync(join(srcRoot, "pages/notes/[slug].astro"), "utf8");

  assert.match(src, /data-feature="notes"/);
  assert.match(src, /Other notes/);
});
