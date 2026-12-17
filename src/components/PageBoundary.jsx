import { Component } from "react";

// A fault in one workspace should not blank the whole app. The header and dock stay up, the operator is told
// plainly, and Operations (the working view) keeps working. Reset when the operator moves to another workspace.
export class PageBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(prev) { if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false }); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="page page-fault" role="alert">
        <h2>This page could not be shown</h2>
        <p>Something in the booking data stopped it from loading. Your bookings are not changed. Try another page from the dock, or reload.</p>
        <button type="button" className="button button--secondary" onClick={() => window.location.reload()}>Reload</button>
      </section>
    );
  }
}
