import { useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../lib/i18n/index';

export interface MultiSelectOption {
  value: string;
  label: string;
  color?: string;
}

/** Custom multi-select dropdown: selected chips + checkbox menu + clear action. */
export function MultiSelect({
  options,
  selected,
  onChange,
  placeholder,
  ariaLabel,
  disabled,
}: {
  options: readonly MultiSelectOption[];
  selected: readonly string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  ariaLabel: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const selectedOptions = useMemo(
    () =>
      selected
        .map((value) => options.find((option) => option.value === value))
        .filter((option): option is MultiSelectOption => !!option),
    [options, selected],
  );

  const toggle = (value: string): void => {
    onChange(
      selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value],
    );
  };

  return (
    <div className={`multi-select ${open ? 'open' : ''}`} ref={rootRef}>
      <button
        type="button"
        className="multi-select-trigger"
        aria-label={ariaLabel}
        aria-haspopup="true"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="multi-select-value">
          {selectedOptions.length === 0 ? (
            <span className="multi-select-placeholder">{placeholder}</span>
          ) : (
            <>
              {selectedOptions.slice(0, 2).map((option) => (
                <span className="multi-select-chip" key={option.value}>
                  {option.color && (
                    <span className="multi-select-swatch" style={{ background: option.color }} />
                  )}
                  <span>{option.label}</span>
                </span>
              ))}
              {selectedOptions.length > 2 && (
                <span className="multi-select-more">+{selectedOptions.length - 2}</span>
              )}
            </>
          )}
        </span>
        <span className="multi-select-chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div className="multi-select-menu" role="group" aria-label={`${ariaLabel} options`}>
          {options.map((option) => (
            <label className="multi-select-option" key={option.value}>
              <input
                type="checkbox"
                checked={selected.includes(option.value)}
                onChange={() => toggle(option.value)}
              />
              {option.color && (
                <span className="multi-select-swatch" style={{ background: option.color }} />
              )}
              <span>{option.label}</span>
            </label>
          ))}
          {selected.length > 0 && (
            <button
              type="button"
              className="multi-select-clear"
              onClick={() => {
                onChange([]);
                setOpen(false);
              }}
            >
              {t('search.clearSelection')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
