import { useRef } from 'react';
import { X, ShieldCheck, Layers, FileSpreadsheet } from 'lucide-react';
import { AuditSummary, CostSheet } from '../types/analytics';
import { DATASET_SCHEMAS } from '../data/constants';
import { RAW_REBUILD_STATUS } from '../data/rawRebuildStatus';
import { formatCount, formatINR } from '../utils/format';
import { useDialogA11y } from '../hooks/useDialogA11y';

interface SchemaDrawerProps {
  open: boolean;
  onClose: () => void;
  costSheet: CostSheet;
  auditSummary: AuditSummary;
}

export function SchemaDrawer({ open, onClose, costSheet, auditSummary }: SchemaDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  useDialogA11y(open, panelRef, onClose, closeButtonRef);

  if (!open) return null;

  return (
    <div
      id="schema-methodology-drawer"
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schema-drawer-title"
    >
      <div
        className="backdrop-enter fixed inset-0 bg-[#1D0D12]/48 backdrop-blur-[5px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className="drawer-enter-right relative z-10 flex h-full w-full max-w-[540px] flex-col border-l border-white/60 bg-[#FAF4EF]/95 shadow-2xl outline-none backdrop-blur-xl"
      >
        <div className="flex items-center justify-between border-b border-[#44222A]/10 px-6 py-5">
          <div>
            <h2
              id="schema-drawer-title"
              className="font-display text-[18px] font-bold tracking-[-0.02em] text-[#211216]"
            >
              Schemas & Methodology
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[#70565B]">
              Aggregation boundaries, cost assumptions, and pipeline cleaning audit
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            className="btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#44222A]/10 bg-white/75 text-[#4A3438] hover:bg-white"
            aria-label="Close methodology panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="glass-scrollbar flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Grain Isolation Rule */}
          <div className="rounded-2xl border border-[#7E223B]/16 bg-[#7E223B]/[0.05] p-4">
            <div className="flex items-center gap-2 text-[#7E223B]">
              <ShieldCheck className="h-4 w-4" />
              <h3 className="font-display text-[13.5px] font-semibold">
                Strict Grain Separation & Privacy
              </h3>
            </div>
            <p className="mt-2 text-[12.5px] leading-relaxed text-[#4A3438]">
              <strong>Deployed app:</strong> <code>npm run check:release</code> verifies that{' '}
              <code>public/data/</code> and <code>dist/data/</code> contain only the 8 approved
              aggregate/reference files with zero individual-level columns, keeping{' '}
              <strong>daily_store.csv</strong> and <strong>experiment_summary.json</strong> strictly
              isolated to prevent double-counting.{' '}
              <strong>GitHub repository:</strong> <code>.gitignore</code> excludes{' '}
              <code>data/raw/</code> and <code>data/archive/</code> from future commits (this does
              not rewrite prior Git history). Offline rebuilds default to <code>./data/raw</code>{' '}
              (or optional non-secret path <code>ZIPPTO_RAW_DATA_DIR</code>).
            </p>
            <p className="mt-2 border-t border-[#7E223B]/12 pt-2 text-[11.5px] leading-relaxed text-[#5C4348]">
              {RAW_REBUILD_STATUS.available ? (
                <>
                  <strong>Raw-data rebuild:</strong> Available (all required source files present
                  offline).
                </>
              ) : (
                <>
                  <strong>Raw-data rebuild:</strong> Unavailable — missing{' '}
                  <code>{RAW_REBUILD_STATUS.missingFiles.join(', ')}</code>. Dashboard continues
                  using the existing verified aggregate datasets with no fabricated data.
                </>
              )}
            </p>
          </div>

          {/* Cost Sheet Assumptions */}
          <div>
            <div className="mb-3 flex items-center gap-2 text-[#211216]">
              <Layers className="h-4 w-4 text-[#7E223B]" />
              <h3 className="font-display text-[14px] font-semibold">
                Cost Sheet Assumptions (cost_sheet.json)
              </h3>
            </div>
            <dl className="grid grid-cols-1 divide-y divide-[#44222A]/[0.09] border-y border-[#44222A]/[0.09] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="py-3 sm:pr-4">
                <dt className="text-[11px] font-medium text-[#755C61]">Gross Margin</dt>
                <dd className="mt-1 font-mono-num text-[17px] font-semibold text-[#211216]">
                  {(costSheet.gross_margin_on_goods * 100).toFixed(0)}%
                </dd>
              </div>
              <div className="py-3 sm:px-4">
                <dt className="text-[11px] font-medium text-[#755C61]">Packaging / Order</dt>
                <dd className="mt-1 font-mono-num text-[17px] font-semibold text-[#211216]">
                  {formatINR(costSheet.packaging_cost_per_order, 0)}
                </dd>
              </div>
              <div className="py-3 sm:pl-4">
                <dt className="text-[11px] font-medium text-[#755C61]">Store Cost / Night</dt>
                <dd className="mt-1 font-mono-num text-[17px] font-semibold text-[#211216]">
                  {formatINR(costSheet.night_store_cost_per_store_per_night_inr, 0)}
                </dd>
              </div>
            </dl>
            <p className="mt-2.5 text-[12px] leading-relaxed text-[#664D52]">
              {costSheet.notes}
            </p>
          </div>

          {/* Dataset Schemas */}
          <div>
            <div className="mb-3 flex items-center gap-2 text-[#241418]">
              <FileSpreadsheet className="h-4 w-4 text-[#7E223B]" />
              <h3 className="font-display text-[14px] font-semibold">
                Runtime Aggregate Schemas (/data/)
              </h3>
            </div>
            <div className="space-y-3">
              {DATASET_SCHEMAS.map((schema) => (
                <div
                  key={schema.name}
                  className="rounded-xl border border-[#44222A]/10 bg-white/70 p-3.5"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-mono-num text-[12.5px] font-semibold text-[#241418]">
                      {schema.name}
                    </p>
                    <p className="text-[11px] text-[#7A6166]">{schema.rows}</p>
                  </div>
                  <p className="mt-0.5 text-[11.5px] text-[#6E555B]">{schema.grain}</p>
                  <p className="mt-2 font-mono-num text-[11px] leading-relaxed text-[#5C4348]">
                    {schema.columns.join(', ')}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Generated Cleaning Audit */}
          <div>
            <h3 className="font-display text-[14px] font-semibold text-[#241418]">
              Pipeline Cleaning Audit
            </h3>
            <p className="mt-0.5 text-[11.5px] text-[#7A6166]">
              Generated by: {auditSummary.sourceLabel}
            </p>
            <div className="mt-3 divide-y divide-[#44222A]/8 rounded-xl border border-[#44222A]/10 bg-white/70">
              {[
                { label: 'Raw order rows read', value: formatCount(auditSummary.rawRows) },
                {
                  label: 'Duplicate order rows removed',
                  value: `${formatCount(auditSummary.duplicateRowsRemoved)} (${auditSummary.duplicateRefundRows} refund rows)`,
                },
                {
                  label: 'Raw UTC timestamps converted to IST',
                  value: formatCount(auditSummary.utcRowsConvertedToIst),
                },
                {
                  label: 'City alias / casing repairs',
                  value: formatCount(auditSummary.cityAliasRepairs),
                },
                {
                  label: 'Test / cancelled rows excluded',
                  value: `${formatCount(auditSummary.testRowsExcluded)} / ${formatCount(auditSummary.cancelledRowsExcluded)}`,
                },
                {
                  label: 'Refund rows linked via -R IDs',
                  value: `${formatCount(auditSummary.linkedRefundCount)} (${auditSummary.unlinkedRefundCount} unlinked)`,
                },
                {
                  label: 'Cleaned delivered orders (16 weeks)',
                  value: formatCount(auditSummary.deliveredOrders16Weeks),
                },
                {
                  label: 'Avg delivery time (Night vs Day)',
                  value: `${auditSummary.avgDeliveryMinutesNight}m (${auditSummary.nightPromiseMinutes}m SLA) vs ${auditSummary.avgDeliveryMinutesDay}m (${auditSummary.dayPromiseMinutes}m SLA)`,
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="flex flex-col gap-0.5 px-3.5 py-2.5 text-[12px] sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <span className="text-[#5C4348]">{row.label}</span>
                  <span className="font-mono-num font-medium text-[#241418] sm:shrink-0 sm:text-right">
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
