# Admin console: what is translated, and what is not

Written 21 December 2026. This is the record of the console's language state, so the
next person does not have to re-measure it.

## How the console translates today

The shell and every string rendered by `assets/js/admin.js` go through one of two
mechanisms:

- `t('English', 'العربية')` in `admin.js` (line 79). 89 call sites use it.
- The phrase dictionary in `assets/js/i18n.js` (`DICT`), applied by a `MutationObserver`
  that walks nodes as they are added. Anything that reaches the page later — dialogs,
  toasts, table rows, empty states — is translated only if its exact text is a key in
  that dictionary.

The console's own navigation and section names are already Arabic through the second
mechanism. The gap was everything rendered after load.

## Counts, measured 21 Dec 2026

Strings extracted from `assets/js/admin.js` and `admin-portal.html`, in the surfaces a
person actually reads:

| Surface | Unique strings | Already translated | Added this pass |
| --- | --- | --- | --- |
| Dialog fields (titles, bodies, buttons, labels) | 105 | 61 | 44 |
| Toasts | 42 | 30 | 12 |
| Rendered template text | 295 | 132 | 163 |
| Input placeholders and aria labels | 53 | 22 | 31 |
| Static page text and attributes | 45 | 36 | 9 |
| **Total** | **540** | **279** | **261** |

The 261 added entries are merged into `DICT` at the end of `assets/js/i18n.js`, with a
comment saying why they live there rather than in `admin.js`.


## Dialogs and drawers needed a code change, not just dictionary lines

The console marks its modal and drawer with `data-no-i18n`, deliberately: the page-wide
dictionary pass must not walk a form while the operator is typing in it. That means a
dialog's copy was never translated no matter how many dictionary entries existed, which
is why the first attempt at this — adding 261 entries — left "Delete this listing?"
English on screen.

The fix is one place, not 105 call sites: `arPhrase()` in `admin.js` translates the
title, body HTML and button labels inside `modal.show()` and `drawer.show()`, reading the
same dictionary through `window.LUMINA_PHRASES`, which `i18n.js` now exposes. A string
with no entry stays exactly as written rather than becoming half-Arabic.

Two rules for the next person:

- New dialog copy needs an entry in the dictionary merge block at the end of `i18n.js`.
  Nothing else.
- Overrides go **inside** that merge block. Inserting them after it, at the next `});` in
  the file, lands inside a function and breaks the whole dictionary — the site then serves
  an untranslated storefront. That happened once on 21 Dec and was fixed in the next
  commit.

## Deep-form labels: done, verified 22 Dec 2026

This section said "not done" and was wrong by the time it was written. The form labels
inside the long editing panels — the product, material, supplier, workshop and payment
forms, their help text, their placeholders and their validation sentences — are
translated and live. They were verified on the deployed console on 22 Dec by opening the
edit-listing drawer in Arabic and reading it: every field label on that drawer is Arabic.

What is still English is a narrower thing, and it is not a missing dictionary entry: the
titles the console composes at runtime, such as "Edit listing #60001", "Record payment ·
<name>" and "Verify <name>". The words around the value are Arabic; the assembled title
is not, because a dictionary key has to match a whole text node and these are built by
concatenation. Fixing them means changing the code that composes the title to use the
translation function, not adding lines to the dictionary. That is a code change for a
later pass, and it is the one gap a reader will still see on an otherwise Arabic screen.

The distinction matters to the owner: an untranslated label he can live with, a wrong
Arabic word he cannot. So when a string is added here, it must be checked as a word, not
merely as a translated one.

## Known limitation of the dictionary approach

A string is translated only when a text node matches a dictionary key exactly. Two kinds
of copy therefore cannot be fixed by adding entries, and need a code change instead:

- sentences built by concatenation, such as `"Listing " + id` or `"Being made by " + name`
  (the fragment translates, the assembled sentence does not)
- sentences with a value in the middle, such as `"Revenue counts an order only once it is "`
  followed by a status word

Those are listed here so they are not mistaken for missing dictionary lines.
