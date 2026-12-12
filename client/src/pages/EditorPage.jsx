import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import AppHeader from '../components/AppHeader';
import AddServiceForm from '../components/AddServiceForm';
import ErrorBanner from '../components/ErrorBanner';
import Legend from '../components/Legend';
import ArchitectureGraph from '../components/ArchitectureGraph';
import ServicePanel from '../components/ServicePanel';
import SimulationPanel from '../components/SimulationPanel';
import useServices from '../hooks/useServices';
import useSimulation from '../hooks/useSimulation';

// Thin page: data and API calls live in useServices and useSimulation; this only
// lays things out and connects them.
export default function EditorPage() {
  const navigate = useNavigate();
  const simulation = useSimulation();
  // A successful edit of the graph makes the shown blast radius stale: clear it.
  const { services, selected, selectedId, setSelectedId, error, clearError, loading, actions } =
    useServices({ onGraphChange: simulation.clear });

  // What the graph needs to colour nodes; rebuilt only when a new result arrives.
  const highlight = useMemo(
    () =>
      simulation.result
        ? {
            failedId: simulation.result.failed.id,
            impactedIds: new Set(simulation.result.impacted.map((s) => s.id)),
          }
        : null,
    [simulation.result]
  );

  async function handleDeclare(title) {
    const incident = await simulation.declare(title);
    if (!incident) return false;
    navigate(`/incidents/${incident.id}`);
    return true;
  }

  // A failed simulate request has no summary panel to show its error in.
  const simulateError = !simulation.result ? simulation.error : '';
  const showRightColumn = Boolean(selected || simulation.result);

  return (
    <div className="app">
      <AppHeader />

      <ErrorBanner
        message={error || simulateError}
        onDismiss={() => {
          clearError();
          if (simulateError) simulation.clear();
        }}
      />

      <main className={showRightColumn ? 'editor has-panel' : 'editor'}>
        <div className="sidebar">
          <AddServiceForm services={services} onAdd={actions.add} />
          <Legend />
        </div>

        <section className="graph-canvas">
          {loading ? (
            <p className="canvas-message" role="status">
              <span className="spinner" aria-hidden="true" /> Loading services…
            </p>
          ) : (
            <>
              {services.length === 0 && (
                <p className="canvas-message" role="status">
                  No services yet. Add one on the left.
                </p>
              )}
              <ArchitectureGraph
                services={services}
                selectedId={selectedId}
                simulation={highlight}
                onSelect={setSelectedId}
                onMove={actions.move}
                onConnect={actions.connect}
              />
            </>
          )}
        </section>

        {showRightColumn && (
          <div className="right-column">
            {selected && (
              <ServicePanel
                key={`${selected.id}-${selected.updatedAt}`}
                service={selected}
                services={services}
                onSave={actions.update}
                onDelete={actions.remove}
                onRemoveDependency={actions.disconnect}
                onSimulate={simulation.simulate}
                simulating={simulation.loading}
                onClose={() => setSelectedId(null)}
              />
            )}
            {simulation.result && (
              <SimulationPanel
                key={simulation.result.failed.id}
                result={simulation.result}
                error={simulation.error}
                onClear={simulation.clear}
                onDeclare={handleDeclare}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
