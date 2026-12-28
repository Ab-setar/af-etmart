import { Component } from 'react';

// Shows a friendly page if a screen crashes, instead of a blank window.
export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="mx-auto max-w-xl p-6">
        <h1 className="text-2xl font-bold">Something went wrong</h1>
        <p className="mt-2">Please reload the page. If the problem continues, try again later.</p>
        <button type="button" onClick={() => window.location.reload()} className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 font-medium text-white">
          Reload
        </button>
      </main>
    );
  }
}
