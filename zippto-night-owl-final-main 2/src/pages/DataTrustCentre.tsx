import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileText,
  FlaskConical,
  Link2,
  Presentation,
  Printer,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  DashboardData,
  MetricDocKind,
  MetricDocumentation,
  MetricValidationStatus,
  NavSection,
} from '../types/analytics';
import { METRIC_REGISTRY } from '../data/metricRegistry';
import { DATASET_SCHEMAS } from '../data/constants';
import { RAW_REBUILD_STATUS } from '../data/rawRebuildStatus';
import { formatCount, formatINR } from '../utils/format';

interface DataTrustCentreProps {
  data: DashboardData;
  onInspectMetric: (doc: MetricDocumentation) => void;
  onExportCsv: () => void;
  onCopyShareLink: () => Promise<void> | void;
  shareCopied: boolean;
  onOpenPresentation: () => void;
  onNavigate: (section: NavSection) => void;
}

const STATUS_BADGE: Record<MetricValidationStatus, string> = {
  Verified: 'bg-[#245C42]/12 text-[#245C42]',
  Reconciled: 'bg-[#7E223B]/10 text-[#7E223B]',
  Derived: 'bg-[#44222A]/8 text-[#4A3438]',
  'Scenario Only': 'bg-[#B45309]/12 text-[#92400E]',
};

const KIND_FILTERS: Array<'All' | MetricDocKind> = ['All', 'KPI', 'Chart', 'Table'];

export function DataTrustCentre({
  data,
  onInspectMetric,
  onExportCsv,
  onCopyShareLink,
  shareCopied,
  onOpenPresentation,
  onNavigate,
}: DataTrustCentreProps) {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'All' | MetricDocKind>('All');

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return METRIC_REGISTRY.filter((doc) => {
      if (kindFilter !== 'All' && doc.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.definition.toLowerCase().includes(q) ||
        doc.sourceDataset.toLowerCase().includes(q) ||
        doc.sectionLabel.toLowerCase().includes(q) ||
        doc.formula.toLowerCase().includes(q)
      );
    });
  }, [query, kindFilter]);

  const audit = data.auditSummary;
  const cost = data.costSheet;

  return (
    <div className="space-y-5 lg:space-y-6">
      {/* Executive Trust Hero Strip */}
      <section
        aria-label="Data governance and privacy guarantee"
        className="charcoal-hero-card rounded-[26px] p-5 text-white md:p-6"
      >
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 text-[11.5px] font-semibold uppercase tracking-[0.07em] text-[#A6E0C6]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Aggregate-Only Architecture · Zero Public PII</span>
            </div>
            <h2 className="mt-2 font-display text-[clamp(1.35rem,2.1vw,1.7rem)] font-bold leading-tight text-white">
              Every metric is auditable, reconciled, and stripped of raw customer records.
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-white/74">
              <strong>Deployed app (<code>public/</code> &amp; <code>dist/</code>):</strong> verified by{' '}
              <code>npm run check:release</code> to serve only the 8 approved aggregate/reference datasets plus the CFO Report PDF, with zero individual-level headers (<code>customer_id</code>, <code>rider_id</code>, <code>order_id</code>).{' '}
              <strong>Public GitHub repository:</strong> <code>.gitignore</code> excludes private local directories (<code>data/raw/</code>, <code>data/archive/</code>) and individual-level CSVs from future commits. For offline rebuilds, <code>ZIPPTO_RAW_DATA_DIR</code> is an optional local directory path (not a secret credential) that defaults to <code>./data/raw</code>. Adding <code>.gitignore</code> rules or deleting files from the latest commit does not remove copies already stored in earlier Git history.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 print:hidden">
            <button
              type="button"
              onClick={onExportCsv}
              className="btn-press inline-flex h-10 items-center gap-2 rounded-xl border border-white/18 bg-white/12 px-3.5 text-[12px] font-medium text-white hover:bg-white/20"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Filtered CSV</span>
            </button>

            <a
              href="/reports/Zippto_CFO_Report.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press inline-flex h-10 items-center gap-2 rounded-xl border border-white/18 bg-white/12 px-3.5 text-[12px] font-medium text-white hover:bg-white/20"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>CFO Report PDF</span>
              <ExternalLink className="h-3 w-3 opacity-75" aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={() => window.print()}
              className="btn-press inline-flex h-10 items-center gap-2 rounded-xl border border-white/18 bg-white/12 px-3.5 text-[12px] font-medium text-white hover:bg-white/20"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print View PDF</span>
            </button>

            <button
              type="button"
              onClick={() => void onCopyShareLink()}
              className="btn-press inline-flex h-10 items-center gap-2 rounded-xl border border-white/18 bg-white/12 px-3.5 text-[12px] font-medium text-white hover:bg-white/20"
            >
              {shareCopied ? (
                <Check className="h-3.5 w-3.5 text-[#A6E0C6]" aria-hidden="true" />
              ) : (
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{shareCopied ? 'Link Copied' : 'Copy Share Link'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenPresentation}
              className="btn-press inline-flex h-10 items-center gap-2 rounded-xl bg-[#FCF8F4] px-3.5 text-[12px] font-semibold text-[#211216] shadow-sm hover:bg-white"
            >
              <Presentation className="h-3.5 w-3.5 text-[#7E223B]" aria-hidden="true" />
              <span>Present Findings</span>
            </button>
          </div>
        </div>
      </section>

      {/* Data-Quality Audit Overview */}
      <section aria-label="Data-quality audit overview" className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
        <div className="glass-panel rounded-[24px] p-5 lg:col-span-8 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#44222A]/10 pb-3.5">
            <div>
              <h3 className="font-display text-[15.5px] font-semibold text-[#211216]">
                Data-Quality Audit Overview
              </h3>
              <p className="mt-0.5 text-[12px] text-[#70565B]">
                Offline cleaning pipeline reconciliation ({audit.sourceLabel})
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-[12px] font-semibold text-[#7E223B] hover:underline print:hidden"
            >
              Open Q1–Q12 Ledger →
            </button>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Raw order rows', value: formatCount(audit.rawRows), note: 'Read offline' },
              {
                label: 'Duplicates removed',
                value: formatCount(audit.duplicateRowsRemoved),
                note: `${audit.duplicateRefundRows} refund dupes`,
              },
              {
                label: 'UTC → IST fixed',
                value: formatCount(audit.utcRowsConvertedToIst),
                note: 'Timestamp audit',
              },
              {
                label: 'City alias repairs',
                value: formatCount(audit.cityAliasRepairs),
                note: 'Casing & aliases',
              },
              {
                label: 'Test rows excluded',
                value: formatCount(audit.testRowsExcluded),
                note: 'QA traffic removed',
              },
              {
                label: 'Cancelled excluded',
                value: formatCount(audit.cancelledRowsExcluded),
                note: 'Non-delivered',
              },
              {
                label: 'Refunds linked (-R)',
                value: formatCount(audit.linkedRefundCount),
                note: `${audit.unlinkedRefundCount} unlinked`,
              },
              {
                label: 'Verified delivered',
                value: formatCount(audit.deliveredOrders16Weeks),
                note: '16-week total',
              },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border border-[#44222A]/10 bg-white/62 px-3.5 py-3"
              >
                <p className="text-[11px] font-medium text-[#755C61]">{stat.label}</p>
                <p className="font-display font-mono-num mt-1 text-[17px] font-bold text-[#211216]">
                  {stat.value}
                </p>
                <p className="mt-0.5 text-[10.5px] text-[#6B5257]">{stat.note}</p>
              </div>
            ))}
          </div>

          <div
            role="status"
            className={`mt-4 rounded-xl border px-3.5 py-3 text-[12px] leading-relaxed ${
              RAW_REBUILD_STATUS.available
                ? 'border-[#245C42]/20 bg-[#245C42]/[0.06] text-[#1D4733]'
                : 'border-[#B45309]/25 bg-[#B45309]/[0.07] text-[#6B3208]'
            }`}
          >
            {RAW_REBUILD_STATUS.available ? (
              <p>
                <strong>Raw-data rebuild available:</strong> all required private input files were detected in{' '}
                <code>{RAW_REBUILD_STATUS.usingDefaultDir ? './data/raw' : 'ZIPPTO_RAW_DATA_DIR'}</code>. Run{' '}
                <code>npm run build:data</code> offline to regenerate aggregates.
              </p>
            ) : (
              <p>
                <strong>Raw-data rebuild unavailable:</strong> missing{' '}
                <code>{RAW_REBUILD_STATUS.missingFiles.join(', ')}</code> in{' '}
                <code>{RAW_REBUILD_STATUS.usingDefaultDir ? './data/raw' : 'ZIPPTO_RAW_DATA_DIR'}</code>. No data has been
                fabricated; this dashboard continues serving the existing verified aggregate datasets until the private source
                files are supplied offline.
              </p>
            )}
          </div>
        </div>

        {/* Financial Assumptions Card */}
        <div className="glass-panel flex flex-col justify-between rounded-[24px] p-5 lg:col-span-4 md:p-6">
          <div>
            <h3 className="font-display text-[15.5px] font-semibold text-[#211216]">
              Canonical Financial Sheet
            </h3>
            <p className="mt-0.5 text-[12px] text-[#70565B]">
              Source: <code>cost_sheet.json</code>
            </p>
            <dl className="mt-4 divide-y divide-[#44222A]/10 border-y border-[#44222A]/10 text-[12.5px]">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#584045]">Gross margin on goods</dt>
                <dd className="font-mono-num font-semibold text-[#211216]">
                  {(cost.gross_margin_on_goods * 100).toFixed(0)}%
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#584045]">Packaging / order</dt>
                <dd className="font-mono-num font-semibold text-[#211216]">
                  {formatINR(cost.packaging_cost_per_order, 2)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#584045]">Night store cost / night</dt>
                <dd className="font-mono-num font-semibold text-[#211216]">
                  {formatINR(cost.night_store_cost_per_store_per_night_inr, 0)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#584045]">Delivery SLA promise</dt>
                <dd className="font-mono-num font-semibold text-[#211216]">
                  {audit.nightPromiseMinutes}m night · {audit.dayPromiseMinutes}m day
                </dd>
              </div>
            </dl>
          </div>
          <p className="mt-3 text-[11.5px] leading-relaxed text-[#6B5257]">{cost.notes}</p>
        </div>
      </section>

      {/* Searchable Metric & Chart Documentation Dictionary */}
      <section aria-label="Metric and chart documentation dictionary" className="glass-panel rounded-[24px] p-5 md:p-6">
        <div className="flex flex-col gap-3 border-b border-[#44222A]/10 pb-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h3 className="font-display text-[16px] font-semibold text-[#211216]">
              Metric & Chart Documentation Dictionary
            </h3>
            <p className="mt-0.5 text-[12px] text-[#70565B]">
              Click any metric or chart to open full definitions, formulas, numerators/denominators, rules, and validation notes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#755C61]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search metrics, fields, sources…"
                aria-label="Search documented metrics"
                className="h-9 w-56 max-w-full rounded-xl border border-[#44222A]/14 bg-white/75 pl-8.5 pr-3 text-[12px] text-[#211216] placeholder:text-[#8E7378]"
              />
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-[#44222A]/10 bg-white/45 p-0.5">
              {KIND_FILTERS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setKindFilter(kind)}
                  aria-pressed={kindFilter === kind}
                  className={`btn-press h-8 rounded-lg px-2.5 text-[11.5px] font-medium ${
                    kindFilter === kind
                      ? 'bg-[#21181B] text-white'
                      : 'text-[#584045] hover:text-[#211216]'
                  }`}
                >
                  {kind}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredDocs.map((doc) => (
            <button
              key={doc.id}
              type="button"
              onClick={() => onInspectMetric(doc)}
              className="glass-card-interactive flex h-full flex-col justify-between rounded-2xl border border-[#44222A]/10 bg-white/65 p-4 text-left hover:bg-white"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#755C61]">
                    {doc.kind} · {doc.sectionLabel}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold ${STATUS_BADGE[doc.validationStatus]}`}
                  >
                    {doc.validationStatus === 'Scenario Only' ? (
                      <FlaskConical className="h-2.5 w-2.5" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                    )}
                    {doc.validationStatus}
                  </span>
                </div>
                <h4 className="mt-2 font-display text-[14px] font-semibold text-[#211216]">
                  {doc.title}
                </h4>
                <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-[#634A4F]">
                  {doc.definition}
                </p>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#44222A]/8 pt-2.5 text-[11px] text-[#755C61]">
                <span className="truncate font-mono-num">{doc.sourceDataset}</span>
                <span className="shrink-0 font-semibold text-[#7E223B]">Inspect →</span>
              </div>
            </button>
          ))}
        </div>

        {filteredDocs.length === 0 && (
          <div className="mt-4 rounded-2xl border border-dashed border-[#44222A]/16 bg-white/45 py-10 text-center text-[13px] text-[#634A4F]">
            No documented metrics matched “{query}”. Clear your search to view all {METRIC_REGISTRY.length} items.
          </div>
        )}
      </section>

      {/* Runtime Aggregate Schema Inventory */}
      <section aria-label="Runtime aggregate schema inventory" className="glass-panel rounded-[24px] p-5 md:p-6">
        <div className="flex items-center gap-2 text-[#211216]">
          <Database className="h-4 w-4 text-[#7E223B]" aria-hidden="true" />
          <h3 className="font-display text-[15.5px] font-semibold">
            Public Aggregate Datasets (No Sensitive Records)
          </h3>
        </div>
        <div className="mt-3.5 overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-left text-[12px]">
            <thead>
              <tr className="border-b border-[#44222A]/12 text-[11px] font-semibold text-[#6B5257]">
                <th className="py-2 pr-4">File</th>
                <th className="py-2 px-3">Aggregation Grain</th>
                <th className="py-2 px-3">Size / Shape</th>
                <th className="py-2 pl-3">Fields</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#44222A]/8">
              {DATASET_SCHEMAS.map((s) => (
                <tr key={s.name}>
                  <td className="font-mono-num py-2.5 pr-4 font-semibold text-[#211216]">
                    {s.name}
                  </td>
                  <td className="py-2.5 px-3 text-[#4A3438]">{s.grain}</td>
                  <td className="font-mono-num py-2.5 px-3 text-[#6B5257] whitespace-nowrap">
                    {s.rows}
                  </td>
                  <td className="font-mono py-2.5 pl-3 text-[11px] text-[#634A4F]">
                    {s.columns.join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
