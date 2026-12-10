# Full campaign: a second machine, 30 repetitions, three dataset sizes

*Benchmark campaign, weeks 8–9 of 12. Machine B: a laptop with an Intel Core i7-13700H (14 cores / 20 threads), 23.6 GB of memory, Windows 11, on AC power. Machine A is the AMD Ryzen 7 6800HS laptop of the [week-7 pilot](03-week-7-campaign-report.md).*

## Summary

The pilot left two questions open: do its conclusions hold on another processor, and do they depend on the amount of data? Three campaigns on machine B answer them, with 1,390 measured runs. Every run returned the reference result.

1. **The conclusions hold on both machines.** Of the 22 comparisons with a baseline, 21 reach the same verdict, one is significant on machine A only, and **none is reversed**.
2. **Indexes pay at every size tested.** At 1,000 queries, the B+-tree uses 63 %, 87 % and 79 % less energy than a full scan on 0.5, 2 and 8 million rows.
3. **More threads still cost more energy.** The single-threaded hash join stays the most frugal join on 2 and 8 million orders. On 0.5 million, the runs are too short to separate the variants.

| Campaign | Data | Repetitions | Measured runs | Valid | Purpose |
|---|---|---|---|---|---|
| `20261210-163148-full` | medium (2 M orders) | 30 | 870 | 870 | all five studies |
| `20261210-160435-full` | small (0.5 M orders) | 20 | 260 | 260 | joins and indexes |
| `20261210-161253-full` | large (8 M orders) | 20 | 260 | 260 | joins and indexes |

## Do the conclusions hold on another machine?

The joules themselves are not compared: the two processors differ, and so do their counters. What is compared is each variant's energy change against the same baseline, and whether that change is significant.

| Question | Variant vs baseline | Machine A (10 runs) | Machine B (30 runs) | Same verdict? |
|---|---|---|---|---|
| Storage format | Parquet + Snappy vs CSV | −56 % | **−38 %** [−45, −30] | yes |
| | Parquet, uncompressed vs CSV | −54 % | **−40 %** [−44, −33] | yes |
| | JSON lines vs CSV | +262 % | **+187 %** [+155, +217] | yes |
| | CSV + Zstd vs CSV | +11 % | +15 % [+6, +26], p = 0.06 | **no**: not significant on B |
| Text search | Inverted index, 1 query vs scan | +91 % | **+121 %** [+99, +152] | yes |
| | Inverted index, 100 queries vs scan | −96 % | **−94 %** [−94, −93] | yes |
| Streaming | Incremental panes vs recompute | −80 % | **−69 %** [−73, −62] | yes |
| | HyperLogLog vs recompute | −44 % | **−20 %** [−27, −5] | yes |
| Indexing | B+-tree, 1,000 queries vs scan | −81 % | **−87 %** [−88, −85] | yes |
| | Hash index vs B+-tree, 100,000 queries | +593 % | **+778 %** [+692, +821] | yes |
| Joins | Hash join, 8 threads vs 1 thread | +44 % | **+56 %** [+36, +73] | yes |
| | Sort-merge, 1 thread vs hash join, 1 thread | +104 % | **+36 %** [+19, +64] | yes |

Brackets are 95 % confidence intervals. The verdict uses Mann–Whitney with Holm correction at p < 0.05, so an interval that excludes zero can still be a non-significant result, as for CSV + Zstd.

* **The direction transfers, the size does not.** The energy changes rank almost identically on the two machines (Spearman ρ = 0.95), but a saving of 56 % on one is 38 % on the other. A recommendation should name the better option and treat its percentage as specific to the machine.
* **The recommended option is the same in 7 of 8 cases.** The exception is storage: Parquet + Snappy on A, uncompressed Parquet on B. They are within noise of each other, so the advice is simply "use Parquet".
* **An index repays its energy at similar points.** The inverted index needs about 5 queries (3 on A) and the B+-tree about 88 (149 on A).
* **One nuance on approximation.** On B, the 10 % sample uses 11 % less energy than the exact incremental method, for a 15.5 % error. On A it saved nothing.

## Does the amount of data change the conclusions?

Energy against the baseline of each size. "Tie" means not significant.

| Study | Variant | Small (0.5 M) | Medium (2 M) | Large (8 M) |
|---|---|---|---|---|
| Indexing, 1,000 queries | B+-tree vs full scan | −63 % | −87 % | −79 % |
| | Hash index vs full scan | −44 % | −76 % | −72 % |
| Indexing, 100,000 queries | Hash index vs B+-tree | +283 % | +778 % | +661 % |
| Joins, vs hash join on 1 thread | Hash join, 2 threads | tie | +41 % | +20 % |
| | Hash join, 4 threads | tie | +53 % | +30 % |
| | Hash join, 8 threads | tie | +56 % | +39 % |
| | Sort-merge, 1 thread | tie | +36 % | +75 % |
| | Sort-merge, 8 threads | tie | +40 % | +27 % |

* **Indexes:** the best index is the same at all three sizes. The B+-tree repays its construction after roughly 90 to 185 queries, with no clear trend with size.
* **Threads:** the pilot suspected that the energy penalty of extra threads would shrink on larger data. The estimates go that way between 2 and 8 million orders, but their confidence intervals overlap, so this is a hint and not a result. The penalty does not disappear.
* **Speed against energy:** on 8 million orders, sort-merge on 8 threads is the fastest join (−14 % time) and uses 27 % more energy than the single-threaded hash join.
* **Small data:** these joins last about 0.05 s. Their energy varies too much from run to run to rank the variants, so the ties mean "cannot tell", not "equal".

## Hardware counter or software estimate?

On machine B, the CPU-time × TDP model ranks runs much like the hardware counter (Spearman ρ = 0.89). It reads only 0.16 times the measured dynamic energy, and significantly reverses 2 of the 39 pairs that the counter separates. As on machine A, **every reversal involves multi-threaded joins**. A software estimate is fine for spotting large differences, not for choosing a number of threads.

## Can these numbers be trusted?

* **Other ways of computing them give the same direction.** The energy changes were recomputed with the lowest idle power seen (5.2 W), the highest (10.8 W), no idle subtraction at all, and without the runs that had background activity. All 22 changes kept their sign. The smallest saving, HyperLogLog, is the most sensitive: between −8 % and −27 %.
* **Background activity:** 117 of the 870 runs (13 %) were flagged; they are kept in the results. Idle power drifted by 5.6 W.
* **A first full campaign was discarded** (`20261210-123424-full`). The laptop's lid was closed twice, which puts Windows to sleep whatever the program asks, and three runs were interrupted, one for more than 90 minutes. About a quarter of it also ran on battery. It was repeated entirely on AC power. Its results reversed no conclusion, but it was too noisy to confirm the join results.

## Limitations

* Both machines are laptops running Windows 11. **A Linux machine has not been measured.**
* The machines ran different power plans (Turbo on A, Balanced on B) and repetition counts (10 and 30).
* Machine B mixes performance and efficiency cores, and Windows chooses which one runs each task. The core type is not recorded.
* Long runs draw less power than short ones on machine B: the full scan averages 27 W on medium data and 16 W on large data. Energy therefore does not grow in proportion to the data, and percentages at different sizes should be compared with care.
* The data-scale study covers joins and indexing only, on one machine.
* Only the processor package is measured: not memory, storage or the screen.

## Reproduce

```bash
greenbench run --preset full                                   # about 40 minutes on machine B
greenbench run --preset full --repetitions 20 --warmups 2 --scale small --studies join-algorithms,indexing
greenbench run --preset full --repetitions 20 --warmups 2 --scale large --studies join-algorithms,indexing
python -m greenbench.analysis.compare results/20261104-014744-standard results/20261210-163148-full
```

On a laptop, stay on AC power and keep the lid open until the campaign ends.

Full tables: `report.md` in `results/20261210-163148-full/` (medium), `results/20261210-160435-full/` (small) and `results/20261210-161253-full/` (large).
