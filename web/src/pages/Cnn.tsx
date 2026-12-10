import { ArrowRightIcon, ExclamationTriangleIcon, InformationCircleIcon } from "@heroicons/react/24/outline";
import { motion } from "motion/react";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../api";
import { LineChart } from "../components/charts";
import { CountUp, reveal } from "../components/motion";
import { RecommendationCard } from "../components/RecommendationCard";
import { PageHeader, SectionHead, Skeleton, StatTile } from "../components/ui";
import { durationAxis, energyAxis, fmtDuration, fmtEnergy, fmtNum, fmtPct } from "../format";
import type { Analysis, CampaignSummary, ConfigAnalysis, StudyAnalysis, WorkloadInfo } from "../types";
import { ComparisonTable, GroupCharts } from "./Results";

/** The campaign that docs/04-cnn-inference-extension.md describes: its hand-written findings are shown with no other one. */
const REPORTED_CAMPAIGN = "20261210-104958-full";

function Headlines({ conv, batch }: { conv: StudyAnalysis; batch?: StudyAnalysis }) {
  const rows = conv.groups[0]?.rows ?? [];
  const base = rows.find((r) => r.is_baseline);
  const fp32 = rows.find((r) => r.variant === "im2col_fp32");
  const exact = rows.filter((r) => r.exact && !r.is_baseline && r.energy_change_pct !== undefined).sort((a, b) => a.energy_change_pct! - b.energy_change_pct!);
  const batches = (batch?.groups[0]?.rows ?? []).filter((r) => r.energy_change_pct !== undefined).map((r) => r.energy_change_pct!);
  const energy = base?.energy?.energy_dyn_j;
  const cards = [
    { label: "float32 instead of float64", value: fp32?.energy_change_pct, fmt: (v: number) => fmtPct(v), cls: "grad-mint",
      note: `energy of the same algorithm in single precision, and ${fmtPct(fp32?.duration_change_pct)} time` },
    { label: "Reference algorithm", value: energy, fmt: fmtEnergy, cls: "grad-text",
      note: `${base?.label ?? "Baseline"}, in ${fmtDuration(base?.duration_s)}, to classify all the images` },
    { label: "Next best exact algorithm", value: exact[0]?.energy_change_pct, fmt: (v: number) => fmtPct(v), cls: "grad-text",
      note: exact.length ? `${exact[0].label}; the worst, ${exact[exact.length - 1].label}, needs ${fmtPct(exact[exact.length - 1].energy_change_pct)}` : "No other exact algorithm measured" },
    { label: "Grouping images in batches", value: batches.length ? Math.min(...batches) : undefined, fmt: (v: number) => fmtPct(v), cls: "grad-text",
      note: batches.length ? `at best, and up to ${fmtPct(Math.max(...batches))}, against one image at a time` : "Batch size not measured" },
  ];
  return (
    <section className="stat-band">
      {cards.map((s, i) => (
        <motion.div key={s.label} className="card spot" {...reveal(i * 0.08)}>
          <div className={`stat-figure ${s.cls}`}>{s.value === undefined ? "–" : <CountUp value={s.value} format={s.fmt} />}</div>
          <div className="stat-caption">{s.label}</div>
          <div className="stat-note">{s.note}</div>
        </motion.div>
      ))}
    </section>
  );
}

function BatchCurves({ study, configs }: { study: StudyAnalysis; configs: Map<string, ConfigAnalysis> }) {
  const cs = study.groups.flatMap((g) => g.rows).map((r) => configs.get(r.key)).filter((c): c is ConfigAnalysis => Boolean(c?.metrics.duration_s))
    .sort((a, b) => Number(a.params.batch_size) - Number(b.params.batch_size));
  if (cs.length < 2) return null;
  const chart = (key: "energy_dyn_j" | "duration_s") => [{
    name: "im2col + GEMM", color: "var(--series-1)",
    points: cs.filter((c) => c.metrics[key]).map((c) => ({ x: Number(c.params.batch_size), y: c.metrics[key].median, lo: c.metrics[key].ci_low, hi: c.metrics[key].ci_high })),
  }];
  const x = { xTicks: cs.map((c) => Number(c.params.batch_size)), xLog: true, xFormat: (v: number) => `${v}`, xLabel: "Images per batch (log scale)" };
  return (
    <div className="grid grid-2">
      <motion.section className="card spot chart-card" {...reveal()}>
        <h3 className="title-m">Energy by batch size</h3>
        <p className="chart-sub body-s">Dynamic energy to classify the same images. Median with 95% CI whiskers.</p>
        <LineChart {...x} series={chart("energy_dyn_j")} yFormat={fmtEnergy} yAxisFmt={energyAxis} yLabel="Dynamic energy" />
      </motion.section>
      <motion.section className="card spot chart-card" {...reveal(0.08)}>
        <h3 className="title-m">Duration by batch size</h3>
        <p className="chart-sub body-s">Same runs, wall-clock time of the measured region.</p>
        <LineChart {...x} series={chart("duration_s")} yFormat={fmtDuration} yAxisFmt={durationAxis} yLabel="Duration" />
      </motion.section>
    </div>
  );
}

export default function Cnn() {
  const { data: campaigns, error: listError } = useApi<CampaignSummary[]>("/campaigns");
  const { data: workloads } = useApi<WorkloadInfo[]>("/workloads");
  const campaign = campaigns?.find((c) => c.quality && c.studies.includes("cnn-convolution"));
  const { data: a, error } = useApi<Analysis>(campaign ? `/campaigns/${campaign.id}/analysis` : null);
  const configs = useMemo(() => new Map((a?.configs ?? []).map((c) => [c.key, c])), [a]);
  const conv = a?.studies.find((s) => s.id === "cnn-convolution");
  const batch = a?.studies.find((s) => s.id === "cnn-batching");
  const variants = workloads?.find((w) => w.name === "cnn")?.variants ?? [];
  const reported = a?.campaign_id === REPORTED_CAMPAIGN;
  const failure = listError ?? error;

  return (
    <>
      <PageHeader eyebrow="Optional extension · neural networks" title="CNN inference"
        description="The question asked of joins and indexes, asked of a neural network: when several implementations predict the same labels, which one uses the least energy?"
        actions={<Link to="/protocol/cnn-extension" className="btn btn-outlined">Read the report <ArrowRightIcon /></Link>} />
      <div className="content">
        {failure && <div className="callout error">{failure.message}</div>}
        {campaigns && !campaign && <div className="card empty">No CNN campaign yet. <Link to="/campaigns">Run one</Link> with the two CNN studies ticked.</div>}
        {!failure && (!campaigns || campaign) && !a && <Skeleton height={420} />}
        {a && conv && (
          <>
            <Headlines conv={conv} batch={batch} />
            <motion.div className="callout body-m" {...reveal(0.1, 14)}>
              <InformationCircleIcon />
              <span>
                Energy is the <b>dynamic</b> CPU-package energy: what the computation added on top of the idle baseline. Measured on
                {" "}<b>{campaign?.cpu}</b>, {campaign?.repetitions} repetitions per configuration. Joules from different machines are not
                comparable, so do not set these figures against the data-processing campaign.
              </span>
            </motion.div>

            <SectionHead eyebrow="What is compared" title="One network, the same images, several ways to compute it"
              sub="A small network of three convolution layers sorts 32×32 images into 10 classes. Only the way the convolutions are computed changes." />
            <div className="grid grid-3">
              {variants.map((v, i) => (
                <motion.section key={v.name} className="card spot" {...reveal((i % 3) * 0.06)}>
                  <div className="card-head">
                    <h3 className="title-m">{v.label}</h3>
                    <span className={`chip ${v.exact ? "green" : "accent"}`}>{v.exact ? "exact" : "approximate"}</span>
                  </div>
                  <p className="body-m muted">{v.description}</p>
                </motion.section>
              ))}
            </div>

            <SectionHead eyebrow="Study 01" title={conv.title} sub={conv.question}
              action={<Link to={`/results/${a.campaign_id}/${conv.id}`} className="btn btn-text">Detailed results <ArrowRightIcon /></Link>} />
            <div className="grid grid-2">
              {conv.recommendations.map((r, i) => <RecommendationCard key={r.config} rec={r} delay={i * 0.06} />)}
            </div>
            {conv.groups.map((g) => (
              <div key={JSON.stringify(g.group)} className="stack" style={{ gap: 24 }}>
                <GroupCharts study={conv} g={g} configs={configs} metric="energy_dyn_j" metricLabel="Dynamic energy" />
                <motion.section className="card" {...reveal()}>
                  <div className="eyebrow" style={{ marginBottom: 14 }}>Statistics</div>
                  <ComparisonTable g={g} configs={configs} metric="energy_dyn_j" />
                </motion.section>
              </div>
            ))}

            {batch && (
              <>
                <SectionHead eyebrow="Study 02" title={batch.title} sub={batch.question}
                  action={<Link to={`/results/${a.campaign_id}/${batch.id}`} className="btn btn-text">Detailed results <ArrowRightIcon /></Link>} />
                <BatchCurves study={batch} configs={configs} />
                {batch.groups.map((g) => (
                  <motion.section key={JSON.stringify(g.group)} className="card" {...reveal()}>
                    <div className="eyebrow" style={{ marginBottom: 14 }}>Statistics</div>
                    <ComparisonTable g={g} configs={configs} metric="energy_dyn_j" />
                  </motion.section>
                ))}
              </>
            )}

            {reported && (
              <>
                <SectionHead eyebrow="Interpretation" title="Why these results" />
                <div className="grid grid-3">
                  {[
                    { t: "Fewer multiplications, more energy", d: "Winograd multiplies less but adds transforms and memory copies. im2col spends its time in one highly optimised matrix product. A native, optimised Winograd could rank differently." },
                    { t: "float32 moves half the bytes", d: "It also processes twice as many numbers per vector instruction. None of the 1,024 predicted labels changed." },
                    { t: "Large batches allocate more memory", d: "About 330,000 page faults per run with batches of 64, against 12,600 with one image at a time. This is the likely cause of the extra energy, not a proven one." },
                  ].map((c, i) => (
                    <motion.section key={c.t} className="card spot" {...reveal(i * 0.06)}>
                      <h3 className="title-m" style={{ marginBottom: 10 }}>{c.t}</h3>
                      <p className="body-m muted">{c.d}</p>
                    </motion.section>
                  ))}
                </div>
              </>
            )}

            <SectionHead eyebrow="Trust" title="Can these numbers be trusted?" />
            <div className="grid grid-4">
              <StatTile label="Valid runs" value={`${a.quality.valid}/${a.quality.runs}`} note={`${a.quality.invalid} failed the result check · ${a.quality.errors} errors`} />
              <StatTile label="Idle baseline" value={`${fmtNum(a.idle_w, 1)} W`} note={`drift ${fmtNum(a.idle_drift_w, 1)} W across the campaign`} delay={0.06} />
              <StatTile label="Noisy runs" value={a.quality.noisy} note="flagged for background load, kept in the analysis" delay={0.12} />
              <StatTile label="Repeatability" value={a.quality.median_cv !== null ? `${fmtNum(a.quality.median_cv * 100, 1)}%` : "–"} note="median coefficient of variation" delay={0.18} />
            </div>
            {reported && (
              <motion.div className="callout warn body-m" {...reveal()}>
                <ExclamationTriangleIcon />
                <span>
                  Idle power drifted because other programs were open. The comparisons were recomputed four other ways, and each kept its
                  direction and stayed significant. <b>The size of the batching effect is less certain</b>: from about +35% to +125%
                  depending on the idle value. The results cover one machine, one small network and NumPy on one thread; they say nothing about GPUs or PyTorch.
                </span>
              </motion.div>
            )}
          </>
        )}
      </div>
    </>
  );
}
