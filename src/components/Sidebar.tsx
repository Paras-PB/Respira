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
import { Card } from '@/components/ui/card';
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

function PreferenceToggles({
  theme,
  onToggleTheme,
  advanced,
  onToggleAdvanced,
  compact = false,
}: Pick<SidebarProps, 'theme' | 'onToggleTheme' | 'advanced' | 'onToggleAdvanced'> & {
  compact?: boolean;
}) {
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
        className={
          compact
            ? 'gap-1.5 px-2.5 rounded-full text-xs font-semibold border-slate-700 text-slate-300 hover:bg-slate-800/60'
            : 'w-full justify-start px-3.5 rounded-xl text-sm font-medium border-slate-700 text-slate-300 hover:bg-slate-800/60'
        }
      >
        {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
        {compact ? (theme === 'light' ? 'Dark' : 'Light') : theme === 'light' ? 'Dark mode' : 'Light mode'}
      </Button>
      <div
        title="Show technical details like SNR, FFT and raw model output"
        className={
          compact
            ? 'inline-flex min-h-10 items-center gap-2 px-2.5 rounded-full border border-slate-700 text-xs font-semibold text-slate-300'
            : 'flex min-h-10 w-full items-center justify-between px-3.5 rounded-xl border border-slate-700 text-sm font-medium text-slate-300'
        }
      >
        <Label
          htmlFor={compact ? 'advanced-details-compact' : 'advanced-details'}
          className="inline-flex cursor-pointer items-center gap-2 text-inherit"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          {compact ? 'Advanced' : 'Advanced details'}
          {!compact && <span className="text-xs">{advanced ? 'On' : 'Off'}</span>}
        </Label>
        <Switch
          id={compact ? 'advanced-details-compact' : 'advanced-details'}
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
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-slate-800/80 bg-slate-900/70 backdrop-blur-xl">
        <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-800/80">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 text-slate-950 shadow-lg shadow-cyan-500/20">
            <Wind className="h-5 w-5 stroke-[2.4]" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white">Respira</h1>
            <p className="text-xs text-slate-400">Respiratory Intelligence</p>
          </div>
        </div>

        <nav aria-label="Main" className="flex-1 px-3 py-5 space-y-1.5">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <Button
                key={id}
                type="button"
                variant="ghost"
                onClick={() => onSelect(id)}
                aria-current={active ? 'page' : undefined}
                aria-label={id === 'summary' && alertCount > 0 ? `${label}, ${alertCount} alerts` : label}
                className={`w-full justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                  active
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4" />
                  {label}
                </span>
                {id === 'summary' && alertCount > 0 && (
                  <Badge variant="outline" className="px-2 py-0.5 bg-rose-500/20 text-rose-300 border-rose-500/30">
                    {alertCount}
                  </Badge>
                )}
                {id === 'tracker' && isTrackingLive && (
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse shadow-sm shadow-emerald-400" />
                )}
              </Button>
            );
          })}
        </nav>

        <Separator className="mx-3 w-auto bg-slate-800/80" />
        <div className="px-3 pt-3 pb-2 space-y-1.5">
          <PreferenceToggles
            theme={theme}
            onToggleTheme={onToggleTheme}
            advanced={advanced}
            onToggleAdvanced={onToggleAdvanced}
          />
        </div>

        <Card className="p-4 m-3 rounded-xl bg-slate-800/50 border border-slate-700/60">
          <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold">
            <ShieldCheck className="h-4 w-4" />
            On-Device Privacy
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
            Audio is analyzed on this device and discarded. Location is used only when you tap GPS, and is sent to Open-Meteo and BigDataCloud for air quality.
          </p>
        </Card>
      </aside>

      {/* Mobile Top Bar */}
      <header className="no-print lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-slate-900/90 backdrop-blur-lg border-b border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 text-slate-950">
            <Wind className="h-4 w-4 stroke-[2.4]" />
          </div>
          <span className="font-bold text-white tracking-tight">Respira</span>
        </div>
        <div className="flex items-center gap-1.5">
          <PreferenceToggles
            compact
            theme={theme}
            onToggleTheme={onToggleTheme}
            advanced={advanced}
            onToggleAdvanced={onToggleAdvanced}
          />
        </div>
      </header>

      {/* Mobile Bottom Nav */}
      <nav aria-label="Main" className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-7 bg-slate-900/95 backdrop-blur-xl border-t border-slate-800 px-0.5 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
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
              className={`relative h-auto flex-col items-center justify-center gap-0.5 py-1.5 px-0 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                active ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30' : 'text-slate-400 border border-transparent'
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
      </nav>
    </>
  );
}
