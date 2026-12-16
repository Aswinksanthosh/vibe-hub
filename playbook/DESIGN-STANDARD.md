# Design standard for the owner's pages (phone first)

For every page or app UI the AI builds or changes. Short on purpose. The owner uses pages on a phone, over Tailscale, so the phone is the main screen.

## The floor: these must pass before you say "done"

1. **Phone width.** Open the page at 390 px wide (a real browser, not just reading the CSS). No sideways scroll, no text cut off, no stacked single letters.
2. **Readable.** Body text contrast at least 4.5:1 against its background. Normal text at least 16 px. Inputs 16 px or more (smaller makes phones zoom in).
3. **Tappable.** Every button, link and control at least 44 px high and wide, with space between neighbours. A small button must not get stretched full width by a general rule.
4. **Scrolling works.** Never let a touch on a normal row start a drag or an action. Dragging starts only from a small handle, and a long page must scroll with the thumb.
5. **Focus and keys.** A visible focus ring, and the page works with a keyboard.
6. **Motion.** Animation is short and respects `prefers-reduced-motion`. Nothing flashes.
7. **Honest content.** No invented facts, numbers, names or reviews. No fake "live" data.
8. **Dark and light.** Colours come from named tokens (CSS variables), not scattered values. If the page has a dark mode, test both.

## Defaults to avoid (the "AI look")

- Purple-to-blue gradients, the same rounded cards nested in cards, an icon tile above every heading, grey text on coloured backgrounds, one font for everything, pill buttons everywhere. Choose a look on purpose and keep it the same across the whole page.
- Walls of text. Prefer short sentences, one idea per card, the important thing first.

## How to check (do this, then say what you saw)

- Take screenshots at 390 x 844 (and a desktop width) with a headless browser, look at them, and fix what you see. Measure, do not guess: button widths, scroll width, contrast.
- Click through the real flow once: open, add, edit, delete, reload.
- Say what the check does NOT cover. A headless browser is not a real phone: touch dragging, Low Power Mode, the keyboard covering inputs and slow networks need the owner's phone.

## Tools (ideas to borrow, not to install blindly)

The `Repos` list in vault-01 has design checkers (for example Hallmark's audit mode). They are written for marketing sites. Read a skill before installing it, and never install one into a project that holds private data. This file is the standard; the tools only help to check it.
