import { Link } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import ErrorBanner from '../components/ErrorBanner';
import PageState from '../components/PageState';
import { SeverityBadge, StatusBadge } from '../components/Badges';
import useIncidents from '../hooks/useIncidents';
import { formatDateTime } from '../utils/format';

// Thin page: the list comes from useIncidents, newest first (server order).
export default function IncidentsPage() {
  const { incidents, loading, error, clearError } = useIncidents();

  return (
    <div className="app">
      <AppHeader />
      <ErrorBanner message={error} onDismiss={clearError} />

      <main className="page">
        <div className="page-title">
          <h2>Incidents</h2>
        </div>

        {loading ? (
          <PageState loading>Loading incidents…</PageState>
        ) : incidents.length === 0 ? (
          error ? (
            <PageState error>Incidents could not be loaded.</PageState>
          ) : (
            <PageState>
              <strong>No incidents yet</strong>
              <span>
                Simulate a failure on the <Link to="/">Architecture</Link> page and declare one.
              </span>
            </PageState>
          )
        ) : (
          <section className="card">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Root service</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Started</th>
                </tr>
              </thead>
              <tbody>
                {incidents.map((incident) => (
                  <tr key={incident.id}>
                    <td>
                      <Link to={`/incidents/${incident.id}`}>{incident.title}</Link>
                    </td>
                    <td>{incident.rootServiceName}</td>
                    <td>
                      <SeverityBadge severity={incident.severity} />
                    </td>
                    <td>
                      <StatusBadge status={incident.status} />
                    </td>
                    <td>{formatDateTime(incident.startedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </main>
    </div>
  );
}
