import { Link, useParams } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import ErrorBanner from '../components/ErrorBanner';
import PageState from '../components/PageState';
import { CriticalityBadge, SeverityBadge, StatusBadge } from '../components/Badges';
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

        {loading && <PageState loading>Loading incident…</PageState>}

        {!loading && !incident && (
          <PageState error>
            <span>{error || 'Incident not found'}</span>
            <Link to="/incidents">Back to incidents</Link>
          </PageState>
        )}

        {incident && (
          <>
            <div className="page-title">
              <h2>{incident.title}</h2>
              <SeverityBadge severity={incident.severity} />
              <StatusBadge status={incident.status} />
            </div>

            <div className="incident-layout">
              <div className="incident-main">
                <section className="card">
                  <dl className="incident-meta">
                    <div>
                      <dt>Root service</dt>
                      <dd>
                        {incident.rootServiceName}
                        <CriticalityBadge criticality={incident.rootServiceCriticality} />
                      </dd>
                    </div>
                    <div>
                      <dt>Severity</dt>
                      <dd>
                        <SeverityBadge severity={incident.severity} />
                      </dd>
                    </div>
                    <div>
                      <dt>Status</dt>
                      <dd>
                        <StatusBadge status={incident.status} />
                      </dd>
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

                <section className="card section">
                  <h3>Impact snapshot ({incident.impactSnapshot.length} impacted)</h3>
                  <ImpactTable snapshot={incident.impactSnapshot} />
                </section>

                <section className="card section">
                  <h3>Timeline</h3>
                  <Timeline entries={incident.timeline} />
                </section>
              </div>

              <div className="incident-side">
                {!resolved && <IncidentControls incident={incident} busy={busy} actions={actions} />}

                {resolved && pm.loading && <PageState loading>Loading postmortem…</PageState>}
                {resolved && !pm.loading && !pm.postmortem && pm.error && (
                  <PageState error>{pm.error}</PageState>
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
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
