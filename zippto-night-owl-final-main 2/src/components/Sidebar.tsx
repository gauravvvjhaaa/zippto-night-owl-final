import { useRef } from 'react';
import {
  LayoutDashboard,
  Calculator,
  Clock,
  Building2,
  Users,
  FlaskConical,
  SlidersHorizontal,
  Lightbulb,
  ShieldCheck,
  ClipboardCheck,
  Database,
  Moon,
  X,
  FileText,
} from 'lucide-react';
import { NavSection } from '../types/analytics';
import { useDialogA11y } from '../hooks/useDialogA11y';

interface SidebarProps {
  activeSection: NavSection;
  onSelect: (section: NavSection) => void;
  onOpenSchema: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  datasetSummary: {
    dailyRows: number;
    expUsers: number;
    nightStores: number;
    cityCount: number;
  };
}

export function Sidebar({
  activeSection,
  onSelect,
  onOpenSchema,
  mobileOpen,
  onCloseMobile,
  datasetSummary,
}: SidebarProps) {
  const mobileDialogRef = useRef<HTMLDivElement>(null);
  const mobileCloseRef = useRef<HTMLButtonElement>(null);
  useDialogA11y(mobileOpen, mobileDialogRef, onCloseMobile, mobileCloseRef);
  const navItems: Array<{
    id: NavSection;
    label: string;
    caption: string;
    icon: typeof LayoutDashboard;
  }> = [
    {
      id: 'overview',
      label: 'Executive Overview',
      caption: 'Profitability snapshot',
      icon: LayoutDashboard,
    },
    {
      id: 'unit-economics',
      label: 'Unit Economics',
      caption: 'Costs & break-even',
      icon: Calculator,
    },
    {
      id: 'hourly',
      label: 'Hourly Economics',
      caption: 'Actual 24-hour IST view',
      icon: Clock,
    },
    {
      id: 'cities',
      label: 'City Performance',
      caption: `${datasetSummary.cityCount} cities · ${datasetSummary.nightStores} stores`,
      icon: Building2,
    },
    {
      id: 'customers',
      label: 'Customer Behaviour',
      caption: 'Repeat & retention',
      icon: Users,
    },
    {
      id: 'experiment',
      label: 'Experiment Analysis',
      caption: 'ITT Welch A/B test',
      icon: FlaskConical,
    },
    {
      id: 'decision-lab',
      label: 'Decision Lab',
      caption: 'Hypothetical simulator',
      icon: SlidersHorizontal,
    },
    {
      id: 'insights',
      label: 'Smart Insights',
      caption: 'Evidence-backed notes',
      icon: Lightbulb,
    },
    {
      id: 'data-trust',
      label: 'Data Trust Centre',
      caption: 'Definitions & audit',
      icon: ShieldCheck,
    },
    {
      id: 'audit',
      label: 'Audit & 12 Answers',
      caption: 'Q1–Q12 & data quality',
      icon: ClipboardCheck,
    },
  ];

  const renderSidebarBody = (isMobile: boolean) => (
    <aside className="glass-sidebar flex h-full w-[264px] max-w-[calc(100vw-2rem)] flex-col justify-between rounded-[28px] p-4 text-white">
      <div className="glass-scrollbar min-h-0 flex-1 overflow-y-auto pr-0.5">
        {/* Brand lockup */}
        <div className="mb-6 flex items-center justify-between border-b border-white/10 px-2 pb-4 pt-1.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/14 bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
              <Moon className="h-[18px] w-[18px]" strokeWidth={2.1} />
            </div>
            <div>
              <p className="font-display text-[17px] font-bold leading-none tracking-[-0.02em] text-white">
                Zippto
              </p>
              <p className="mt-1.5 text-[11px] font-medium tracking-[0.025em] text-white/62">
                Night Owl Analytics
              </p>
            </div>
          </div>
          <button
            ref={isMobile ? mobileCloseRef : undefined}
            type="button"
            onClick={onCloseMobile}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-white/70 transition-colors hover:bg-white/12 hover:text-white lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation links */}
        <nav aria-label="Dashboard sections" className="space-y-1">
          <p className="mb-2.5 px-3 text-[11px] font-medium tracking-[0.025em] text-white/48">
            Analytics
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  onCloseMobile();
                }}
                aria-current={active ? 'page' : undefined}
                className={`btn-press group flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left ${
                  active
                    ? 'bg-[#FCF8F4] text-[#281218] shadow-[0_10px_22px_-8px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.9)]'
                    : 'text-white/80 hover:bg-white/[0.09] hover:text-white'
                }`}
              >
                <Icon
                  className={`h-[17px] w-[17px] shrink-0 transition-colors ${
                    active ? 'text-[#7E223B]' : 'text-white/60 group-hover:text-white'
                  }`}
                  strokeWidth={active ? 2.2 : 1.85}
                />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold leading-tight tracking-[-0.005em]">
                    {item.label}
                  </p>
                  <p
                    className={`mt-0.5 truncate text-[10.5px] leading-tight ${
                      active ? 'text-[#6A5056]' : 'text-white/50'
                    }`}
                  >
                    {item.caption}
                  </p>
                </div>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Data & Report Actions */}
      <div className="mt-4 border-t border-white/10 px-1 pt-4">
        <p className="text-[11px] font-medium text-white/54">Verified dataset window</p>
        <p className="mt-0.5 font-display text-[13px] font-semibold tracking-[-0.01em] text-white">
          03 Aug – 22 Nov 2026
        </p>
        <p className="mt-1.5 text-[11px] leading-relaxed text-white/62 tabular-nums">
          {datasetSummary.dailyRows.toLocaleString('en-IN')} store rows ·{' '}
          {datasetSummary.expUsers.toLocaleString('en-IN')} users ·{' '}
          {datasetSummary.nightStores} night stores
        </p>
        <div className="mt-3.5 space-y-1.5">
          <button
            type="button"
            onClick={() => {
              onOpenSchema();
              onCloseMobile();
            }}
            className="flex h-9 w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.11] px-3 text-[12px] font-medium text-white transition-colors hover:bg-white/[0.19]"
          >
            <Database className="h-3.5 w-3.5 shrink-0" />
            <span className="whitespace-nowrap">Schemas & Methodology</span>
          </button>
          <a
            href="/reports/Zippto_CFO_Report.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-8 w-full items-center justify-center gap-2 rounded-xl text-[11.5px] font-medium text-white/78 transition-colors hover:bg-white/[0.08] hover:text-white"
          >
            <FileText className="h-3.5 w-3.5 shrink-0" />
            <span className="whitespace-nowrap">CFO Report (PDF)</span>
          </a>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:sticky lg:top-4 lg:block lg:h-[calc(100vh-2rem)] lg:shrink-0 print:hidden">
        {renderSidebarBody(false)}
      </div>

      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Dashboard navigation"
        >
          <div
            className="backdrop-enter fixed inset-0 bg-[#1D0D12]/52 backdrop-blur-[5px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div
            ref={mobileDialogRef}
            tabIndex={-1}
            className="drawer-enter-left relative z-10 h-full p-3 outline-none"
          >
            {renderSidebarBody(true)}
          </div>
        </div>
      )}
    </>
  );
}
