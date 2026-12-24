import { Badge } from '@/components/ui/badge';

/**
 * Honest label for scores that have never been validated against a
 * reference measurement. Shown wherever Flare Score, HRV, SQI or the
 * PM2.5 correlation appears, until accuracy testing is done.
 */
export function ExperimentalTag() {
  return (
    <Badge variant="outline" className="px-2 py-0.5 bg-amber-500/15 border-amber-500/35 text-amber-300 whitespace-nowrap">
      Experimental — not validated
    </Badge>
  );
}
