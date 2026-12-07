export const FEATURE_FLAGS = ["notes", "labs", "main-nav", "richLinks"] as const;

export type FeatureFlagId = (typeof FEATURE_FLAGS)[number];

export type FeatureFlagState = Record<FeatureFlagId, boolean>;

export const FEATURE_FLAG_ON = "on";
export const FEATURE_FLAG_ATTR = "data-feature";
export const FEATURE_FLAG_STORAGE_KEY = "feature-flags";

export type FeatureFlagQuery = {
  get(name: string): string | null;
};

export type FeatureFlagStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export type FeatureFlagElement = {
  getAttribute(name: string): string | null;
  hidden: boolean;
};

export function defaultFeatureFlags(): FeatureFlagState {
  const flags = {} as FeatureFlagState;
  for (const id of FEATURE_FLAGS) {
    flags[id] = false;
  }
  return flags;
}

export function parsePersistedFeatureFlags(
  raw: string | null,
): Partial<FeatureFlagState> {
  if (!raw) {
    return {};
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed === null || typeof parsed !== "object") {
      return {};
    }

    const persisted: Partial<FeatureFlagState> = {};
    for (const id of FEATURE_FLAGS) {
      if ((parsed as Record<string, unknown>)[id] === true) {
        persisted[id] = true;
      }
    }
    return persisted;
  } catch {
    return {};
  }
}

export function resolveFeatureFlags(
  query: FeatureFlagQuery,
  persisted: Partial<FeatureFlagState> = {},
): FeatureFlagState {
  const flags = defaultFeatureFlags();
  for (const id of FEATURE_FLAGS) {
    const value = query.get(id);
    // Explicit query (including `off`) wins; omitted falls back to session, then default off.
    if (value === null) {
      flags[id] = persisted[id] === true;
    } else {
      flags[id] = value === FEATURE_FLAG_ON;
    }
  }
  return flags;
}

export function applyFeatureFlags(
  flags: FeatureFlagState,
  elements: Iterable<FeatureFlagElement>,
): void {
  for (const element of elements) {
    const required = (element.getAttribute(FEATURE_FLAG_ATTR) ?? "")
      .trim()
      .split(/\s+/)
      .filter((id): id is FeatureFlagId =>
        (FEATURE_FLAGS as readonly string[]).includes(id),
      );

    element.hidden =
      required.length === 0 || !required.every((id) => flags[id]);
  }
}

export function syncFeatureFlags(options: {
  search: string;
  storage: FeatureFlagStorage | null;
  elements: Iterable<FeatureFlagElement>;
}): FeatureFlagState {
  const persisted = options.storage
    ? parsePersistedFeatureFlags(
        options.storage.getItem(FEATURE_FLAG_STORAGE_KEY),
      )
    : {};
  const flags = resolveFeatureFlags(
    new URLSearchParams(options.search),
    persisted,
  );

  try {
    options.storage?.setItem(
      FEATURE_FLAG_STORAGE_KEY,
      JSON.stringify(flags),
    );
  } catch {
    // Private mode and quota errors should not block applying flags.
  }

  applyFeatureFlags(flags, options.elements);
  return flags;
}

export function syncFeatureFlagsFromDocument(
  win: {
    location: { search: string };
    sessionStorage: FeatureFlagStorage;
    document: {
      querySelectorAll(selector: string): Iterable<FeatureFlagElement>;
    };
  } = window,
): FeatureFlagState {
  let storage: FeatureFlagStorage | null = null;
  try {
    storage = win.sessionStorage;
    storage.getItem(FEATURE_FLAG_STORAGE_KEY);
  } catch {
    storage = null;
  }

  return syncFeatureFlags({
    search: win.location.search,
    storage,
    elements: win.document.querySelectorAll(`[${FEATURE_FLAG_ATTR}]`),
  });
}
