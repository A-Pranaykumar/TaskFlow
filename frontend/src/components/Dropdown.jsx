import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import "./Dropdown.css";

// A button that opens a small list of choices.
// Used for sorting, the theme, the account and the "More" views.
//
// Leave out selectedValue when the items are actions, such as "Sign out".
// items: [{ value, label, icon?, count? }]
function Dropdown({
  buttonLabel,
  buttonClassName,
  buttonContent,
  heading,
  items,
  selectedValue,
  onSelect,
  align = "right",
}) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  // While open: move focus into the menu, and close it when the user clicks elsewhere.
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const menu = menuRef.current;
    const firstChoice = menu.querySelector("[aria-pressed='true']") || menu.querySelector("button");
    firstChoice.focus({ preventScroll: true });

    function handlePointerDown(event) {
      if (!containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isOpen]);

  function closeAndFocusButton() {
    setIsOpen(false);
    buttonRef.current.focus({ preventScroll: true });
  }

  function handleKeyDown(event) {
    if (event.key === "Escape" && isOpen) {
      // Only close the menu, not the search field as well.
      event.stopPropagation();
      closeAndFocusButton();
    }
  }

  // Close when keyboard focus moves somewhere else with Tab.
  function handleBlur(event) {
    const newFocus = event.relatedTarget;
    if (newFocus && !containerRef.current.contains(newFocus)) {
      setIsOpen(false);
    }
  }

  function handleSelect(value) {
    closeAndFocusButton();
    onSelect(value);
  }

  return (
    <div className="dropdown" ref={containerRef} onKeyDown={handleKeyDown} onBlur={handleBlur}>
      <button
        ref={buttonRef}
        type="button"
        className={buttonClassName}
        aria-label={buttonLabel}
        aria-expanded={isOpen}
        title={buttonLabel}
        onClick={() => setIsOpen(!isOpen)}
      >
        {buttonContent}
      </button>

      {isOpen && (
        <div
          ref={menuRef}
          className={`dropdown__menu dropdown__menu--${align}`}
          role="group"
          aria-label={buttonLabel}
        >
          {heading && <p className="dropdown__heading">{heading}</p>}

          {items.map((item) => {
            const Icon = item.icon;
            const isSelected = item.value === selectedValue;

            return (
              <button
                key={item.value}
                type="button"
                className="dropdown__item"
                aria-pressed={selectedValue === undefined ? undefined : isSelected}
                onClick={() => handleSelect(item.value)}
              >
                {Icon && <Icon size={18} aria-hidden="true" />}
                {item.label}
                <span className="dropdown__item-end">
                  {item.count}
                  {item.count === undefined && isSelected && <Check size={16} aria-hidden="true" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default Dropdown;
