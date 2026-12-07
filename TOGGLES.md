# Feature toggles

URL query parameters that change what the site renders. Useful for trying
work-in-progress UI without shipping it as the default.

Because the site is statically built, toggles are applied in the browser from
the query string (not at build time).

Feature flags (`notes`, `labs`, `main-nav`) are defined in
`src/lib/feature-flags.ts`. A value of `on` enables the flag; any other explicit
value (for example `off`) disables it. All three default to off.

Precedence is **URL explicit > session > default**. A param present in the
query string always wins over `sessionStorage`. If the param is omitted, the
tab session value is used. Once resolved, the result is stored for the rest of
the tab, so a later page without the query keeps that state until the session
ends or another explicit param overrides it.

Direct URLs to notes and labs pages still work when those flags are off; only
discovery UI is hidden (site nav, homepage Explore, and the “Other notes”
block). In-content links are left as they are.

## `notes`

**Default:** Notes is absent from the site nav, the homepage Explore section,
and note pages do not show “Other notes”.

**Enable:** `?notes=on`

**Disable (overrides session):** `?notes=off`

## `labs`

**Default:** Labs is absent from the site nav and the homepage Explore section.

**Enable:** `?labs=on`

**Disable (overrides session):** `?labs=off`

## `main-nav`

**Default:** the main nav list is empty (Home, Notes, Labs, and Links are all
removed). The Laurence Lord logo/brand link stays.

**Enable:** `?main-nav=on`

**Disable (overrides session):** `?main-nav=off`

Notes and Labs nav items still also need their own flags. Restore today’s nav
with `?main-nav=on&notes=on&labs=on`.

## `richLinks`

**Default:** the homepage Links section is a simple text list.

**Enable:** add `richLinks` to the query string (any value except `0` /
`false`).

Examples:

- `/?richLinks`
- `/?richLinks=1#links`
- `/#links?richLinks` — note: the hash must come after the query for the
  param to be read; prefer `/?richLinks#links`

When enabled, each link shows an image and a short body blurb instead of the
plain list.
