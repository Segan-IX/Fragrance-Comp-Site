# AI logic

## Interpreting requests
The model reads the question and picks tools. The instructions are `INSTRUCTIONS` in
`worker/src/index.js`: answer only from tool results, say "not recorded" for missing
fields, make no longevity or price claims, plain text, short.

## Searching
- `search_perfumes` uses the site's own search (name, brand, exact note, close spelling).
- `find_perfumes` uses the site's filter. All notes and accords asked for must be present.
  Names are matched ignoring capitals and accents. An unknown value returns close matches.
- With accords, records where those accords are most prominent come first, then those with a
  year and perfumer. This is a listing order, not a quality score.

## Recommendations
- From preferences: `find_perfumes`.
- From a reference perfume: `similar_perfumes`, which is the unchanged engine score
  (notes 35, accords 30, family 20, concentration 10, release 5; unknowns rescaled).
- "Similar but more floral": the best 300 matches, keeping those with the floral accord.

## Comparisons
`compare_perfumes` returns both full records, the notes all share and the engine score.

## Context
The browser keeps the conversation, including tool results, and sends it each time.
Whole old questions are dropped once it grows past 60,000 characters. Reloading or
"New chat" clears it.

## Grounding
The model ends answers with `SHOW: id, id`. Cards are built only for ids that a tool
actually returned, from the catalogue record, so a made-up perfume cannot get a card.
**The sentences themselves are still written by a model and can be wrong.** Instructions
reduce this; they cannot guarantee it.

## Missing data
Empty fields are left out of tool results. The model is told this means "not recorded".
All catalogue entries are unverified; "public" means published and not disputed.
