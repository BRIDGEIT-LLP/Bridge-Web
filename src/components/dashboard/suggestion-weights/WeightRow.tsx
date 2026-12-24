"use client";

import { Icon } from "@/components/ui/Icon";

interface WeightRowProps {
  label: string;
  description: string;
  icon: string;
  value: number;
  onChange: (value: number) => void;
}

export function WeightRow({ label, description, icon, value, onChange }: WeightRowProps) {
  const handleSlider = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange(Number(e.target.value));
  };

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = Number(e.target.value);
    onChange(isNaN(v) ? 0 : Math.max(0, Math.min(100, v)));
  };

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4 sm:flex-nowrap sm:px-5 transition-colors hover:bg-surface-container-low">
      {/* Icon + label */}
      <div className="flex w-full shrink-0 items-center gap-3 sm:w-52">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-container text-on-primary-container">
          <Icon name={icon} size={18} />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-on-surface">{label}</p>
          <p className="text-xs sm:truncate text-on-surface-variant">{description}</p>
        </div>
      </div>

      {/* Slider */}
      <input
        type="range"
        min={0}
        max={100}
        value={value}
        onChange={handleSlider}
        className="min-w-0 flex-1 cursor-pointer"
        style={{ accentColor: "var(--color-primary)" }}
      />

      {/* Numeric input */}
      <input
        type="number"
        min={0}
        max={100}
        value={value}
        onChange={handleInput}
        className="h-9 w-16 shrink-0 rounded-lg border border-outline-variant/30 bg-surface-container-low text-center text-sm font-bold text-on-surface transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/10"
      />

      <span className="w-3 shrink-0 text-xs text-on-surface-variant">%</span>
    </div>
  );
}
