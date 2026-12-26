interface TooltipPayloadEntry {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string;
  payload?: Record<string, unknown>;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string;
  labelFormatter?: (label: string, payload?: TooltipPayloadEntry[]) => string;
  valueFormatter?: (value: number, name: string, entry: TooltipPayloadEntry) => string;
  footerFormatter?: (payload: TooltipPayloadEntry[]) => string | null;
  definition?: string;
  hint?: string;
}

export function ChartTooltip({
  active,
  payload,
  label,
  labelFormatter,
  valueFormatter,
  footerFormatter,
  definition,
  hint,
}: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const heading = label
    ? labelFormatter
      ? labelFormatter(label, payload)
      : label
    : undefined;
  const footer = footerFormatter ? footerFormatter(payload) : null;

  return (
    <div className="min-w-[196px] max-w-[290px] rounded-xl border border-white/88 bg-[#FCF8F4]/97 px-3.5 py-2.5 text-[12px] shadow-[0_14px_30px_-8px_rgba(42,16,24,0.22),inset_0_1px_0_rgba(255,255,255,0.92)] backdrop-blur-md">
      {heading && (
        <p className="mb-1.5 border-b border-[#44222A]/[0.09] pb-1 font-display text-[11.5px] font-semibold text-[#211216]">
          {heading}
        </p>
      )}
      <div className="space-y-1.5">
        {payload.map((entry, idx) => {
          const rawVal = entry.value;
          if (rawVal === null || rawVal === undefined) return null;
          const numericVal = Number(rawVal);
          const name = String(entry.name ?? entry.dataKey ?? '');
          const formatted = valueFormatter
            ? valueFormatter(numericVal, name, entry)
            : numericVal.toLocaleString('en-IN');
          return (
            <div key={`${name}-${idx}`} className="flex items-center justify-between gap-5">
              <div className="flex items-center gap-2">
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-[3px]"
                  style={{ backgroundColor: entry.color || '#7E223B' }}
                />
                <span className="text-[#584045]">{name}</span>
              </div>
              <span className="font-mono-num font-semibold text-[#211216]">
                {formatted}
              </span>
            </div>
          );
        })}
      </div>
      {footer && (
        <p className="mt-2 border-t border-[#44222A]/[0.08] pt-1.5 text-[11px] font-medium leading-snug text-[#4A3438]">
          {footer}
        </p>
      )}
      {definition && (
        <p className="mt-1.5 text-[10.5px] leading-snug text-[#755C61]">
          {definition}
        </p>
      )}
      {hint && (
        <p className="mt-1 text-[10px] font-medium tracking-[0.01em] text-[#7E223B]">
          {hint}
        </p>
      )}
    </div>
  );
}
