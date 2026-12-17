import { useEffect, useRef, useState } from 'react';
import { t } from '../lib/i18n/index';

/** Popover duration picker with hour and minute selects (values are `H:MM`). */
export function DurationPicker({
  value,
  onChange,
  placeholder,
  ariaLabel,
}: {
  /** Canonical `H:MM` value, or empty string when unset. */
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent): void => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const match = /^(\d+):(\d{2})$/.exec(value.trim());
  const hours = match ? Number(match[1]) : 0;
  const minutes = match ? Number(match[2]) : 0;
  const hourOptions = Array.from({ length: 100 }, (_, hour) => hour);
  if (hours > 99) {
    hourOptions.push(hours);
    hourOptions.sort((a, b) => a - b);
  }

  function setParts(nextHours: number, nextMinutes: number): void {
    onChange(`${nextHours}:${String(nextMinutes).padStart(2, '0')}`);
  }

  return (
    <div className="dp duration-picker" ref={rootRef}>
      <button
        type="button"
        className={`dp-btn ${open ? 'open' : ''}`}
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        <span className={`dp-value ${value ? '' : 'dp-empty'}`}>{value || placeholder}</span>
        <span className="dp-icon" aria-hidden="true">
          ⏱
        </span>
      </button>
      {open && (
        <div className="dp-pop duration-pop" role="dialog" aria-label={ariaLabel}>
          <div className="duration-picker-row">
            <label>
              <span>{t('search.hours')}</span>
              <select
                value={hours}
                onChange={(e) => setParts(Number(e.target.value), minutes)}
                aria-label={t('search.hours')}
              >
                {hourOptions.map((hour) => (
                  <option key={hour} value={hour}>
                    {hour}
                  </option>
                ))}
              </select>
            </label>
            <span className="duration-sep">:</span>
            <label>
              <span>{t('search.minutes')}</span>
              <select
                value={minutes}
                onChange={(e) => setParts(hours, Number(e.target.value))}
                aria-label={t('search.minutes')}
              >
                {Array.from({ length: 60 }, (_, minute) => minute).map((minute) => (
                  <option key={minute} value={minute}>
                    {String(minute).padStart(2, '0')}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="dp-foot">
            <button
              type="button"
              className="dp-clear"
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
              disabled={value === ''}
            >
              {t('dp.clear')}
            </button>
            <button type="button" className="dp-clear" onClick={() => setOpen(false)}>
              {t('dp.done')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
