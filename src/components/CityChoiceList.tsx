import { Button } from '@/components/ui/button';
import type { CityChoice } from '../lib/aqi';

interface CityChoiceListProps {
  choices: CityChoice[];
  onSelect: (choice: CityChoice) => void;
  onDismiss: () => void;
}

/** Shown when a city name matches several places — the user picks, not the app. */
export function CityChoiceList({ choices, onSelect, onDismiss }: CityChoiceListProps) {
  if (choices.length === 0) return null;
  return (
    <div className="p-3 rounded-xl bg-slate-800/70 border border-slate-700 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-200">
          Several places match that name. Which one is yours?
        </p>
        <Button variant="outline"
          onClick={onDismiss}
          className="px-3 text-sm text-slate-400 hover:text-slate-200 cursor-pointer shrink-0"
        >
          Cancel
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {choices.map((choice) => (
          <Button variant="outline"
            key={`${choice.latitude},${choice.longitude}`}
            onClick={() => onSelect(choice)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-600 text-sm text-slate-100 hover:border-cyan-400 hover:text-cyan-200 cursor-pointer"
          >
            {choice.label}
          </Button>
        ))}
      </div>
    </div>
  );
}
