/*
 * Neu components — design adapted from ui-neu (MIT License,
 * Daniel Norris, https://github.com/daniel-norris/neu_ui).
 * ui-neu is not installed (unmaintained, no TS types, bundles
 * React 16/react-scripts/styled-components v5); its neumorphic
 * component set (Button, Card, Input, Label, Slider,
 * Slider) is vendored here as typed components on
 * Tailwind + the neu CSS tokens in src/index.css.
 *
 * Accessibility: shadows are decoration only. Selected/pressed
 * states also change colour + border, text stays >=12px, targets
 * stay >=40px, focus outline comes from index.css :focus-visible.
 */
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  LabelHTMLAttributes,
  ReactNode,
} from 'react';

function cx(...parts: Array<string | undefined | false>): string {
  return parts.filter(Boolean).join(' ');
}

/* ---- Button (ui-neu Button) ---- */
export interface NeuButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'soft' | 'danger';
}
export function NeuButton({ variant = 'soft', className, type = 'button', ...rest }: NeuButtonProps) {
  const styles =
    variant === 'primary'
      ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-semibold shadow-lg shadow-cyan-500/20 hover:from-cyan-400 hover:to-blue-500'
      : variant === 'danger'
        ? 'border border-rose-500/50 bg-rose-500/10 text-rose-200 font-semibold hover:bg-rose-500/20'
        : 'neu-raised-sm border border-slate-700 bg-slate-900/75 text-slate-200 font-medium hover:bg-slate-800/70';
  return (
    <button
      type={type}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
        styles,
        className,
      )}
      {...rest}
    />
  );
}

/* ---- Card family (ui-neu Card/CardHeader/CardBody/CardTitle) ---- */
export function NeuCard({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cx('neu-raised rounded-2xl border border-slate-800 bg-slate-900/75 p-5', className)}>
      {children}
    </div>
  );
}

/* ---- Label + Input (ui-neu Label/Input) ---- */
export function NeuLabel({ className, ...rest }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cx('block text-sm font-medium text-slate-300', className)} {...rest} />;
}
export function NeuInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cx(
        'neu-inset-sm w-full rounded-xl border border-slate-700 bg-slate-950/60 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500',
        className,
      )}
      {...rest}
    />
  );
}

/* ---- Slider (ui-neu Slider): native range, neu track/thumb in CSS ---- */
export function NeuSlider({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input type="range" className={cx('w-full', className)} {...rest} />;
}
