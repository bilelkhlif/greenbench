# Extension: the energy of CNN inference

*Optional extension, outside the four data-processing workloads of the project proposal. Campaign `20261210-104958-full`, run on machine B: a laptop with an Intel Core i7-13700H (14 cores / 20 threads), 23.6 GB of memory, Windows 11, on AC power.*

## Summary

The same question as for joins and indexes, asked of a neural network: if several implementations predict **the same labels**, which one uses the least energy? A small convolutional network classified 1,024 images with 8 configurations, 30 times each after 3 discarded warm-ups: 264 isolated runs. All 240 measured runs were valid.

1. **The textbook "fewer multiplications" algorithms lost.** The plain im2col + GEMM convolution is the most frugal exact option. Winograd uses **62 %** more energy (95 % CI +51 to +75 %), FFT 71 % more and direct convolution 131 % more.
2. **float32 cuts energy by 41 %** (95 % CI 36–45 %) and time by 37 % versus float64. It changed none of the 1,024 predicted labels.
3. **Batching did not save energy here.** Processing one image at a time is the most frugal setting; batches of 8, 64 and 256 use 57–67 % more energy.

**Recommendation:** for this kind of small CPU inference, use im2col + GEMM in float32, and measure the batch size instead of assuming that larger is better.

## What is compared

| Item | Choice |
|---|---|
| Network | 3 convolution layers 3×3 (16, 32, 64 channels), ReLU, 2×2 max-pooling after the first two, global average pooling, linear head |
| Weights | Seeded random convolution features; the linear head is fitted by ridge regression on 2,000 training images |
| Input | 1,024 synthetic 32×32 RGB textures in 10 classes, from a fixed seed |
| Classification accuracy | 88.4 % on the 1,024 images, against 10 % for guessing |
| Implementation | NumPy, one BLAS thread, float64 unless stated |

Training and data generation happen before measurement. The measured region has two phases: `load` (read the model and images) and `infer`.

| Variant | Idea | Exact? |
|---|---|---|
| im2col + GEMM (reference) | Copy every 3×3 patch into a matrix, then one large matrix product per layer | yes |
| Direct | Nine small matrix products per layer on shifted inputs | yes |
| FFT | Multiply in the frequency domain | yes |
| Winograd F(2×2,3×3) | 16 multiplications per 2×2 output tile instead of 36 | yes |
| im2col + GEMM, float32 | Same algorithm in single precision | scored on changed labels |

Exact variants must reproduce the reference labels (checksum), as for every other workload. Batch size must not change the labels either.

## Results

Dynamic energy is the CPU-package energy above idle. p-values are Mann–Whitney U with Holm correction; every difference below has a large effect size (Cliff's |δ| ≥ 0.87).

**Convolution algorithm** (batches of 64)

| Configuration | Energy (J), median [95 % CI] | Δ energy | Duration (s) | Δ duration | p |
|---|---|---|---|---|---|
| **im2col + GEMM** (baseline) | 10.81 [10.48, 11.12] | – | 0.599 | – | – |
| im2col + GEMM, float32 | 6.39 [6.02, 6.83] | **−41 %** | 0.376 | −37 % | < 0.001 |
| Winograd F(2×2,3×3) | 17.57 [16.45, 18.73] | +62 % | 1.139 | +90 % | < 0.001 |
| FFT | 18.51 [17.05, 18.97] | +71 % | 1.131 | +89 % | < 0.001 |
| Direct | 25.00 [23.10, 25.65] | +131 % | 1.547 | +158 % | < 0.001 |

Winograd and FFT are not distinguishable from each other (p = 0.54).

**Batch size** (im2col + GEMM)

| Configuration | Energy (J), median [95 % CI] | Δ energy | Duration (s) | Δ duration | p |
|---|---|---|---|---|---|
| **1 image at a time** (baseline) | 6.46 [5.99, 7.41] | – | 0.485 | – | – |
| Batches of 8 | 10.12 [9.39, 11.14] | +57 % | 0.580 | +20 % | < 0.001 |
| Batches of 64 | 10.81 [10.48, 11.12] | +67 % | 0.599 | +24 % | < 0.001 |
| Batches of 256 | 10.29 [9.92, 10.70] | +59 % | 0.633 | +31 % | < 0.001 |

## Interpretation

* **Counting multiplications does not predict energy.** Winograd needs fewer multiplications, but adds transforms and memory copies, while im2col spends its time in one highly optimised matrix product. An optimised native Winograd could rank differently: the result concerns these NumPy implementations.
* **Why small batches win: a likely cause, not a proven one.** A batch of 64 creates temporary arrays of tens of megabytes. In a separate diagnostic, one im2col run caused about 12,600 memory page faults with one image at a time and about 330,000 with batches of 64. Allocating that memory and no longer fitting in cache both cost energy. The campaign does not separate the two.
* **float32 moves half the bytes** and processes twice as many numbers per vector instruction. With 0 changed labels out of 1,024, the true rate of changed labels is below about 0.3 % (95 % confidence) for images of this kind.

## Can these numbers be trusted?

* **Idle power drifted**, from 6.5 W to 16.6 W, because other programs were open; 52 of the 240 runs were flagged for background load. The conclusions were therefore recomputed four other ways. Each comparison with the baseline kept its direction and stayed significant:

| Check | Winograd | FFT | Direct | float32 | Batch 8 | Batch 64 | Batch 256 |
|---|---|---|---|---|---|---|---|
| As reported (median idle, 9.1 W) | +62 % | +71 % | +131 % | −41 % | +57 % | +67 % | +59 % |
| Lowest idle (6.5 W) | +65 % | +73 % | +135 % | −39 % | +52 % | +58 % | +53 % |
| Highest idle (16.6 W) | +48 % | +54 % | +114 % | −45 % | +101 % | +125 % | +93 % |
| Total package energy, no idle subtraction | +75 % | +77 % | +140 % | −38 % | +34 % | +38 % | +37 % |
| Without the flagged runs | +65 % | +69 % | +132 % | −40 % | +53 % | +65 % | +57 % |

  The directions are solid. The exact size of the batching effect is not: it ranges from about +35 % to +125 % depending on the idle value.
* **A first campaign was discarded.** The laptop entered standby during a run (`20261210-094923-full`), which gave that run a duration of 40 minutes and a meaningless energy value. GreenBench now keeps Windows awake during a campaign, and the whole campaign was run again. The discarded one led to the same conclusions.
* **The software model got the direction right but not the amount.** It agrees with the hardware counter on all 12 pairs the counter separates, but estimates only 0.14 times the measured dynamic energy: it assigns each thread 1/20 of the 45 W TDP, while a single busy core draws far more.

## Limitations

* One machine, one network, synthetic 32×32 images, single-threaded CPU inference in NumPy. Nothing here applies to GPUs, large networks or frameworks such as PyTorch.
* This CPU mixes performance and efficiency cores and Windows chooses where each run executes. Core type is not recorded; randomised order and 30 repetitions spread the effect across configurations.
* Algorithms were compared at batches of 64 only, and batch sizes with im2col in float64 only. Combining float32 with one image at a time was not measured.
* These figures come from machine B and must not be compared in joules with the week-7 campaign, which ran on machine A.

## Reproduce

```bash
greenbench run --preset full --studies cnn-convolution,cnn-batching   # about 12 minutes
greenbench report latest
```

The CNN studies are opt-in: `greenbench run` without `--studies` still runs the data-processing protocol only.

## References

* Jia, Y. et al. (2014). Caffe: Convolutional architecture for fast feature embedding. *ACM Multimedia*. (im2col + GEMM)
* Lavin, A., & Gray, S. (2016). Fast algorithms for convolutional neural networks. *CVPR*. (Winograd)
* Mathieu, M., Henaff, M., & LeCun, Y. (2014). Fast training of convolutional networks through FFTs. *ICLR*.
