import { Link, useParams } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import ErrorBanner from '../components/ErrorBanner';
import { SeverityBadge, StatusBadge } from '../components/Badges';
import ImpactTable from '../components/ImpactTable';
import Timeline from '../components/Timeline';
import IncidentControls from '../components/IncidentControls';
import PostmortemEditor from '../components/PostmortemEditor';
import useIncident from '../hooks/useIncident';
import usePostmortem from '../hooks/usePostmortem';
import { formatDateTime, formatDuration } from '../utils/format';

// Thin page: the incident comes from useIncident, the postmortem from usePostmortem.
// Everything shown is the incident's stored copy (names, snapshot), never the live graph (C6).
export default function IncidentDetailPage() {
  const { id } = useParams();
  const { incident, loading, error, clearError, busy, actions } = useIncident(id);
  const resolved = incident?.status === 'resolved';
  const pm = usePostmortem(id, resolved);

  return (
    <div className="app">
      <AppHeader />
      {/* Without an incident the error is shown in the page body instead. */}
      {incident && <ErrorBanner message={error} onDismiss={clearError} />}

      <main className="page">
        <Link to="/incidents">← All incidents</Link>

        {loading && <p className="muted">Loading…</p>}

        {!loading && !incident && (
          <section className="card section">
            <p className="inline-error" role="alert">
              {error || 'Incident not found'}
            </p>
            <Link to="/incidents">Back to incidents</Link>
          </section>
        )}

        {incident && (
          <>
            <div className="page-title">
              <h2>{incident.title}</h2>
              <SeverityBadge severity={incident.severity} />
              <StatusBadge status={incident.status} />
            </div>

            <section className="card">
              <dl className="incident-meta">
                <div>
                  <dt>Root service</dt>
                  <dd>
                    {incident.rootServiceName} ({incident.rootServiceCriticality})
                  </dd>
                </div>
                <div>
                  <dt>Severity</dt>
                  <dd>{incident.severity}</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>{incident.status}</dd>
                </div>
                <div>
                  <dt>Started</dt>
                  <dd>{formatDateTime(incident.startedAt)}</dd>
                </div>
                <div>
                  <dt>Resolved</dt>
                  <dd>{formatDateTime(incident.resolvedAt)}</dd>
                </div>
                <div>
                  <dt>Duration</dt>
                  <dd>
                    {resolved ? formatDuration(incident.startedAt, incident.resolvedAt) : 'Ongoing'}
                  </dd>
                </div>
              </dl>
            </section>

            {!resolved && <IncidentControls incident={incident} busy={busy} actions={actions} />}

            {resolved && pm.loading && <p className="muted">Loading postmortem…</p>}
            {resolved && !pm.postmortem && pm.error && (
              <p className="inline-error" role="alert">
                {pm.error}
              </p>
            )}
            {resolved && pm.postmortem && (
              <PostmortemEditor
                key={pm.postmortem.updatedAt}
                postmortem={pm.postmortem}
                saving={pm.saving}
                justSaved={pm.justSaved}
                error={pm.error}
                onSave={pm.save}
              />
            )}

            <div className="incident-columns">
              <section className="card section">
                <h3>Impact snapshot ({incident.impactSnapshot.length} impacted)</h3>
                <ImpactTable snapshot={incident.impactSnapshot} />
              </section>
              <section className="card section">
                <h3>Timeline</h3>
                <Timeline entries={incident.timeline} />
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
