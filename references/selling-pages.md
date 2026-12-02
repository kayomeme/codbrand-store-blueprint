# Selling pages — the anatomy of each page and overlay a shopper buys through

What goes where on the pages that sell: the order of the blocks, what sits next to the buy button, the rhythm of the
space between them, the tap targets, and what changes between a phone and a computer. Read it in phase 5, before you
write the product, listing, cart, checkout, thank-you, search and header designs; the live check (phase 10) measures
what can be measured, and `handover.mjs` fails a buy box out of order (its check 30). The keys that set each order or
space are on each design's doc page (`/docs/{type}_global_settings`): read them there, never from memory.

**A store departs from a rule only when the merchant chose it**: ask in plain words (what the rule gives the shopper,
what the departure costs), and record the answer in the blueprint's `anatomy` (`blueprint-format.md`) with the rule's
id. Rules are learnt from WooCommerce, Shopify, Material, Apple's guidelines and Baymard's checkout and product-page
research; where a rule differs from them on purpose, it says why.

## The four spacing words — the store's own steps

| Word | Between | Example |
|---|---|---|
| **Small** | the parts of ONE thing | an option group's name and its options; stars and their count; a photo and its card text |
| **Item** | the parts of one group | two option groups; two fields; two cart lines; two delivery options |
| **Group** | the groups of a box | price → facts → options → offers → the order button |
| **Above block / Above section** | sections of a page | the buy box → "you may also like" |

Always the store's Spacing designs (`spacing.md`), never a px. Inside is smaller than between (L3): a group's parts
closer to each other than to the next group.

## Product page — the buy box, top to bottom

Phones show one column in the block order; computers show the gallery column and the buy box (the info column), with
optional rows above and under both. **Rule ids** in brackets are what `handover.mjs` checks and what a departure names.

| # | Block | Rule | Why |
|---|---|---|---|
| 1 | tag / eyebrow | above the title, Small between — that space is the **title's** space above | it labels the title |
| 2 | title | one per page (the page's h1) | — |
| 3 | stars + count | right under the title, as one link to the reviews; its 44px line box is the tap area, so no space above it **[stars-under-title]** | WooCommerce prints the rating between the title and the price |
| 4 | price (+ sale countdown) | under the stars; with no stars the same step under the title — its space above is a step, **never None** **[price-space-above]**: the stars show only on a product with a rated review, and the quick view and the options panel use the same key | a price against its title reads as one line |
| 5 | short facts (specs, notes) | a Group step under the price, **never between the stars and the price** **[stars-under-title]** | the price answers the first question |
| 6 | options | a Group step above the first group; Item between groups; Small inside one; each option a 44px tap area on phones | one group per option type |
| 7 | quantity offers | a Group step; a "most popular" chip hanging over a tile's top keeps clear of the block above; on phones an odd number of tiles in the grid look becomes one row to swipe, scrolled to the chosen tile | — |
| 8 | product upsell | **before** the order button, as tick lines that ride with the order — never a set or cards with an add button of their own **[upsell-before-button]**; ticks start unticked | the tick is seen before the button is pressed; pre-ticked extras are refused by EU law |
| 9 | the order button | the buy box's full width, at least 48px tall, the buy box's **one** filled button (with a second "order now" button on, only one of the two is filled) | Material: a filled button completes a flow; one primary action per section |
| 10 | reassurance (delivery, cash on delivery, returns) | right after the button, outside it: computers three in a row (a fixed three columns, never an auto-fit grid), phones as lines | Baymard: delivery and return facts near the buy section, not inside it |
| 11 | reviews | computers: in the buy box after the reassurance **[reviews-in-buy-box]**, as a one-card slider with the summary above the cards; phones: after the descriptions | a cash-on-delivery shopper decides at the button: trust belongs there. WooCommerce and Shopify put reviews under both columns — this store departs on purpose |
| 12 | descriptions (collapsible) | computers in the gallery column, phones after the buy box; the buy box then sticks, not the gallery | — |
| 13 | "you may also like" | after the page's last block, full width under both columns, a section step above it (the store's own design of that size when the shipped ones stop short) | — |

## The same block on every surface

The quick view, a listing card's options panel and the sticky bar draw the product page's blocks with the product
design's spaces. So **a change to one block's space is a change on every surface that draws it**: after it, run the
live check on the product page, a listing (it opens the quick view and the options panel) and look at each strip. A
price set 0 under the stars touches the title in the options panel, which shows no stars. Exceptions: the quick view's
order button is always in its footer, and tick add-ons never ride a quick view.

## Listing card

Photo → title → stars with their count → price → the options the card shows → its button. Every space inside the
card Small; cards a Grid step apart both ways; a fixed column count per device (two on phones). The card's button is
outlined or tonal — the product page keeps the one filled button. A product with a required option the card does not
show opens the options panel, never adds without it. A button on the photo is for computers; on phones keep it in
the card body, at least 44px, an icon-only one named. Badges on the photo keep one distance from its edges (L8). A
sold-out card shows no active add.

## Quick view and the options panel

**Quick view:** photos → title → stars → price → a link to the full product page, visible without scrolling → short
facts → options → offers → the order button in its footer. It opens centred, the page dimmed behind it; its ✕ and
controls at least 44px on phones.
**Options panel** (a card's add button, for a product with options): title → price (a Small step under it) → options
(Item between groups) → the button → the back-in-stock form. No stars, no description.

## Cart — drawer and page

Title and ✕ → lines → the footer pinned at the bottom: the subtotal with "delivery is added at checkout", then one
filled checkout button ("continue shopping" secondary). A line: photo → name and its options by their names → price
at the line's end → quantity stepper and remove (each 44px on phones, remove named with the product). The coupon
behind a link (Baymard: a visible code field sends shoppers off to hunt for codes). The cart page's title is the
drawer's title.

## Checkout — pop-up and page

| Part | Rule |
|---|---|
| summary | in the pop-up and on phones first, one tinted card (lines, totals — seen: L2), a line's price at its end; on the page at tablet and computer widths a column beside the form, both with the same space above so they line up |
| delivery options | computers: the name and its description on one line when the row has room, the price at the end; phones: name, badge and price on line 1, the description full width under them. The whole row is the tap target (44px); options an Item step apart (0 when drawn as table rows sharing a border) |
| form fields | the label above each field; at least 48px tall; the icon and the value in the field's middle (L2: equal space above and below, ±2px); fields an Item step apart; two half-width fields side by side only on computers |
| order button | pinned at the pop-up's bottom with the total in its words — the checkout's one filled button |
| header | one thing beside the ✕: the instruction as a title, or the logo |
| paid extras | unticked; an Item step above them, Small between them |

## Thank-you page

Thanks with the first name and the order number → the confirmation step when the store asks one (the page's one
filled button, 48px) → the order's timeline → what was bought → totals → delivery details → the offer, last: at most
three, the decline under the accept button, quieter but easy to see. Phones one column; computers a main and a side
column. Blocks a Group step apart; the page a block step under the store's header (its space above ships None).

## Search

On phones an icon (or a field that only opens the panel) in the header; the panel opens under the header with its own
field and its clear ×. While empty: popular searches; then at most 8 suggestions (Baymard: 4–8 on phones), each row
photo · title · price in the listing card's order. The panel's ✕ never within 4px of the field (L1), 44px on phones.

## Phone menu

☰ at the start of the bar, 44 × 44, named "Menu" when it shows no word. The list opens full width on a solid
background, each row at least 44px tall: categories → pages → account, language and social at the end; a sub-menu as
its own panel with a back row naming its parent. Keep the main categories visible as a swipe row under the bar too
(Nielsen Norman Group: hidden navigation is used far less than navigation in view). Every header icon a 44px tap area.

## Controls and overlays, everywhere

- **Tap targets:** 44 × 44 on phones (Apple), 48 for the main buttons and fields (Material), never under 24 (WCAG
  2.5.8). The live check measures them.
- **A ✕ on a panel's corner** never within 4px of the panel's content at any size, readable over any backdrop (its own
  background), a 44px tap area on phones.
- **One line of content sits in its box's middle** (L2): equal padding top and bottom, and a minimum height that
  centres it — never one that leaves its extra space under the content.
- **A row of N equal boxes in a narrow column:** a fixed column count per device, never an auto-fit grid that leaves
  one box alone on its row.
- **Every overlay is a dialog:** focus moves in, Escape and its ✕ close it, focus returns to what opened it.

## Shared designs — read the uses before you restyle one

A design preset (a button, an icon, a card) is often used in several places, and editing it moves every one of them —
an icon design made bigger for one handle also grows the search panel's ✕ that uses it. Before you change one: run
`node scripts/preset-uses.mjs <site-url> <api-key> <preset id>` — it reads the preset's `is_system` and `used_count`
and lists every design setting pointing at it. **More than one use: make a copy for the one place and point that place
at it**; edit the shared one only when every use wants the change (`/docs/settings_vs_presets`).
