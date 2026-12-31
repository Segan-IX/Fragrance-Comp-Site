# Data licence

The MIT licence in `LICENSE` does not cover the perfume data.

## Combined data

`docs/data.json`, which merges the two sources below, is shared under
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/):
credit the sources, non-commercial use only, share changes under the same licence.

## Sources

1. **Fragrantica.com Fragrance Dataset** by olgagmiufana1 on Kaggle,
   <https://www.kaggle.com/datasets/olgagmiufana1/fragrantica-com-fragrance-dataset>,
   licensed [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
   Changes: cleaned, deduplicated, names reformatted, merged with the source below and
   converted to JSON; ratings and review text left out.
2. **Scento Perfume Database**, <https://www.scento.com/perfume-database>,
   licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
   Changes: filtered to perfumes with a concentration and all three note levels.
   On its own (the `.csv` and `.sql` files here) it stays under CC BY 4.0.

EDC is not affiliated with Fragrantica or Scento.
