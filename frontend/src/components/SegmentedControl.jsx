import "./SegmentedControl.css";

// A row of buttons where exactly one is selected (like radio buttons).
// options: [{ value, label, icon?, color? }]
// Set iconOnly to show only icons; the label is still read by screen readers.
function SegmentedControl({ options, value, onChange, ariaLabel, iconOnly = false, size = "md" }) {
  return (
    <div className={`segmented segmented--${size}`} role="radiogroup" aria-label={ariaLabel}>
      {options.map((option) => {
        const isSelected = option.value === value;
        const Icon = option.icon;

        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={isSelected}
            aria-label={iconOnly ? option.label : undefined}
            title={iconOnly ? option.label : undefined}
            className="segmented__option"
            style={option.color ? { "--option-color": option.color } : undefined}
            onClick={() => onChange(option.value)}
          >
            {Icon && <Icon size={15} strokeWidth={2} aria-hidden="true" />}
            {option.color && !Icon && <span className="segmented__dot" aria-hidden="true" />}
            {!iconOnly && <span>{option.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

export default SegmentedControl;
