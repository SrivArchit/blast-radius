import AppHeader from '../components/AppHeader';
import AddServiceForm from '../components/AddServiceForm';
import Legend from '../components/Legend';
import ArchitectureGraph from '../components/ArchitectureGraph';
import ServicePanel from '../components/ServicePanel';
import useServices from '../hooks/useServices';

// Thin page: data and API calls live in useServices; this only lays things out.
export default function EditorPage() {
  const { services, selected, selectedId, setSelectedId, error, clearError, loading, actions } =
    useServices();

  return (
    <div className="app">
      <AppHeader />

      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="link-button" onClick={clearError} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      <main className={selected ? 'editor has-panel' : 'editor'}>
        <div className="sidebar">
          <AddServiceForm services={services} onAdd={actions.add} />
          <Legend />
        </div>

        <section className="graph-canvas">
          {loading ? (
            <p className="canvas-message">Loading…</p>
          ) : (
            <>
              {services.length === 0 && (
                <p className="canvas-message">No services yet. Add one on the left.</p>
              )}
              <ArchitectureGraph
                services={services}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onMove={actions.move}
                onConnect={actions.connect}
              />
            </>
          )}
        </section>

        {selected && (
          <ServicePanel
            key={`${selected.id}-${selected.updatedAt}`}
            service={selected}
            services={services}
            onSave={actions.update}
            onDelete={actions.remove}
            onRemoveDependency={actions.disconnect}
            onClose={() => setSelectedId(null)}
          />
        )}
      </main>
    </div>
  );
}
