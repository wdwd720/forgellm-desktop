import { cn } from '@/lib/utils';

interface SegmentedControlOption {
  label: string;
  value: string;
}

interface SegmentedControlProps {
  options: SegmentedControlOption[];
  value: string;
  onChange: (value: string) => void;
}

export const SegmentedControl = ({
  options,
  value,
  onChange,
}: SegmentedControlProps) => (
  <div className="inline-flex rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-0.5">
    {options.map((option) => (
      <button
        key={option.value}
        type="button"
        className={cn(
          'rounded-[var(--radius-sm)] px-2.5 py-1.5 text-[0.78rem] font-medium transition',
          value === option.value
            ? 'bg-[rgba(255,255,255,0.08)] text-[var(--text-primary)]'
            : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]',
        )}
        onClick={() => onChange(option.value)}
      >
        {option.label}
      </button>
    ))}
  </div>
);
