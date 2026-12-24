import {
  Activity,
  BarChart3,
  ClipboardCheck,
  FileText,
  HeartPulse,
  Mic,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  UserRound,
  Wind,
} from 'lucide-react';
import type { NavTab } from '../types';
import type { Theme } from '../lib/preferences';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';

interface SidebarProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  alertCount: number;
  isTrackingLive: boolean;
  theme: Theme;
  onToggleTheme: () => void;
  advanced: boolean;
  onToggleAdvanced: () => void;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; shortLabel: string; icon: typeof Activity }> = [
  { id: 'summary', label: 'Summary', shortLabel: 'Summary', icon: Activity },
  { id: 'tracker', label: 'Live Tracker', shortLabel: 'Track', icon: Mic },
  { id: 'vitals', label: 'Heart Scan', shortLabel: 'Scan', icon: HeartPulse },
  { id: 'checkin', label: 'Check-In', shortLabel: 'Check-in', icon: ClipboardCheck },
  { id: 'trends', label: 'Trends & AQI', shortLabel: 'Trends', icon: BarChart3 },
  { id: 'report', label: 'Doctor Brief', shortLabel: 'Brief', icon: FileText },
  { id: 'profile', label: 'Profile', shortLabel: 'Profile', icon: UserRound },
];

const PRIVACY_TEXT =
  'Audio is analyzed on this device and discarded. Location is used only when you tap GPS, and is sent to Open-Meteo and BigDataCloud for air quality.';

/** Compact pill toggles for the mobile top bar. */
function CompactToggles({
  theme,
  onToggleTheme,
  advanced,
  onToggleAdvanced,
}: Pick<SidebarProps, 'theme' | 'onToggleTheme' | 'advanced' | 'onToggleAdvanced'>) {
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onToggleTheme}
        aria-pressed={theme === 'light'}
        aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
        title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
        className="gap-1.5 px-3 rounded-full text-xs font-semibold text-slate-300"
      >
        {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
        {theme === 'light' ? 'Dark' : 'Light'}
      </Button>
      <div
        title="Show technical details like SNR, FFT and raw model output"
        className="inline-flex min-h-10 items-center gap-2 px-3 rounded-full border border-border bg-secondary/60 text-xs font-semibold text-slate-300"
      >
        <Label
          htmlFor="advanced-details-compact"
          className="inline-flex cursor-pointer items-center gap-1.5 text-inherit"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          Advanced
        </Label>
        <Switch
          id="advanced-details-compact"
          checked={advanced}
          onCheckedChange={onToggleAdvanced}
          aria-label="Show advanced technical details"
        />
      </div>
    </>
  );
}

export function Sidebar({ activeTab, onSelect, alertCount, isTrackingLive, theme, onToggleTheme, advanced, onToggleAdvanced }: SidebarProps) {
  return (
    <>
      {/* Desktop icon rail (labels kept under icons — patients, not fleet managers) */}
      <aside className="no-print hidden lg:flex lg:w-28 lg:flex-col lg:fixed lg:inset-y-0 overflow-y-auto border-r border-border bg-slate-900/70 backdrop-blur-xl">
        <div className="flex flex-col items-center gap-1.5 px-2 pt-5 pb-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Wind className="h-5 w-5 stroke-[2.4]" aria-hidden="true" />
          </div>
          <h1 className="text-sm font-bold tracking-tight text-white">Respira</h1>
          <p className="text-xs text-slate-400 text-center leading-tight">Respiratory Intelligence</p>
        </div>

        <nav aria-label="Main" className="flex flex-col items-center gap-1 px-2 py-3">
          {NAV_ITEMS.map(({ id, label, shortLabel, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <Button
                key={id}
                type="button"
                variant="ghost"
                onClick={() => onSelect(id)}
                aria-current={active ? 'page' : undefined}
                aria-label={id === 'summary' && alertCount > 0 ? `${label}, ${alertCount} alerts` : label}
                title={label}
                className="relative h-auto w-full flex-col items-center justify-center gap-1 px-1 py-2 rounded-3xl cursor-pointer hover:bg-transparent"
              >
                <span
                  className={`flex h-11 w-11 items-center justify-center rounded-full border transition-colors ${
                    active
                      ? 'bg-slate-100 text-slate-950 border-slate-100'
                      : 'bg-secondary/70 text-slate-300 border-border'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span
                  className={`text-xs leading-tight text-center ${
                    active ? 'font-bold text-white' : 'font-medium text-slate-400'
                  }`}
                >
                  {shortLabel}
                </span>
                {id === 'summary' && alertCount > 0 && (
                  <Badge
                    variant="outline"
                    aria-hidden="true"
                    className="absolute top-1 right-3 px-1.5 py-0 bg-rose-500/20 text-rose-300 border-rose-500/30"
                  >
                    {alertCount}
                  </Badge>
                )}
                {id === 'tracker' && isTrackingLive && (
                  <span aria-hidden="true" className="absolute top-1.5 right-4 h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                )}
              </Button>
            );
          })}
        </nav>

        <div className="mt-auto px-2 pb-4 space-y-3">
          <Separator className="bg-border" />
          <div className="flex flex-col items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              onClick={onToggleTheme}
              aria-pressed={theme === 'light'}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="h-auto flex-col items-center gap-1 px-1 py-1.5 rounded-3xl cursor-pointer hover:bg-transparent"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary/70 border border-border text-slate-300">
                {theme === 'light' ? <Moon className="h-4 w-4" aria-hidden="true" /> : <Sun className="h-4 w-4" aria-hidden="true" />}
              </span>
              <span className="text-xs font-medium text-slate-400">
                {theme === 'light' ? 'Dark mode' : 'Light mode'}
              </span>
            </Button>
            <div
              title="Show technical details like SNR, FFT and raw model output"
              className="flex flex-col items-center gap-1.5 py-1.5"
            >
              <Label
                htmlFor="advanced-details"
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-slate-400"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Advanced {advanced ? 'On' : 'Off'}
              </Label>
              <Switch
                id="advanced-details"
                checked={advanced}
                onCheckedChange={onToggleAdvanced}
                aria-label="Show advanced technical details"
              />
            </div>
          </div>
          <div
            title={PRIVACY_TEXT}
            className="rounded-3xl border border-border bg-secondary/50 p-3 text-center"
          >
            <div className="flex items-center justify-center gap-1.5 text-emerald-400 text-xs font-semibold">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              On-Device Privacy
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{PRIVACY_TEXT}</p>
          </div>
        </div>
      </aside>

      {/* Mobile Top Bar */}
      <header className="no-print lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-slate-900/90 backdrop-blur-lg border-b border-border">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Wind className="h-4 w-4 stroke-[2.4]" aria-hidden="true" />
          </div>
          <span className="font-bold text-white tracking-tight">Respira</span>
        </div>
        <div className="flex items-center gap-1.5">
          <CompactToggles
            theme={theme}
            onToggleTheme={onToggleTheme}
            advanced={advanced}
            onToggleAdvanced={onToggleAdvanced}
          />
        </div>
      </header>

      {/* Mobile Bottom Nav — floating pill */}
      <nav
        aria-label="Main"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-7 rounded-full border border-border bg-slate-900/95 backdrop-blur-xl px-1 py-1.5 shadow-lg">
          {NAV_ITEMS.map(({ id, label, shortLabel, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <Button
                key={id}
                type="button"
                variant="ghost"
                onClick={() => onSelect(id)}
                aria-current={active ? 'page' : undefined}
                aria-label={id === 'summary' && alertCount > 0 ? `${label}, ${alertCount} alerts` : label}
                className={`relative h-auto flex-col items-center justify-center gap-0.5 py-1.5 px-0 rounded-full text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-slate-100 text-slate-950 font-bold hover:bg-slate-100 hover:text-slate-950'
                    : 'text-slate-400 font-medium hover:bg-secondary/70'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="truncate max-w-full">{shortLabel}</span>
                {id === 'tracker' && isTrackingLive && (
                  <span aria-hidden="true" className="absolute top-1 right-2 h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                )}
                {id === 'summary' && alertCount > 0 && (
                  <span aria-hidden="true" className="absolute top-0.5 right-2 h-2 w-2 rounded-full bg-rose-400" />
                )}
              </Button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
