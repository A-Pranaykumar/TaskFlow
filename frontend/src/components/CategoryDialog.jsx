import { useState } from "react";
import { Check, LoaderCircle, Trash2 } from "lucide-react";
import Modal from "./Modal.jsx";
import { CATEGORY_COLORS, CATEGORY_NAME_MAX_LENGTH } from "../utils/taskUtils.js";
import "./CategoryDialog.css";

// Create a new category, or edit / delete an existing one.
// category is null when creating.
function CategoryDialog({ isOpen, category, categories, onClose, onSave, onDelete, isMobile }) {
  let title = "New category";
  if (category) {
    title = "Edit category";
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} isMobile={isMobile} size="sm">
      {isOpen && (
        <CategoryForm
          category={category}
          categories={categories}
          onClose={onClose}
          onSave={onSave}
          onDelete={onDelete}
        />
      )}
    </Modal>
  );
}

function CategoryForm({ category, categories, onClose, onSave, onDelete }) {
  const [name, setName] = useState(category ? category.name : "");
  const [color, setColor] = useState(category ? category.color : CATEGORY_COLORS[0]);
  const [nameError, setNameError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  function validateName() {
    const trimmedName = name.trim();

    if (trimmedName === "") {
      setNameError("Please enter a name.");
      return false;
    }
    if (trimmedName.length > CATEGORY_NAME_MAX_LENGTH) {
      setNameError(`Keep the name under ${CATEGORY_NAME_MAX_LENGTH} characters.`);
      return false;
    }

    // Same rule as the backend: names must be unique, ignoring upper/lower case.
    const duplicate = categories.find((existingCategory) => {
      const isSameName = existingCategory.name.toLowerCase() === trimmedName.toLowerCase();
      const isThisCategory = category !== null && existingCategory.id === category.id;
      return isSameName && !isThisCategory;
    });
    if (duplicate) {
      setNameError("You already have a category with this name.");
      return false;
    }

    setNameError("");
    return true;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (isSubmitting || !validateName()) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError("");

    try {
      await onSave({ name: name.trim(), color: color.toUpperCase() });
      onClose();
    } catch (error) {
      setSubmitError(error.message);
      setIsSubmitting(false);
    }
  }

  const isCustomColor = !CATEGORY_COLORS.includes(color.toUpperCase());

  return (
    <form className="category-form" onSubmit={handleSubmit} noValidate>
      <div className="category-form__fields">
        <div>
          <label className="field-label" htmlFor="category-name">
            Name
          </label>
          <div className="category-form__name">
            <span className="color-dot category-form__preview" style={{ background: color }} aria-hidden="true" />
            <input
              id="category-name"
              className="input category-form__name-input"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (nameError) {
                  setNameError("");
                }
              }}
              placeholder="e.g. Work, Personal, Health"
              maxLength={CATEGORY_NAME_MAX_LENGTH}
              aria-invalid={nameError !== ""}
              aria-describedby={nameError ? "category-name-error" : undefined}
              autoComplete="off"
              autoFocus
            />
          </div>
          {nameError && (
            <p id="category-name-error" className="field-error">
              {nameError}
            </p>
          )}
        </div>

        <fieldset className="category-form__colors">
          <legend className="field-label">Color</legend>
          <div className="category-form__swatches">
            {CATEGORY_COLORS.map((swatchColor) => {
              const isSelected = color.toUpperCase() === swatchColor;
              return (
                <button
                  key={swatchColor}
                  type="button"
                  className="color-swatch"
                  style={{ background: swatchColor }}
                  aria-label={`Color ${swatchColor}`}
                  aria-pressed={isSelected}
                  onClick={() => setColor(swatchColor)}
                >
                  {isSelected && <Check size={14} strokeWidth={3} aria-hidden="true" />}
                </button>
              );
            })}

            {/* Any other color, using the browser's color picker. */}
            <label
              className="color-swatch color-swatch--custom"
              data-selected={isCustomColor}
              title="Custom color"
              style={isCustomColor ? { background: color } : undefined}
            >
              <input
                type="color"
                value={color.toLowerCase()}
                onChange={(event) => setColor(event.target.value.toUpperCase())}
                aria-label="Custom color"
              />
              {isCustomColor && <Check size={14} strokeWidth={3} aria-hidden="true" />}
            </label>
          </div>
        </fieldset>

        {submitError && (
          <p className="category-form__error" role="alert">
            {submitError}
          </p>
        )}
      </div>

      <div className="category-form__footer">
        {category && (
          <button
            type="button"
            className="button button--danger-ghost"
            onClick={() => onDelete(category)}
          >
            <Trash2 size={15} aria-hidden="true" />
            Delete
          </button>
        )}
        <div className="category-form__buttons">
          <button type="button" className="button button--secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button--primary" disabled={isSubmitting}>
            {isSubmitting && <LoaderCircle size={16} className="spinner" aria-hidden="true" />}
            {category ? "Save" : "Create"}
          </button>
        </div>
      </div>
    </form>
  );
}

export default CategoryDialog;
