"use client";

import {
  Children,
  forwardRef,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";

const inputClass =
  "min-h-11 w-full rounded-lg border border-border bg-input px-3 py-2 text-sm text-foreground shadow-sm transition-colors placeholder:text-muted focus-ring disabled:cursor-not-allowed disabled:opacity-60";

type FieldProps = React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
};

export function TextField({
  label,
  error,
  className,
  id,
  ...props
}: FieldProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <label className="block text-sm" htmlFor={fieldId}>
      <span className="font-medium text-foreground">{label}</span>
      <input
        id={fieldId}
        aria-invalid={Boolean(error)}
        className={`mt-1.5 ${inputClass} ${error ? "border-red-400 dark:border-red-500" : ""} ${className ?? ""}`}
        {...props}
      />
      {error ? (
        <span className="mt-1 block text-xs text-red-600 dark:text-red-400">
          {error}
        </span>
      ) : null}
    </label>
  );
}

export const PasswordField = forwardRef<HTMLInputElement, FieldProps>(
  function PasswordField({ label, error, className, id, ...props }, ref) {
    const [visible, setVisible] = useState(false);
    const autoId = useId();
    const fieldId = id ?? autoId;

    return (
      <label className="block text-sm" htmlFor={fieldId}>
        <span className="font-medium text-foreground">{label}</span>
        <div className="relative mt-1.5">
          <input
            ref={ref}
            id={fieldId}
            type={visible ? "text" : "password"}
            aria-invalid={Boolean(error)}
            className={`${inputClass} pr-11 ${error ? "border-red-400 dark:border-red-500" : ""} ${className ?? ""}`}
            {...props}
          />
          <button
            type="button"
            tabIndex={-1}
            className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:bg-elevated hover:text-foreground focus-ring"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "Hide password" : "Show password"}
            aria-pressed={visible}
            disabled={props.disabled}
          >
            {visible ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        </div>
        {error ? (
          <span className="mt-1 block text-xs text-red-600 dark:text-red-400">
            {error}
          </span>
        ) : null}
      </label>
    );
  },
);

function EyeIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      className="shrink-0"
    >
      <path
        d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx="12"
        cy="12"
        r="2.75"
        stroke="currentColor"
        strokeWidth="1.75"
      />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      className="shrink-0"
    >
      <path
        d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx="12"
        cy="12"
        r="2.75"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M4 4l16 16"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

type SelectOption = { value: string; label: string; disabled?: boolean };

function parseOptionChildren(children: ReactNode): SelectOption[] {
  const out: SelectOption[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const el = child as ReactElement<{
      value?: string | number;
      disabled?: boolean;
      children?: ReactNode;
    }>;
    if (el.type !== "option") return;
    const value = el.props.value != null ? String(el.props.value) : "";
    const label =
      typeof el.props.children === "string"
        ? el.props.children
        : Children.toArray(el.props.children).join("");
    out.push({ value, label, disabled: el.props.disabled });
  });
  return out;
}

function mergeRefs<T>(...refs: Array<React.Ref<T> | undefined>) {
  return (node: T | null) => {
    for (const ref of refs) {
      if (!ref) continue;
      if (typeof ref === "function") {
        ref(node);
      } else {
        (ref as React.MutableRefObject<T | null>).current = node;
      }
    }
  };
}

type SelectFieldProps = Omit<
  React.SelectHTMLAttributes<HTMLSelectElement>,
  "children"
> & {
  label: string;
  error?: string;
  children: ReactNode;
  /** Show “Clear selection” when an empty-value placeholder option exists (default: auto). */
  clearable?: boolean;
  onQueryChange?: (query: string) => void;
};

export const SelectField = forwardRef<HTMLSelectElement, SelectFieldProps>(
  function SelectField(
    {
      label,
      error,
      children,
      className,
      id,
      value,
      defaultValue,
      onChange,
      onBlur,
      disabled,
      clearable,
      onQueryChange,
      required,
      ...props
    },
    ref,
  ) {
    const autoId = useId();
    const fieldId = id ?? autoId;
    const listId = `${fieldId}-list`;
    const rootRef = useRef<HTMLDivElement>(null);
    const hiddenSelectRef = useRef<HTMLSelectElement>(null);
    const options = useMemo(() => parseOptionChildren(children), [children]);
    const placeholderOption = useMemo(
      () => options.find((o) => o.value === "") ?? null,
      [options],
    );
    const allowClear = clearable ?? !required;
    const choiceOptions = useMemo(
      () => options.filter((o) => o.value !== "" || (allowClear && !required)),
      [options, allowClear, required],
    );
    const placeholderText = placeholderOption?.label ?? "Type to search…";

    const isControlled = value !== undefined;
    const [internalValue, setInternalValue] = useState(() =>
      value != null
        ? String(value)
        : defaultValue != null
          ? String(defaultValue)
          : "",
    );

    const selectedValue = isControlled ? String(value ?? "") : internalValue;

    useLayoutEffect(() => {
      const el = hiddenSelectRef.current;
      if (el && el.value !== selectedValue) el.value = selectedValue;
    }, [selectedValue, options]);

    const [query, setLocalQuery] = useState("");
    const setQuery = useCallback((next: string) => {
      setLocalQuery(next);
      onQueryChange?.(next.trim());
    }, [onQueryChange]);
    const [open, setOpen] = useState(false);

    const searchRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLUListElement>(null);
    const [active, setActive] = useState(-1);
    const selectedOption = choiceOptions.find((o) => o.value === selectedValue);
    const displayValue = open
      ? query
      : selectedOption
        ? selectedOption.label
        : "";

    const filtered = useMemo(() => {
      const q = query.trim().toLowerCase();
      if (!q || onQueryChange) return choiceOptions;
      return choiceOptions.filter((o) => o.label.toLowerCase().includes(q));
    }, [choiceOptions, onQueryChange, query]);

    useLayoutEffect(() => {
      searchRef.current?.setCustomValidity(
        required && !selectedOption ? "Choose an option from the list." : "",
      );
    }, [required, selectedOption]);
    useLayoutEffect(() => {
      const list = listRef.current;
      const option = open && active >= 0 ? list?.children[active] : undefined;
      if (!list || !option) return;
      const bounds = list.getBoundingClientRect();
      const row = option.getBoundingClientRect();
      if (row.top < bounds.top) list.scrollTop += row.top - bounds.top;
      else if (row.bottom > bounds.bottom) list.scrollTop += row.bottom - bounds.bottom;
    }, [open, active, listId]);

    useLayoutEffect(() => {
      const anchor = searchRef.current;
      const list = listRef.current;
      if (!open || !anchor || !list) return;
      const viewport = window.visualViewport;
      const scrollContainer = anchor.closest("dialog, aside");
      const gap = 4;
      const edge = 8;

      function positionList() {
        if (!anchor || !list) return;
        const field = anchor.getBoundingClientRect();
        const container = scrollContainer?.getBoundingClientRect();
        const top = viewport?.offsetTop ?? 0;
        const left = viewport?.offsetLeft ?? 0;
        const bottom = top + (viewport?.height ?? window.innerHeight);
        const right = left + (viewport?.width ?? window.innerWidth);
        const visibleTop = Math.max(top, container?.top ?? top);
        const visibleBottom = Math.min(bottom, container?.bottom ?? bottom);
        const below = bottom - field.bottom - gap - edge;
        const above = field.top - top - gap - edge;
        if (field.bottom <= visibleTop || field.top >= visibleBottom || Math.max(above, below) <= 0) {
          list.style.visibility = "hidden";
          return;
        }

        const desiredHeight = Math.min(224, list.scrollHeight + list.offsetHeight - list.clientHeight);
        const opensAbove = below < desiredHeight && above > below;
        const width = Math.min(field.width, right - left - 2 * edge);
        list.style.width = `${width}px`;
        list.style.left = `${Math.max(left + edge, Math.min(field.left, right - edge - width))}px`;
        list.style.maxHeight = `min(14rem, 40dvh, ${opensAbove ? above : below}px)`;
        list.style.top = `${opensAbove ? field.top - gap - list.offsetHeight : field.bottom + gap}px`;
        list.style.visibility = "visible";
      }

      function onScroll(event: Event) {
        if (event.target !== list) positionList();
      }

      positionList();
      window.addEventListener("scroll", onScroll, { capture: true, passive: true });
      window.addEventListener("resize", positionList);
      viewport?.addEventListener("resize", positionList);
      viewport?.addEventListener("scroll", positionList);
      return () => {
        window.removeEventListener("scroll", onScroll, true);
        window.removeEventListener("resize", positionList);
        viewport?.removeEventListener("resize", positionList);
        viewport?.removeEventListener("scroll", positionList);
      };
    }, [open, disabled, filtered]);
    const commitValue = useCallback(
      (next: string) => {
        if (!isControlled) {
          setInternalValue(next);
        }
        if (hiddenSelectRef.current) {
          hiddenSelectRef.current.value = next;
          hiddenSelectRef.current.dispatchEvent(
            new Event("change", { bubbles: true }),
          );
        }
        setActive(-1);
        setQuery("");
        setOpen(false);
      },
      [isControlled, setQuery],
    );

    useEffect(() => {
      if (!open) return;
      const onDoc = (e: MouseEvent) => {
        if (!rootRef.current?.contains(e.target as Node)) {
          setOpen(false);
          setQuery("");
        }
      };
      document.addEventListener("mousedown", onDoc);
      return () => document.removeEventListener("mousedown", onDoc);
    }, [open, setQuery]);

    return (
      <div className="block text-sm select-field" ref={rootRef}>
        <span className="font-medium text-foreground" id={`${fieldId}-label`}>
          {label}
        </span>
        <div className={`relative mt-1.5 ${className ?? ""}`}>
          <input
            id={fieldId}
            type="text"
            role="combobox"
            ref={searchRef}
            aria-required={required}
            aria-autocomplete="list"
            aria-activedescendant={
              open && active >= 0 ? listId + "-" + active : undefined
            }
            onClick={() => {
              if (!open) {
                setActive(-1);
                setQuery("");
                setOpen(true);
              }
            }}
            autoComplete="off"
            aria-expanded={open}
            aria-controls={listId}
            aria-labelledby={`${fieldId}-label`}
            aria-invalid={Boolean(error)}
            disabled={disabled}
            value={displayValue}
            placeholder={placeholderText}
            className={`${inputClass} pr-10 ${error ? "border-red-400 dark:border-red-500" : ""}`}
            onChange={(e) => {
              setActive(-1);
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => {
              setActive(-1);
              setOpen(true);
              setQuery("");
            }}
            onBlur={(e) => {
              if (!rootRef.current?.contains(e.relatedTarget as Node)) {
                setOpen(false);
                setQuery("");
              }
              onBlur?.(e as unknown as React.FocusEvent<HTMLSelectElement>);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Escape" && open) {
                e.preventDefault();
                e.stopPropagation();
                setOpen(false);
                setQuery("");
                setActive(-1);
              } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                setOpen(true);
                const step = e.key === "ArrowDown" ? 1 : -1;
                let next = open && active >= 0 ? active : step === 1 ? -1 : 0;
                for (let i = 0; i < filtered.length; i++) {
                  next = (next + step + filtered.length) % filtered.length;
                  if (!filtered[next].disabled) {
                    setActive(next);
                    break;
                  }
                }
              } else if (e.key === "Enter" && open) {
                e.preventDefault();
                const choice =
                  filtered[active] ?? filtered.find((o) => !o.disabled);
                if (choice && !choice.disabled) commitValue(choice.value);
              }
            }}
          />
          <span
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"
            aria-hidden
          >
            ▾
          </span>
          {open && !disabled ? (
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              style={{ visibility: "hidden" }}
              className="fixed z-50 overflow-auto rounded-lg border border-border bg-card py-1 shadow-lg"
            >
              {filtered.length === 0 ? (
                <li className="px-3 py-2 text-sm text-muted">No matches</li>
              ) : (
                filtered.map((opt, index) => (
                  <li
                    key={opt.value}
                    id={listId + "-" + index}
                    role="option"
                    aria-selected={opt.value === selectedValue}
                  >
                    <button
                      type="button"
                      tabIndex={-1}
                      disabled={opt.disabled}
                      className={`block w-full px-3 py-2 text-left text-sm hover:bg-elevated disabled:cursor-not-allowed disabled:opacity-50 ${
                        index === active ||
                        (active < 0 && opt.value === selectedValue)
                          ? "bg-accent-muted font-medium"
                          : ""
                      }`}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => commitValue(opt.value)}
                    >
                      {opt.label || "(empty)"}
                    </button>
                  </li>
                ))
              )}
            </ul>
          ) : null}
          <select
            {...props}
            ref={mergeRefs(ref, hiddenSelectRef)}
            {...(isControlled
              ? { value: selectedValue }
              : {
                  defaultValue:
                    defaultValue != null ? String(defaultValue) : undefined,
                })}
            disabled={disabled}
            onChange={onChange}
            onBlur={onBlur}
            hidden
            tabIndex={-1}
            aria-hidden
            className="pointer-events-none absolute h-0 w-0 overflow-hidden opacity-0"
          >
            {children}
          </select>
        </div>
        {error ? (
          <span className="mt-1 block text-xs text-red-600 dark:text-red-400">
            {error}
          </span>
        ) : null}
      </div>
    );
  },
);
