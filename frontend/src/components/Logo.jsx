import "./Logo.css";

// The TaskFlow mark: a check mark whose long stroke curves forward,
// suggesting tasks that keep flowing.
function Logo({ showWordmark = true }) {
  return (
    <span className="logo">
      <svg className="logo__mark" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" className="logo__tile" />
        <path
          d="M8.75 16.75l4.5 4.5c2.9-4.6 6.1-8.3 10-10.75"
          className="logo__check"
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {showWordmark && (
        <span className="logo__wordmark">
          Task<span className="logo__wordmark-accent">Flow</span>
        </span>
      )}

      {!showWordmark && <span className="visually-hidden">TaskFlow</span>}
    </span>
  );
}

export default Logo;
