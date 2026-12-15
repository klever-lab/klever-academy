# Design handoff

KLEVER Academy uses one plain stylesheet ([`src/styles.css`](../src/styles.css)) with `:root` dark and `:root[data-theme='light']` custom properties, no Tailwind or component framework, and three routes (`#/resources`, `#/practice`, `#/arena`).

For routine visual adjustments—font sizes, element repositioning, and trimming empty space—edit the live running app directly with **GoogleChromeLabs VisBug + Chrome DevTools**, then hand the exported diff or JSON to an LLM. Reserve **Figma** (or **Penpot**) strictly for major from-scratch layout redesigns.

## Tool comparison

| Tool | Best for | Live parity & tokens | Handoff output | Cost & supply chain | Fit |
| --- | --- | --- | --- | --- | --- |
| **VisBug + Chrome DevTools** | Routine font, spacing, and order tweaks on the existing app | 100%: edits the real DOM, routes, data, breakpoints, and dark/light tokens | DevTools **Changes** unified CSS diff + VisBug inline-style JSON export | Free, local, no account; Manifest V3 GoogleChromeLabs extension + built-in DevTools | **Primary** |
| **Figma (Starter / Dev Mode + MCP)** | Major from-scratch multi-screen layout redesigns | Low: requires importing HTML to a separate canvas; drifts from `src/styles.css` | Official Figma MCP / Dev Mode inspect | SaaS account; Starter MCP caps reads at 20 calls/month; Dev Mode requires a paid Dev/Full seat; relies on third-party HTML-to-Figma plugins | **Escalation only** |
| **Penpot** | Zero-paywall from-scratch layouts using a CSS Flex/Grid model | Low: separate design canvas still drifts from the live app | Free CSS, SVG, and JSON export + Inspect panel | Free, open-source (web or self-hosted) | **Escalation alternative** |
| **Git-native Tailwind editors (e.g. Onlook)** | React/Next.js codebases built around Tailwind utility classes | High for Tailwind; poor for plain CSS stylesheets | Direct JSX/Tailwind AST writes to disk | Open-source local app; heavy indie-tool overhead tailored to Tailwind AST rewrites | **Poor fit** |

## Routine edit workflow

Work visually with zero code or LLM chat open:

1. Start `npm run dev` (see [Development](development.md)) or open the live site.
2. Navigate to the target route (`#/resources`, `#/practice`, or `#/arena`), set the target viewport in Chrome DevTools Device Toolbar (desktop or mobile), and note the active theme (`Alt+Shift+T` toggles dark/light).
3. Activate **VisBug** from the browser toolbar and make adjustments directly on the page.

### 1. Font sizes

- **VisBug:** Select **Font Styles**, click a heading, table cell, or label, and adjust `font-size` (and `line-height` or `font-weight` if needed) with the popover or arrow keys.
- **DevTools alternative:** Inspect the element and edit the matching rule in [`src/styles.css`](../src/styles.css) inside the **Styles** pane (avoid `element.style` when editing directly in DevTools so **Changes** tracks it).
- **Theme and responsive check:** Toggle `Alt+Shift+T` to verify contrast against `--muted` and `--faint` in both dark and light themes, and check mobile rules under `@media (max-width: 640px)` in [`src/styles.css`](../src/styles.css) so mobile overrides still read cleanly.

### 2. Repositioning elements

- **VisBug Move (`V`):** Select an element and use the Left/Right arrow keys to reorder it among its DOM siblings (for example buttons in `.collection-toolbar` or `.topbar-utilities`).
- **DevTools Elements / Styles:** Drag-and-drop nodes in the **Elements** tree to test sibling order, or click the `flex` / `grid` badge in **Elements** or **Styles** to adjust alignment (`justify-content`, `align-items`, `gap`, `order`) visually.
- **Avoid pixel-nudge traps:** Do not rely on VisBug's **Position** tool (`top`/`left`) or `transform: translate(...)` as final layout CSS. Pixel nudges move paint position without reflowing siblings, breaking keyboard tab order and responsive wrapping. If you use **Position** as a quick visual sketch, tell the LLM where the element belongs in the flow so it writes real Flex/Grid rules in [`src/styles.css`](../src/styles.css) or updates JSX order.

### 3. Removing unnecessary empty space

- **VisBug:** Use **Margin** (`M`) and **Padding** (`P`) to shrink outer or inner spacing on containers, toolbars, headings, and panels.
- **DevTools alternative:** Inspect the **Styles** box-model diagram and adjust `padding`, `margin`, `gap`, or `min-height` (common spacing levers include `.topbar`, `main`, `.collection-navigation`, `.empty-state`, `.dialog-body`, and `.table-scroll`).

## Capturing changes for handoff

Browsers record stylesheet edits and DOM edits differently:

- **DevTools Styles rule edits** (editing an existing CSS rule or adding a `+` rule) are tracked automatically by Chrome DevTools **Changes** as a unified CSS diff.
- **VisBug edits** mutate inline `style` attributes directly on DOM nodes (and reorder DOM siblings)—**they do not appear in DevTools Changes**.

Capture whichever path you used before refreshing the page:

### Path A: DevTools Changes diff (DevTools Styles edits)

1. Press `Ctrl+Shift+P` (or `Cmd+Shift+P` on macOS) inside DevTools and run `Show Changes`.
2. Copy the unified CSS diff for `src/styles.css` (and `inspector-stylesheet`, if used).

### Path B: VisBug JSON export (VisBug inline-style edits)

Open the DevTools **Console** and run this read-only snippet. It captures the active route, viewport, theme, and every element inside `#root` with inline CSS properties (excluding runtime `--*` custom properties and VisBug's own overlay), then copies compact JSON to your clipboard:

```js
(() => {
  const pathOf = el => {
    const parts = [];
    for (let cur = el; cur && cur.id !== 'root' && parts.length < 4; cur = cur.parentElement) {
      const tag = cur.tagName.toLowerCase();
      const cls = [...cur.classList].filter(c => !c.startsWith('visbug')).slice(0, 2).join('.');
      parts.unshift(cur.id ? `#${cur.id}` : cls ? `${tag}.${cls}` : tag);
    }
    return parts.join(' > ');
  };
  const edits = [...document.querySelectorAll('#root [style]')]
    .map(el => ({
      selector: pathOf(el),
      text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50),
      style: Object.fromEntries(
        [...el.style]
          .filter(p => !p.startsWith('--'))
          .map(p => [p, el.style.getPropertyValue(p)]),
      ),
    }))
    .filter(item => Object.keys(item.style).length > 0);
  const out = {
    route: location.hash || '#/resources',
    viewport: `${innerWidth}x${innerHeight}`,
    theme: document.documentElement.dataset.theme || 'dark',
    edits,
  };
  if (typeof copy === 'function') copy(out);
  console.log(JSON.stringify(out, null, 2));
  return out;
})();
```

If you reordered elements in the DOM (with VisBug **Move** or DevTools **Elements** drag-and-drop), select the moved element in **Elements** (so it becomes `$0`) and run this companion snippet in **Console** to capture the new sibling order:

```js
copy([...$0.parentElement.children].map(c => `${c.tagName.toLowerCase()}${c.className ? '.' + [...c.classList].join('.') : ''}: ${(c.textContent || '').trim().slice(0, 30)}`));
```

## LLM handoff prompt template

Paste the captured diff or JSON into this template—no prose re-explanation needed:

```text
Apply these live visual edits cleanly to KLEVER Academy.

Context:
- Route: <#/resources | #/practice | #/arena>
- Viewport: <width>x<height>
- Theme checked: <dark | light>
- Optional screenshots: <attach before/after if helpful>

Captured edits (DevTools Changes diff or VisBug JSON):
<paste unified CSS diff or JSON here>

DOM sibling order (only if elements were moved):
<paste sibling-order array or 1-line note here; otherwise omit>

Constraints:
- Map style changes into src/styles.css, reusing existing CSS custom properties (--canvas, --surface, --ink, --muted, --line, --accent, etc.) and preserving the compact Grakata-derived visual style.
- Keep both dark and light themes working and preserve responsive breakpoints (@media queries in src/styles.css).
- Translate any position/translate/margin nudges into clean Flexbox/Grid layout or spacing rules—do not use absolute positioning or transform hacks.
- Edit component JSX only if DOM element order changed.
- Run npm run build and npm test (plus npm run test:server if server/data touched) to verify.
```
