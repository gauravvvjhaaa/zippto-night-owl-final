import { ReactNode } from 'react';
import { BarChart3, Info, RotateCcw } from 'lucide-react';

interface ChartCardProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  isEmpty?: boolean;
  emptyTitle?: string;
  emptyMessage?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  footnote?: string;
  ariaLabel?: string;
  summary?: string;
  onInspect?: () => void;
  inspectLabel?: string;
}

export function ChartCard({
  title,
  subtitle,
  action,
  children,
  className = '',
  isEmpty = false,
  emptyTitle,
  emptyMessage = 'No records match the selected city and date filters.',
  emptyActionLabel = 'Reset filters',
  onEmptyAction,
  footnote,
  ariaLabel,
  summary,
  onInspect,
  inspectLabel,
}: ChartCardProps) {
  return (
    <section
      aria-label={ariaLabel || title}
      className={`glass-panel flex h-full min-w-0 flex-col rounded-[24px] p-5 md:p-6 ${className}`}
    >
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="font-display text-[15.5px] font-semibold leading-snug tracking-[-0.015em] text-[#211216]">
            {title}
          </h3>
          {subtitle && (
            <p className="mt-1 text-[12.5px] leading-relaxed text-[#70565B]">{subtitle}</p>
          )}
        </div>
        {(action || onInspect) && (
          <div className="flex shrink-0 items-center gap-2">
            {action}
            {onInspect && (
              <button
                type="button"
                onClick={onInspect}
                aria-label={inspectLabel || `Inspect ${title} definition and methodology`}
                title="Inspect metric definition, formula & source"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#44222A]/12 bg-white/62 text-[#755C61] transition-colors hover:bg-white hover:text-[#7E223B] print:hidden"
              >
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      {isEmpty ? (
        <div
          role="status"
          className="flex min-h-[230px] flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-[#44222A]/16 bg-white/32 px-6 py-9 text-center"
        >
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-[#44222A]/10 bg-white/60 text-[#7E223B]/80 shadow-xs">
            <BarChart3 className="h-5 w-5" aria-hidden="true" />
          </div>
          {emptyTitle && (
            <p className="font-display text-[13.5px] font-semibold text-[#211216]">
              {emptyTitle}
            </p>
          )}
          <p className={`${emptyTitle ? 'mt-1' : ''} max-w-md text-[12.5px] leading-relaxed text-[#584045]`}>
            {emptyMessage}
          </p>
          {onEmptyAction ? (
            <button
              type="button"
              onClick={onEmptyAction}
              className="btn-press mt-4 inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#44222A]/14 bg-white/80 px-3 text-[12px] font-medium text-[#211216] hover:bg-white"
            >
              <RotateCcw className="h-3 w-3 text-[#7E223B]" aria-hidden="true" />
              <span>{emptyActionLabel}</span>
            </button>
          ) : (
            <p className="mt-1.5 text-[11.5px] text-[#7D6369]">
              Adjust the city or date filters above to inspect records.
            </p>
          )}
        </div>
      ) : summary ? (
        <figure className="m-0 min-w-0 flex-1" aria-label={ariaLabel || title}>
          <figcaption className="sr-only">{summary}</figcaption>
          {children}
        </figure>
      ) : (
        <div className="min-w-0 flex-1">{children}</div>
      )}

      {footnote && (
        <p className="mt-4 border-t border-[#44222A]/[0.09] pt-3 text-[11.5px] leading-relaxed text-[#755C61]">
          {footnote}
        </p>
      )}
    </section>
  );
}
