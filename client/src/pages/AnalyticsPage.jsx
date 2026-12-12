import { Link } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import ErrorBanner from '../components/ErrorBanner';
import PageState from '../components/PageState';
import StatCard from '../components/StatCard';
import IncidentsPerWeekChart from '../components/IncidentsPerWeekChart';
import useAnalytics from '../hooks/useAnalytics';

// Thin page: the C7 summary comes from useAnalytics.
export default function AnalyticsPage() {
  const { summary, loading, error, clearError } = useAnalytics();

  return (
    <div className="app">
      <AppHeader />
      <ErrorBanner message={error} onDismiss={clearError} />

      <main className="page">
        <div className="page-title">
          <h2>Analytics</h2>
        </div>

        {loading && <PageState loading>Loading analytics…</PageState>}
        {!loading && !summary && error && (
          <PageState error>Analytics could not be loaded.</PageState>
        )}

        {summary && (
          <>
            <div className="stat-grid">
              <StatCard
                label="MTTR"
                value={summary.mttrMinutes === null ? '—' : `${summary.mttrMinutes} min`}
                note={
                  summary.mttrMinutes === null
                    ? 'No resolved incidents yet'
                    : 'Mean time from start to resolve'
                }
              />
              <StatCard
                label="Most fragile service"
                value={summary.mostFragileService ? summary.mostFragileService.name : '—'}
                note={
                  summary.mostFragileService
                    ? `Root of ${summary.mostFragileService.count} incident${
                        summary.mostFragileService.count === 1 ? '' : 's'
                      }`
                    : 'No incidents yet'
                }
              />
              <StatCard label="Open" value={summary.totals.open} />
              <StatCard label="Investigating" value={summary.totals.investigating} />
              <StatCard label="Resolved" value={summary.totals.resolved} />
            </div>

            <section className="card section">
              <h3>Incidents per week</h3>
              {summary.incidentsPerWeek.length === 0 ? (
                <div className="page-state">
                  <span>
                    No incidents yet. Simulate a failure on the <Link to="/">Architecture</Link>{' '}
                    page and declare one.
                  </span>
                </div>
              ) : (
                <IncidentsPerWeekChart data={summary.incidentsPerWeek} />
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
