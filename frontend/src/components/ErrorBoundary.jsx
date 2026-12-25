import { Component } from "react";
import "./EmptyState.css";

// Shows a message instead of an empty page when a component crashes while rendering.
//
// This has to be a class: React has no hook for catching rendering errors.
// It uses plain HTML only, so it still works when another component is broken.
export default class ErrorBoundary extends Component {
  state = { hasError: false };

  // React calls this after a crash. The returned object becomes the new state.
  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const reloadPage = this.props.onReload || (() => window.location.reload());

    return (
      <div className="empty-state empty-state--error" role="alert">
        <h1 className="empty-state__title">Something went wrong</h1>
        <p className="empty-state__message">
          Tasks that were already saved are safe. Reload the page to continue.
        </p>
        <button type="button" className="button button--primary" onClick={reloadPage}>
          Reload page
        </button>
      </div>
    );
  }
}
