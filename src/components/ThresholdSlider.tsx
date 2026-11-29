import { useEffect, useRef } from 'react';

interface ThresholdSliderProps {
  value: number;
  onChange: (next: number) => void;
}

export function ThresholdSlider({ value, onChange }: ThresholdSliderProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  // Keep --attr-min, --attr-max, and --control-value synced for cross-browser track fill
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.setProperty('--attr-min', el.min || '55');
    el.style.setProperty('--attr-max', el.max || '90');
    el.style.setProperty('--control-value', String(value));
  }, [value]);

  const posture =
    value >= 79
      ? { label: 'Katı Güvenlik', cls: 'bg-[var(--danger-soft)] text-[var(--danger)]' }
      : value >= 67
        ? { label: 'Dengeli (Önerilen)', cls: 'bg-[var(--accent-soft)] text-[var(--accent)]' }
        : { label: 'Esnek Tolerans', cls: 'bg-[var(--warn-soft)] text-[var(--warn)]' };

  return (
    <div className="space-y-1.5 rounded-xl border border-[var(--border-muted)] bg-[var(--bg-inset)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor="threshold-slider"
          className="text-xs font-semibold text-[var(--text-primary)]"
        >
          Biyometrik Kabul Eşiği: <span className="font-mono">%{value}</span>
        </label>
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${posture.cls}`}>
          {posture.label}
        </span>
      </div>

      <input
        ref={inputRef}
        id="threshold-slider"
        type="range"
        min={55}
        max={90}
        step={1}
        value={value}
        aria-valuetext={`Yüzde ${value}, ${posture.label}`}
        onChange={(e) => onChange(Number(e.target.value))}
        className="gt-slider"
      />

      <div className="flex justify-between text-[11px] text-[var(--text-muted)]">
        <span>%55 Esnek</span>
        <span>%72 Standart</span>
        <span>%90 Katı</span>
      </div>
    </div>
  );
}
