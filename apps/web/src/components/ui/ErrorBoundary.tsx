import { Component, type ReactNode } from 'react';
import { translate } from '../../i18n';
import { useUiStore } from '../../store/uiStore';

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    const { locale } = useUiStore.getState();
    return (
      <main className="mx-auto max-w-md p-10 text-center">
        <h1 className="display text-xl">{translate(locale, 'ui.crash')}</h1>
        <button
          type="button"
          className="btn btn-primary mt-4"
          onClick={() => {
            useUiStore.getState().navigate({ view: 'hub' });
            this.setState({ failed: false });
          }}
        >
          {translate(locale, 'score.hub')}
        </button>
      </main>
    );
  }
}
