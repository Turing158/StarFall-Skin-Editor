import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';

interface SelectOption<Value> {
  value: Value;
  label: string;
}

interface Props<Value> {
  value: Value | null;
  options: readonly SelectOption<Value>[];
  onChange: (value: Value) => void;
  label: string;
  id?: string;
  disabled?: boolean;
  compact?: boolean;
  placement?: 'up' | 'down';
  fallbackLabel?: string;
}

export function PixelSelect<Value extends string | number>({
  value, options, onChange, label, id, disabled = false, compact = false,
  placement = 'down', fallbackLabel = '',
}: Props<Value>) {
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [menuLayout, setMenuLayout] = useState<{ placement: 'up' | 'down'; maxHeight?: number }>({ placement });
  const expanded = !disabled && activeIndex !== null;
  const selectedIndex = options.findIndex(option => option.value === value);
  const initialIndex = Math.max(0, selectedIndex);
  const optionId = (index: number) => `${listId}-${options[index].value}`;

  useEffect(() => {
    if (disabled) setActiveIndex(null);
  }, [disabled]);

  useEffect(() => {
    if (!expanded) return;
    const dismiss = (event: PointerEvent) => {
      if (root.current && !event.composedPath().includes(root.current)) setActiveIndex(null);
    };
    document.addEventListener('pointerdown', dismiss, true);
    return () => document.removeEventListener('pointerdown', dismiss, true);
  }, [expanded]);

  useLayoutEffect(() => {
    if (!expanded || !root.current || !list.current) return;
    const container = root.current;
    const popup = list.current;
    const trigger = container.querySelector('button')!;
    trigger.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const position = () => {
      const rect = trigger.getBoundingClientRect();
      let top = 8;
      let bottom = window.innerHeight - 8;
      // Keep the menu inside scrollable panels and dialogs as well as the viewport.
      for (let parent = container.parentElement; parent; parent = parent.parentElement) {
        if (!/(auto|scroll|hidden|clip)/.test(getComputedStyle(parent).overflowY)) continue;
        const bounds = parent.getBoundingClientRect();
        top = Math.max(top, bounds.top + parent.clientTop + 4);
        bottom = Math.min(bottom, bounds.top + parent.clientTop + parent.clientHeight - 4);
      }
      const above = Math.max(0, rect.top - top - 6);
      const below = Math.max(0, bottom - rect.bottom - 6);
      const desiredHeight = Math.min(320, popup.scrollHeight);
      const preferred = placement === 'up' ? above : below;
      const alternative = placement === 'up' ? below : above;
      const side = preferred < desiredHeight && alternative > preferred
        ? (placement === 'up' ? 'down' : 'up') : placement;
      const maxHeight = Math.floor(Math.min(320, side === 'up' ? above : below));
      setMenuLayout(current => current.placement === side && current.maxHeight === maxHeight
        ? current : { placement: side, maxHeight });
    };
    position();
    const onScroll = (event: Event) => { if (event.target !== popup) position(); };
    window.addEventListener('resize', position);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [expanded, placement]);

  useLayoutEffect(() => {
    if (activeIndex === null || !list.current) return;
    const popup = list.current;
    const option = popup.children[activeIndex] as HTMLElement;
    if (!option) return;
    if (option.offsetTop < popup.scrollTop) popup.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > popup.scrollTop + popup.clientHeight) {
      popup.scrollTop = option.offsetTop + option.offsetHeight - popup.clientHeight;
    }
  }, [activeIndex, menuLayout]);

  const choose = (next: Value) => {
    if (disabled) return;
    setActiveIndex(null);
    if (next !== value) onChange(next);
  };

  const handleKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    switch (event.key) {
      case 'ArrowDown':
        setActiveIndex(activeIndex === null ? initialIndex : Math.min(activeIndex + 1, options.length - 1));
        break;
      case 'ArrowUp':
        setActiveIndex(activeIndex === null ? initialIndex : Math.max(activeIndex - 1, 0));
        break;
      case 'Home':
        setActiveIndex(0);
        break;
      case 'End':
        setActiveIndex(options.length - 1);
        break;
      case 'Enter':
      case ' ':
        if (activeIndex === null) return;
        choose(options[activeIndex].value);
        break;
      case 'Escape':
        if (!expanded) return;
        setActiveIndex(null);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <div className={`pixel-select ${compact ? 'pixel-select-compact' : ''}`} data-placement={menuLayout.placement} ref={root}>
      <button
        id={id}
        type="button"
        className="pixel-select-trigger"
        role="combobox"
        aria-label={label}
        disabled={disabled}
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded ? optionId(activeIndex!) : undefined}
        onClick={event => {
          event.currentTarget.focus({ preventScroll: true });
          setActiveIndex(expanded ? null : initialIndex);
        }}
        onBlur={() => setActiveIndex(null)}
        onKeyDown={handleKey}
      >
        <span>{options[selectedIndex]?.label ?? fallbackLabel}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      <ul
        id={listId}
        ref={list}
        style={{ maxHeight: menuLayout.maxHeight }}
        className="pixel-select-list"
        role="listbox"
        aria-label={label}
        inert={!expanded}
        onMouseDown={event => event.preventDefault()}
      >
        {options.map((option, index) => (
          <li
            key={option.value}
            id={optionId(index)}
            role="option"
            className="pixel-select-option"
            aria-selected={value === option.value}
            data-active={activeIndex === index}
            onPointerMove={event => {
              if (event.pointerType !== 'touch') setActiveIndex(index);
            }}
            onClick={() => choose(option.value)}
          >
            {option.label}
            {value === option.value && <Check size={14} aria-hidden="true" />}
          </li>
        ))}
      </ul>
    </div>
  );
}
