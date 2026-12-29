<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

- Never add `Co-authored-by: Claude` or any Claude attribution to git commits, PR descriptions, or commit trailers.

## UI/UX & Design System Rules

### Stack & Documentation Lookup

- Always check up-to-date library, component, and API documentation via **Context7** before implementing or modifying code.
- Always use **shadcn/ui** as the primary UI component library.
- Always use **Animate UI** for animated primitives and interactive motion components.

### Laws of UX (Mandatory)

Apply these principles on every screen and interaction:

- **Hick's Law:** Simplify choices and minimize decision overhead.
- **Fitts's Law:** Make primary targets/CTAs large and easy to reach.
- **Jakob's Law:** Follow familiar, standard UI patterns and layouts.
- **Miller's Law:** Chunk content and navigation into 5–7 groups.
- **Gestalt Principles:** Group related elements visually (proximity, common region).
- **Tesler's Law:** Absorb unavoidable complexity inside the system, not on the user.
- **Aesthetic-Usability Effect:** Maintain clean, cohesive, polished visuals.
- **Doherty Threshold:** Keep system response under `400ms`; show skeletons or progress feedback for longer operations.
- **Von Restorff Effect:** Make only the single primary action visually distinct.

### Visual Geometry, Depth & Color

- **Concentric Border Radius:** When nesting rounded elements, set `innerRadius = max(0, outerRadius - padding)`.
- **4-Point Spacing System:** Use multiples of `4px` (`4, 8, 12, 16, 20, 24, ...`) for all spacing, padding, and gaps—no arbitrary values.
- **3-Layer Depth Rule:** Combine (1) a soft ambient shadow, (2) a tighter contact shadow, and (3) a subtle edge highlight so flat elements carry natural depth.
- **Dark-Mode Surface Elevation:** Step surfaces progressively lighter to bring closer layers forward and establish hierarchy without heavy shadows.
- **60-30-10 Color Rule:** Balance compositions with 60% dominant, 30% secondary, and 10% accent color.

### Borders & Dividers (Fewer Lines, Cleaner UI)

- **Space Over Borders:** Replace dividing lines between groups with whitespace (e.g., a `24px` gap separates better than a `1px` border).
- **Background Shift Over Borders:** Swap lines for subtle surface shifts (e.g., `zinc-900` over `zinc-950`) to group rows cleanly.
- **One Divider Per Level:** Never combine a card border with bottom borders on every row inside it—pick one to avoid double edges.
- **Subtle Dividers:** When a line must stay, drop it to `6–8%` opacity so it guides without shouting.
- **Inset Row Dividers:** Start row dividers at the text edge, not under leading icons, keeping icons aligned as one column and the list as one block.
- **Data Tables:** Keep columns strictly aligned; column alignment already separates data without extra vertical lines.
- **Save Borders for State:** Reserve visible borders for focus, selection, or active states confirming user action.
- **Edge Case — Inputs:** Form inputs must keep a visible border (so they don't look like plain text) with at least a `3:1` contrast ratio.

### Motion & Animation

- **Shared Element:** Tapped items expand and transition smoothly into the next screen/view.
- **Spring Physics:** Use physics-based springs (slight bounce, natural settle) instead of flat linear eases.
- **Morph Transitions:** Morph elements directly into their next state (e.g., button → loading → checkmark).
- **Stagger:** Sequence item entrances with a `40ms` delay so lists feel fluid.
- **Layout Animation:** Glide items smoothly to their new positions rather than snapping/jumping.
- **Rolling Numbers:** Animate numeric updates with rolling digits.
- **Asymmetric Timing:** Enter in `250ms`, exit faster in `150ms`.
- **Reduced Motion:** Respect `prefers-reduced-motion` by replacing large movements with subtle fades.
