import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';

const VIEW_OPTIONS = [
  { value: 'perspective', label: '透视视角' },
  { value: 'front', label: '正面' },
  { value: 'back', label: '背面' },
  { value: 'left', label: '左侧' },
  { value: 'right', label: '右侧' },
] as const;

export type ViewPreset = (typeof VIEW_OPTIONS)[number]['value'];

export function ViewSelect({ value, onChange }: { value: ViewPreset; onChange: (value: ViewPreset) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const expanded = activeIndex !== null;
  const selectedIndex = VIEW_OPTIONS.findIndex(option => option.value === value);
  const optionId = (index: number) => `${listId}-${VIEW_OPTIONS[index].value}`;

  useEffect(() => {
    if (!expanded) return;
    const dismiss = (event: PointerEvent) => {
      if (root.current && !event.composedPath().includes(root.current)) setActiveIndex(null);
    };
    document.addEventListener('pointerdown', dismiss, true);
    return () => document.removeEventListener('pointerdown', dismiss, true);
  }, [expanded]);

  useLayoutEffect(() => {
    if (expanded) list.current?.scrollIntoView({ block: 'nearest' });
  }, [expanded]);

  useLayoutEffect(() => {
    if (activeIndex === null || !list.current) return;
    if (list.current.scrollHeight > list.current.clientHeight) {
      list.current.children[activeIndex].scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex]);

  const choose = (next: ViewPreset) => {
    setActiveIndex(null);
    if (next !== value) onChange(next);
  };

  const handleKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;

    switch (event.key) {
      case 'ArrowDown':
        setActiveIndex(activeIndex === null ? selectedIndex : Math.min(activeIndex + 1, VIEW_OPTIONS.length - 1));
        break;
      case 'ArrowUp':
        setActiveIndex(activeIndex === null ? selectedIndex : Math.max(activeIndex - 1, 0));
        break;
      case 'Home':
        setActiveIndex(0);
        break;
      case 'End':
        setActiveIndex(VIEW_OPTIONS.length - 1);
        break;
      case 'Enter':
      case ' ':
        if (activeIndex === null) return;
        choose(VIEW_OPTIONS[activeIndex].value);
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
    <div className="view-select" ref={root}>
      <button
        type="button"
        className="view-select-trigger"
        role="combobox"
        aria-label="模型视角"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={activeIndex === null ? undefined : optionId(activeIndex)}
        onClick={event => {
          event.currentTarget.focus({ preventScroll: true });
          setActiveIndex(expanded ? null : selectedIndex);
        }}
        onBlur={() => setActiveIndex(null)}
        onKeyDown={handleKey}
      >
        <span>{VIEW_OPTIONS[selectedIndex].label}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      <ul
        id={listId}
        ref={list}
        className="view-select-list"
        role="listbox"
        aria-label="模型视角"
        inert={!expanded}
        onMouseDown={event => event.preventDefault()}
      >
        {VIEW_OPTIONS.map((option, index) => (
          <li
            key={option.value}
            id={optionId(index)}
            role="option"
            className="view-select-option"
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
