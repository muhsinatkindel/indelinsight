import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import "./searchable-select.css";

const SearchableSelect = forwardRef(function SearchableSelect(
  {
    options = [],
    value = "",
    onChange,
    name = "",
    id,
    placeholder = "Select...",
    searchPlaceholder = "Search...",
    emptyText = "No matching options",
    className = "",
    disabled = false,
    required = false,
    compact = false,
    "aria-label": ariaLabel,
    "aria-invalid": ariaInvalid,
    "aria-describedby": ariaDescribedBy,
  },
  forwardedRef,
) {
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const searchInputRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuStyle, setMenuStyle] = useState({});

  useImperativeHandle(forwardedRef, () => triggerRef.current);

  const normalizedOptions = useMemo(
    () =>
      options.map((opt) => ({
        value: String(opt.value ?? ""),
        label: String(opt.label ?? opt.value ?? ""),
        disabled: Boolean(opt.disabled),
      })),
    [options],
  );

  const stringValue = String(value ?? "");
  const selectedOption = normalizedOptions.find(
    (opt) => opt.value === stringValue,
  );

  const filteredOptions = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return normalizedOptions;
    return normalizedOptions.filter((opt) =>
      opt.label.toLowerCase().includes(trimmed),
    );
  }, [normalizedOptions, query]);

  const updateMenuPosition = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const menuMaxHeight = 260;
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;
    const width = Math.max(rect.width, 180);
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    const left = Math.min(Math.max(8, rect.left), maxLeft);

    if (openUpward) {
      setMenuStyle({
        position: "fixed",
        left: `${left}px`,
        bottom: `${window.innerHeight - rect.top + 4}px`,
        width: `${width}px`,
        maxHeight: `${Math.min(menuMaxHeight, Math.max(120, spaceAbove))}px`,
      });
    } else {
      setMenuStyle({
        position: "fixed",
        left: `${left}px`,
        top: `${rect.bottom + 4}px`,
        width: `${width}px`,
        maxHeight: `${Math.min(menuMaxHeight, Math.max(120, spaceBelow))}px`,
      });
    }
  };

  useLayoutEffect(() => {
    if (!open) return undefined;
    updateMenuPosition();

    const handleScrollOrResize = (event) => {
      if (menuRef.current?.contains(event?.target)) return;
      updateMenuPosition();
    };
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);
    return () => {
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const selectedIdx = filteredOptions.findIndex(
      (opt) => opt.value === stringValue,
    );
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);

    const frame = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    });

    const handleOutsideClick = (event) => {
      if (
        !triggerRef.current?.contains(event.target) &&
        !menuRef.current?.contains(event.target)
      ) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("pointerdown", handleOutsideClick);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", handleOutsideClick);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
  }, [query]);

  const closeMenu = (restoreFocus = false) => {
    setOpen(false);
    setQuery("");
    if (restoreFocus) {
      triggerRef.current?.focus({ preventScroll: true });
    }
  };

  const selectOption = (opt) => {
    if (!opt || opt.disabled) return;
    onChange?.({
      target: {
        name,
        value: opt.value,
      },
    });
    closeMenu(true);
  };

  const handleKeyDown = (event) => {
    if (disabled) return;
    if (!open) {
      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp" ||
        event.key === "Enter" ||
        event.key === " "
      ) {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!filteredOptions.length) return;
      setActiveIndex((idx) => (idx + 1) % filteredOptions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!filteredOptions.length) return;
      setActiveIndex(
        (idx) => (idx - 1 + filteredOptions.length) % filteredOptions.length,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      const targetOpt = filteredOptions[activeIndex];
      if (targetOpt) selectOption(targetOpt);
    } else if (event.key === "Tab") {
      closeMenu(false);
    }
  };

  const displayLabel = selectedOption ? selectedOption.label : placeholder;
  const isPlaceholder = !selectedOption || selectedOption.value === "";

  return (
    <div
      className={`ss-root ${compact ? "is-compact" : ""} ${open ? "is-open" : ""}`}
    >
      <button
        ref={triggerRef}
        type="button"
        id={id}
        name={name || undefined}
        className={`ss-trigger ${isPlaceholder ? "is-placeholder" : ""} ${className}`.trim()}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        aria-required={required || undefined}
        onClick={() => {
          if (disabled) return;
          if (open) {
            closeMenu(false);
          } else {
            setOpen(true);
          }
        }}
        onKeyDown={handleKeyDown}
      >
        <span className="ss-value">{displayLabel}</span>
        <span
          className={`material-symbols-outlined ss-chevron ${open ? "is-open" : ""}`}
          aria-hidden="true"
        >
          expand_more
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="ss-menu"
            style={menuStyle}
            onKeyDown={handleKeyDown}
          >
            <div className="ss-search-wrap">
              <span
                className="material-symbols-outlined ss-search-icon"
                aria-hidden="true"
              >
                search
              </span>
              <input
                ref={searchInputRef}
                type="text"
                className="ss-search-input"
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoComplete="off"
              />
              {query && (
                <button
                  type="button"
                  className="ss-search-clear"
                  aria-label="Clear search"
                  onClick={() => {
                    setQuery("");
                    searchInputRef.current?.focus();
                  }}
                >
                  <span
                    className="material-symbols-outlined"
                    aria-hidden="true"
                  >
                    close
                  </span>
                </button>
              )}
            </div>

            <div className="ss-list" role="listbox">
              {filteredOptions.length === 0 ? (
                <div className="ss-empty">{emptyText}</div>
              ) : (
                filteredOptions.map((opt, index) => {
                  const isSelected = opt.value === stringValue;
                  const isHighlighted = index === activeIndex;
                  return (
                    <button
                      key={`${opt.value}-${index}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      disabled={opt.disabled}
                      className={`ss-option ${isSelected ? "is-selected" : ""} ${isHighlighted ? "is-highlighted" : ""}`}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => selectOption(opt)}
                    >
                      <span className="ss-option-label">{opt.label}</span>
                      {isSelected && (
                        <span
                          className="material-symbols-outlined ss-option-check"
                          aria-hidden="true"
                        >
                          check
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
});

export default SearchableSelect;
