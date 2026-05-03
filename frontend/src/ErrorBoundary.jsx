import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error(error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: '100vh',
            padding: 24,
            fontFamily: 'system-ui, sans-serif',
            background: '#020811',
            color: '#e0e1dd',
          }}
        >
          <h1 style={{ color: '#00d4ff', fontSize: 18 }}>Something went wrong</h1>
          <pre
            style={{
              marginTop: 16,
              padding: 12,
              background: '#07172a',
              border: '1px solid rgba(0,212,255,0.35)',
              borderRadius: 8,
              overflow: 'auto',
              fontSize: 13,
              whiteSpace: 'pre-wrap',
            }}
          >
            {this.state.error?.message || String(this.state.error)}
          </pre>
          <button
            type="button"
            style={{
              marginTop: 16,
              padding: '8px 16px',
              cursor: 'pointer',
              background: 'rgba(0,212,255,0.15)',
              border: '1px solid #00d4ff',
              color: '#e0e1dd',
              borderRadius: 6,
            }}
            onClick={() => window.location.reload()}
          >
            Reload page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
