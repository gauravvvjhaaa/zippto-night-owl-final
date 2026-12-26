# Synthetic Pipeline Test Fixture

All files in `tests/fixtures/sample_raw/` are **100% synthetic (`SYN-`) non-sensitive mock records** created exclusively for automated testing of `scripts/buildData.ts` cleaning rules (UTC→IST conversion, city alias normalization, `order_id` deduplication, `-R` refund linking, test/cancelled exclusion, and sufficient-statistic aggregation).

- These files are **never** used to produce `public/data/` or `dist/`.
- They are **not** replacements for the private production `orders.csv` dataset.
- Run locally against a temporary output directory:

```bash
npx tsx scripts/buildData.ts --raw-dir=tests/fixtures/sample_raw --out-dir=/tmp/zippto-fixture-out --fixture
```
