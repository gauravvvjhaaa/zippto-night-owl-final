import { ReactNode } from 'react';
import { Info } from 'lucide-react';

interface KpiCardProps {
  label: string;
  value: string;
  sublabel?: string;
  accentNote?: string;
  accentTone?: 'positive' | 'negative' | 'neutral';
  hero?: boolean;
  icon?: ReactNode;
  footer?: ReactNode;
  staggerIndex?: 0 | 1 | 2 | 3 | 4;
  onInspect?: () => void;
  inspectLabel?: string;
}

const STAGGER_CLASS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'kpi-stagger-0',
  1: 'kpi-stagger-1',
  2: 'kpi-stagger-2',
  3: 'kpi-stagger-3',
  4: 'kpi-stagger-4',
};

export function KpiCard({
  label,
  value,
  sublabel,
  accentNote,
  accentTone = 'neutral',
  hero = false,
  icon,
  footer,
  staggerIndex = 0,
  onInspect,
  inspectLabel,
}: KpiCardProps) {
  const revealClass = `kpi-reveal ${STAGGER_CLASS[staggerIndex]}`;

  if (hero) {
    const toneClass =
      accentTone === 'negative'
        ? 'text-[#F6B8C5]'
        : accentTone === 'positive'
        ? 'text-[#A6E0C6]'
        : 'text-white/78';

    return (
      <div
        className={`charcoal-hero-card glass-card-interactive ${revealClass} relative flex h-full flex-col justify-between rounded-[22px] p-5 text-white lg:p-[22px]`}
      >
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 text-[12.5px] font-medium tracking-[0.01em] text-white/74">
            {label}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            {onInspect && (
              <button
                type="button"
                onClick={onInspect}
                aria-label={inspectLabel || `Inspect ${label} definition and formula`}
                title="Inspect definition, formula & source"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/12 bg-white/[0.06] text-white/68 transition-colors hover:bg-white/[0.16] hover:text-white print:hidden"
              >
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            {icon && (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.08] text-white/88">
                {icon}
              </div>
            )}
          </div>
        </div>

        <div className="mt-4">
          <p className="font-display font-mono-num text-[clamp(1.75rem,2.4vw,2.2rem)] font-semibold leading-[1.04] tracking-[-0.03em] text-white">
            {value}
          </p>
          {(sublabel || accentNote) && (
            <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] leading-snug tracking-[0.005em]">
              {accentNote && <span className={`font-medium ${toneClass}`}>{accentNote}</span>}
              {accentNote && sublabel && (
                <span className="text-white/30" aria-hidden="true">
                  ·
                </span>
              )}
              {sublabel && <span className="text-white/64">{sublabel}</span>}
            </div>
          )}
        </div>

        {footer && (
          <div className="mt-4 border-t border-white/10 pt-3 text-[11.5px] leading-relaxed text-white/66">
            {footer}
          </div>
        )}
      </div>
    );
  }

  const toneClass =
    accentTone === 'negative'
      ? 'text-[#8C1D38]'
      : accentTone === 'positive'
      ? 'text-[#245C42]'
      : 'text-[#584045]';

  return (
    <div
      className={`glass-panel glass-card-interactive ${revealClass} relative flex h-full flex-col justify-between rounded-[22px] p-5 lg:p-[22px]`}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12.5px] font-medium text-[#584045]">{label}</p>
        <div className="flex shrink-0 items-center gap-1.5">
          {onInspect && (
            <button
              type="button"
              onClick={onInspect}
              aria-label={inspectLabel || `Inspect ${label} definition and formula`}
              title="Inspect definition, formula & source"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#44222A]/10 bg-white/60 text-[#755C61] transition-colors hover:bg-white hover:text-[#7E223B] print:hidden"
            >
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
          {icon && (
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#7E223B]/10 bg-[#7E223B]/[0.07] text-[#7E223B]">
              {icon}
            </div>
          )}
        </div>
      </div>

      <div className="mt-4">
        <p className="font-display font-mono-num text-[clamp(1.58rem,2.1vw,1.95rem)] font-semibold leading-[1.06] tracking-[-0.03em] text-[#211216]">
          {value}
        </p>
        {(sublabel || accentNote) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] leading-snug">
            {accentNote && <span className={`font-medium ${toneClass}`}>{accentNote}</span>}
            {accentNote && sublabel && (
              <span className="text-[#211216]/25" aria-hidden="true">
                ·
              </span>
            )}
            {sublabel && <span className="text-[#785F64]">{sublabel}</span>}
          </div>
        )}
      </div>

      {footer && (
        <div className="mt-4 border-t border-[#44222A]/[0.09] pt-3 text-[11.5px] leading-relaxed text-[#6B5257]">
          {footer}
        </div>
      )}
    </div>
  );
}
