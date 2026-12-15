---
name: Ontalpha researcher workbench (Kai demo)
description: A dense desktop workbench for equity researchers, in Kai R0 v2's OntoLog Signal theme.
colors:
  page: "#ffffff"
  surface: "#ffffff"
  soft: "#f0f2f7"
  notice: "#f6f7fb"
  ink: "#10162f"
  ink-2: "#3b4259"
  ink-3: "#535b75"
  ink-disabled: "#6a718a"
  signal-blue: "#2338e8"
  signal-blue-ink: "#ffffff"
  signal-blue-disabled: "#5560b5"
  signal-blue-soft: "#e5e8ff"
  signal-blue-border: "#c5cdff"
  marker-yellow: "#ffd84d"
  ok: "#075c40"
  ok-bg: "#c3f0dc"
  warn: "#8e1f24"
  warn-bg: "#ffd2cb"
  up: "#0f9f6e"
  down: "#d9473a"
  mixed: "#b7791f"
  divider: "#d8dde8"
  border: "#c9cfdc"
  line: "#a9b0c2"
  field: "#8b92a8"
  border-strong: "#5f6780"
typography:
  page-title:
    fontFamily: "Avenir Next, PingFang SC, Microsoft YaHei, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 700
    letterSpacing: "-0.02em"
  card-title:
    fontFamily: "Avenir Next, PingFang SC, Microsoft YaHei, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 700
  section:
    fontFamily: "Avenir Next, PingFang SC, Microsoft YaHei, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 700
  body:
    fontFamily: "Avenir Next, PingFang SC, Microsoft YaHei, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 400
    lineHeight: 1.55
  control:
    fontFamily: "Avenir Next, PingFang SC, Microsoft YaHei, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 600
  label:
    fontFamily: "Avenir Next, PingFang SC, Microsoft YaHei, system-ui, sans-serif"
    fontSize: "11.5px"
    fontWeight: 600
rounded:
  sm: "10px"
  md: "12px"
  lg: "16px"
  pill: "999px"
spacing:
  "2": "2px"
  "4": "4px"
  "6": "6px"
  "8": "8px"
  "12": "12px"
  "16": "16px"
  "24": "24px"
  "40": "40px"
components:
  button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  button-primary:
    backgroundColor: "{colors.signal-blue}"
    textColor: "{colors.signal-blue-ink}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  button-disabled:
    backgroundColor: "transparent"
    textColor: "{colors.ink-disabled}"
    rounded: "{rounded.pill}"
  button-primary-disabled:
    backgroundColor: "{colors.signal-blue-soft}"
    textColor: "{colors.signal-blue-disabled}"
    rounded: "{rounded.pill}"
  tab:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  tab-selected:
    backgroundColor: "{colors.signal-blue}"
    textColor: "{colors.signal-blue-ink}"
    rounded: "{rounded.pill}"
  chip:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.pill}"
    padding: "4px 12px"
  nav-item-active:
    backgroundColor: "{colors.marker-yellow}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "8px 12px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
    padding: "16px"
  data-row:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
  placeholder:
    backgroundColor: "transparent"
    textColor: "{colors.ink-3}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "8px 12px"
---

# Design System: Ontalpha researcher workbench (Kai demo)

The tokens above are normative, and `kai-demo/style.css` declares each one once in `:root`. Use a token, never a raw
value; a value the scale lacks is a change to this file first. This guide covers `kai-demo/` only; the mobile design
has its own look.

## Overview

**Creative North Star: "Signal on White"**

The workbench is a researcher's daily tool: dense, calm and scannable. A white page carries outlined white cards.
Colour is a signal, not decoration: one blue for what you can act on or have chosen, one yellow marker for where you
are, and red and green only for meaning (a warning, a gain, a loss). Everything else is ink on white in four greys.

It follows Kai R0 v2's "OntoLog Signal" theme: the 54px top bar, the 268px left menu, the cards, the pill controls,
the blue and yellow. Layout and control placement follow the mockup. The interface speaks English and Simplified
Chinese, and every rule here has to hold in both.

**Key Characteristics:**
- Flat: depth comes from outlines, never shadows.
- One accent colour, plus a yellow marker for the current page.
- Pills for every control; rounded rectangles for content.
- Three heading levels inside a page: card, section, item.
- Placeholders look unfinished on purpose: outlined and unfilled, never filled like data.

## Colors

Ink on white, with one blue signal and one yellow marker.

### Primary
- **Signal Blue** (signal-blue): primary buttons, the selected tab, the selected chip and side link, the focus ring.
  Its soft tint (signal-blue-soft) is the hover on clickable rows and the fill of a greyed-out primary.

### Secondary
- **Marker Yellow** (marker-yellow): only the current page in the left menu, and the dot on the logo.

### Neutral
- **Ink** (ink): titles and body text, and the 2px rule under a table header.
- **Ink 2** (ink-2): secondary labels, tab and menu text (10:1 on white).
- **Ink 3** (ink-3): lead lines, meta text, notes (6.7:1).
- **Ink Disabled** (ink-disabled): greyed-out controls (4.8:1): lighter than live text, still readable.
- **Soft** (soft): data rows, hover on outlined controls and menu items.
- **Notice** (notice): the fill of a greyed-out field.

### Lines
Four strengths, chosen by role, from lightest:
- **Divider** (divider): rows inside a table, and the lines that frame the shell (top bar, left menu, drawer).
- **Border** (border): card and tile outlines, section rules, label pills.
- **Line** (line): outlined buttons, tabs and chips, and the dashed outline of placeholders.
- **Field** (field): text inputs and selects, at 3:1, the contrast a form field's edge needs.
- **Border Strong** (border-strong): hover on an outlined control.

### Semantic
- **OK / Warn** (ok, ok-bg, warn, warn-bg): "reported" and "differs" pills, and the error panel.
- **Up / Down / Mixed** (up, down, mixed): only the ▲ ▼ ◆ direction glyphs.

**The One Signal Rule.** Signal Blue means "act here" or "chosen". Never use it for decoration, headings or
emphasis.

**The Marker Rule.** Yellow marks where you are, once per screen, in the left menu. Nothing else is yellow.

## Typography

**Font:** Avenir Next for Latin, PingFang SC (then Microsoft YaHei) for Chinese, one stack for both.

**Character:** a clean humanist sans, set small and dense for a desktop tool.

### Hierarchy
- **Page title** (page-title): one per page.
- **Card title** (card-title): the title of a card, with its number (① ② …) where Kai's mockup numbers them.
- **Section** (section): a sub-section inside a card, with a rule under it.
- **Body** (body): default text.
- **Control** (control): buttons, tabs, menu items, rows, notes.
- **Label** (label): pills, chips, meta lines, table headers, the "not in the API yet" tag.

**The 700 Ceiling Rule.** No weight above 700. PingFang SC has no heavier cut, so heavier Latin would outweigh the
Chinese beside it in the same line.

**The Tabular Figures Rule.** Numbers in tables use tabular figures and align right; their headings may wrap, the
numbers never do.

## Layout

A fixed shell: a 54px top bar, a 268px left menu, and a scrolling page up to 1200px wide with 24px padding. Pages
are made of cards: a full-width card, a 2-column grid, or Library and Semantics' 230px column beside a main one.

Spacing comes from one scale (2, 4, 6, 8, 12, 16, 24, 40px), used by meaning:
- **6** between items in a group;
- **12** from a heading to its content, and between blocks;
- **16** between cards and inside a card's edge;
- **24** between sub-sections and between columns inside a card.

Cards in one row share a height; card headers share a minimum height so titles line up. Columns inside a card stack
when the card is narrower than 720px. Below 960px the left menu hides and grids become one column; below 640px the
top bar drops its mode pill and "Viewing as" label.

**The Group Rule.** Space separates groups before lines do: the gap between groups must be clearly larger than the
gap inside them.

## Elevation & Depth

Flat. There are no shadows at rest. Depth is the outline of a card on the white page. The only overlays are the Ask
drawer and the note dialog, over a dark scrim; the only ring is the focus ring and the brand ring of a focused card.

**The Flat Rule.** One elevation signal per surface, and here it is the outline. Don't add a shadow to a card.

## Shapes

Pills (fully round) for everything you press or pick: buttons, tabs, chips, selects, menu items, label pills.
Rounded rectangles for content: data rows, notes and fields (10px), tiles (12px), cards and dialogs (16px). Solid
outlines for real things, dashed outlines for placeholders and empty states.

**The Dashed Means Not Yet Rule.** A dashed outline means "nothing here yet" or "not built yet". Real data is never
dashed.

## Components

### Buttons
- **Shape:** pill.
- **Default:** white with a Line outline; hover fills Soft and darkens the outline to Border Strong.
- **Primary:** Signal Blue fill, white text; one per area at most.
- **Small:** label size, for buttons inside a card or row header.
- **Greyed out (not in the API yet):** transparent with Ink Disabled text; a greyed primary keeps a soft blue fill.
  A click shows a toast that names the endpoint or decision it waits for.

### Tabs and chips
- **Tabs** switch a page's view: control size, Line outline, the selected one filled Signal Blue.
- **Chips** filter within a view: one size smaller than tabs, so the two levels never look alike.

### Cards
- **Corner:** 16px. **Background:** white. **Border:** Border. **Padding:** 16px. **Shadow:** none.
- **Header:** the card title on the left, its controls on the right, staying right when they wrap.

### Sections inside a card
- A Section-size heading with a Border rule under it and its control on the right, then its content 12px below.
  Sub-sections stack 24px apart, or sit side by side as columns 24px apart.

### Rows, notes and empty states
- **Data row:** Soft fill, 10px corner; a clickable row turns signal-blue-soft on hover.
- **Placeholder row, "not in the API yet" note, empty state:** no fill, dashed Line outline, Ink 3 text. A note
  starts with a small label pill ("Not in the API yet" / "API 尚未提供"). Show the label on its own line in columns
  narrower than 280px.

### Inputs and selects
- **Style:** white, Field outline (3:1), 10px corner (selects are pills). **Focus:** the outline turns Signal Blue,
  and keyboard focus adds a 2px blue ring.
- **Greyed out:** Notice fill, Line outline, Ink Disabled text.

### Navigation
- **Left menu:** menu items are pills in Ink 2; hover fills Soft; the current page is Marker Yellow with bold Ink.
  Group titles sit above their items.
- **Top bar:** logo, product name and mode pill on the left; language, who you are, Ask and Paste a note on the
  right.

### Review items
- A data row (Soft fill) per proposal: the record type in bold, its kind as a pill (Signal Blue for a record), a
  Warn pill when it needs the analyst, its fields as a label/value list (labels in Label size, Ink 3), then who
  proposed it and when, then a reason field with a small primary Accept and a small Discard.

### Tables
- Label-size headers over a 2px Ink rule; rows separated by Divider lines; 8px × 12px cells; numbers right-aligned
  in tabular figures; a caption line above (company and currency, with its status pill).

## Do's and Don'ts

### Do:
- **Do** take every colour, size, weight, radius and space from a token in `style.css`; add the token here first if
  it's missing.
- **Do** pick a line strength by role: Divider inside, Border around content, Line around controls, Field around
  text inputs.
- **Do** keep every screen readable in both English and Simplified Chinese, and add each new label in both.
- **Do** give text at least 4.5:1 against its background, and greyed-out labels at least 4.5:1 too.
- **Do** use a section heading with a rule for any group inside a card.

### Don't:
- **Don't** add shadows, gradients or a coloured bar down one side of a box.
- **Don't** use weights above 700.
- **Don't** fill a placeholder like data, or dash an outline around real data.
- **Don't** use Signal Blue or Marker Yellow for decoration.
- **Don't** change the layout or move controls away from Kai's mockup without the product owner's yes.
