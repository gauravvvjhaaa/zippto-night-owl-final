import { useRef } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Database,
  FileCheck2,
  FlaskConical,
  Layers,
  ShieldCheck,
  X,
} from 'lucide-react';
import { MetricDocumentation, MetricValidationStatus, NavSection } from '../types/analytics';
import { useDialogA11y } from '../hooks/useDialogA11y';

interface MetricDocDrawerProps {
  doc: MetricDocumentation | null;
  onClose: () => void;
  onOpenTrustCentre: () => void;
  onNavigate?: (section: NavSection) => void;
}

const STATUS_STYLE: Record<MetricValidationStatus, string> = {
  Verified: 'bg-[#245C42]/12 text-[#245C42] border-[#245C42]/20',
  Reconciled: 'bg-[#7E223B]/10 text-[#7E223B] border-[#7E223B]/20',
  Derived: 'bg-[#44222A]/8 text-[#4A3438] border-[#44222A]/16',
  'Scenario Only': 'bg-[#B45309]/12 text-[#92400E] border-[#B45309]/25',
};

export function MetricDocDrawer({
  doc,
  onClose,
  onOpenTrustCentre,
  onNavigate,
}: MetricDocDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useDialogA11y(Boolean(doc), panelRef, onClose, closeRef);

  if (!doc) return null;

  return (
    <div
      id="metric-documentation-drawer"
      className="fixed inset-0 z-50 flex justify-end print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="metric-doc-drawer-title"
    >
      <div
        className="backdrop-enter fixed inset-0 bg-[#1D0D12]/48 backdrop-blur-[5px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className="drawer-enter-right relative z-10 flex h-full w-full max-w-[540px] flex-col border-l border-white/65 bg-[#FAF4EF]/96 shadow-2xl outline-none backdrop-blur-xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#44222A]/10 px-6 py-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-[#44222A]/8 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#584045]">
                {doc.kind} · {doc.sectionLabel}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold ${STATUS_STYLE[doc.validationStatus]}`}
              >
                {doc.validationStatus === 'Scenario Only' ? (
                  <FlaskConical className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                )}
                {doc.validationStatus}
              </span>
            </div>
            <h2
              id="metric-doc-drawer-title"
              className="mt-2 font-display text-[18.5px] font-bold leading-snug tracking-[-0.02em] text-[#211216]"
            >
              {doc.title}
            </h2>
          </div>

          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#44222A]/12 bg-white/80 text-[#4A3438] hover:bg-white"
            aria-label="Close metric documentation drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="glass-scrollbar flex-1 space-y-5 overflow-y-auto px-6 py-5 text-[12.5px]">
          {/* Definition */}
          <section>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#7E223B]">
              Definition
            </h3>
            <p className="mt-1.5 leading-relaxed text-[#241418]">{doc.definition}</p>
          </section>

          {/* Calculation Formula */}
          <section>
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#7E223B]">
              Calculation Formula
            </h3>
            <p className="mt-1.5 rounded-xl border border-[#44222A]/10 bg-white/80 px-3.5 py-2.5 font-mono text-[11.5px] leading-relaxed text-[#211216]">
              {doc.formula}
            </p>
          </section>

          {/* Numerator & Denominator */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-[#44222A]/10 bg-white/68 p-3.5">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[#755C61]">
                Numerator
              </p>
              <p className="mt-1 leading-snug text-[#241418]">{doc.numerator}</p>
            </div>
            <div className="rounded-xl border border-[#44222A]/10 bg-white/68 p-3.5">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[#755C61]">
                Denominator
              </p>
              <p className="mt-1 leading-snug text-[#241418]">{doc.denominator}</p>
            </div>
          </section>

          {/* Source Dataset, Fields, Date Range & Timezone */}
          <section className="divide-y divide-[#44222A]/8 rounded-xl border border-[#44222A]/10 bg-white/70">
            <div className="flex items-start gap-2.5 px-3.5 py-3">
              <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#7E223B]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[#755C61]">Source Dataset</p>
                <p className="font-mono-num mt-0.5 text-[12px] font-medium text-[#211216]">
                  {doc.sourceDataset}
                </p>
                <p className="mt-1 font-mono text-[10.5px] leading-relaxed text-[#634A4F]">
                  Fields: {doc.fields.join(', ')}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 px-3.5 py-3">
              <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#7E223B]" aria-hidden="true" />
              <div>
                <p className="text-[11px] font-semibold text-[#755C61]">Date Range & Timezone</p>
                <p className="mt-0.5 text-[#211216]">{doc.dateRange}</p>
                <p className="font-mono-num mt-0.5 text-[11px] text-[#634A4F]">{doc.timezone}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 px-3.5 py-3">
              <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-[#245C42]" aria-hidden="true" />
              <div>
                <p className="text-[11px] font-semibold text-[#755C61]">Validation Note</p>
                <p className="mt-0.5 leading-snug text-[#241418]">{doc.validationNote}</p>
              </div>
            </div>
          </section>

          {/* Cleaning & Exclusion Rules */}
          <section>
            <div className="flex items-center gap-1.5 text-[#7E223B]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em]">
                Cleaning & Exclusion Rules
              </h3>
            </div>
            <ul className="mt-2 space-y-1.5 leading-relaxed text-[#4A3438]">
              {doc.cleaningRules.map((rule, idx) => (
                <li key={idx} className="flex gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#7E223B]/60" />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </section>

          {/* Financial Assumptions */}
          <section>
            <div className="flex items-center gap-1.5 text-[#7E223B]">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em]">
                Financial Assumptions
              </h3>
            </div>
            <ul className="mt-2 space-y-1.5 leading-relaxed text-[#4A3438]">
              {doc.financialAssumptions.map((item, idx) => (
                <li key={idx} className="flex gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C88A56]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#44222A]/10 bg-white/60 px-6 py-3.5">
          {onNavigate && doc.section !== 'data-trust' ? (
            <button
              type="button"
              onClick={() => {
                onNavigate(doc.section);
                onClose();
              }}
              className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-[#44222A]/14 bg-white px-3 py-2 text-[12px] font-medium text-[#211216] hover:bg-[#FCF8F4]"
            >
              <span>Open {doc.sectionLabel}</span>
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenTrustCentre();
            }}
            className="btn-press inline-flex items-center gap-1.5 rounded-xl bg-[#21181B] px-3.5 py-2 text-[12px] font-medium text-white hover:bg-[#38252B]"
          >
            <span>Open Data Trust Centre</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
