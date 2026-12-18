import { Component } from "react";
import { reportFault } from "../lib/faultReport.js";

// Last line of defence for the whole app. A render fault drops all booking data from memory (nothing private stays on screen),
// tells the operator plainly, and offers a reload. It never shows the error message, stack or any record content.
export class ErrorBoundary extends Component {
  state = { failed: false, reference: "" };
  static getDerivedStateFromError() {
    const reference = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : String(Date.now() % 1e8);
    return { failed: true, reference };
  }
  componentDidCatch(error) {
    // Only the error class and a local reference leave this component; component stacks and messages can contain booking text.
    console.error(`UI fault ${this.state.reference}: ${error?.name ?? "Error"}`);
    reportFault("render", error, this.state.reference);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="app-fault" role="alert">
        <h1>Something went wrong</h1>
        <p>The dashboard stopped showing this view. This error did not send anything, but an action you started just before it may have completed. Reload, and check the booking before repeating that action.</p>
        <p className="app-fault__ref">Reference {this.state.reference}</p>
        <button type="button" className="button button--secondary" onClick={() => window.location.reload()}>Reload</button>
      </main>
    );
  }
}
