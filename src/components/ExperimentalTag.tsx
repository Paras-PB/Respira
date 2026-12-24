/**
 * Honest label for scores that have never been validated against a
 * reference measurement. Shown wherever Flare Score, HRV, SQI or the
 * PM2.5 correlation appears, until accuracy testing is done.
 */
export function ExperimentalTag() {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-xs font-semibold whitespace-nowrap">
      Experimental — not validated
    </span>
  );
}
