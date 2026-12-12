import { useEffect, useRef } from 'react';
import { ReactFlow, Background, Controls, MarkerType, useNodesState } from '@xyflow/react';
import '@xyflow/react/dist/style.css';

// One node per service, at its stored position, coloured by criticality.
function toNodes(services, selectedId) {
  return services.map((s) => ({
    id: s.id,
    position: { x: s.position.x, y: s.position.y },
    data: {
      label: (
        <div className="node-label">
          <strong>{s.name}</strong>
          <span>{s.criticality}</span>
        </div>
      ),
    },
    className: `service-node crit-${s.criticality}`,
    selected: s.id === selectedId,
  }));
}

// Edge source -> target means "source dependsOn target" (C8), built from dependsOn.
// Ids that are not among the services (left by an interrupted delete) are skipped.
function toEdges(services) {
  const ids = new Set(services.map((s) => s.id));
  return services.flatMap((s) =>
    s.dependsOn
      .filter((depId) => ids.has(depId))
      .map((depId) => ({
        id: `${s.id}->${depId}`,
        source: s.id,
        target: depId,
        markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
      }))
  );
}

export default function ArchitectureGraph({ services, selectedId, onSelect, onMove, onConnect }) {
  // React Flow keeps its own copy of the nodes so a drag can move them on screen;
  // that copy is rebuilt from the API data after every refetch.
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  useEffect(() => {
    setNodes(toNodes(services, selectedIdRef.current));
  }, [services, setNodes]);

  const edges = toEdges(services);

  // Never apply a "remove" change locally: deleting only happens through the API.
  // React Flow 13 passes a NodeChangeset object, not an array (it has no .filter):
  // drop its "remove" changes, then apply the rest (position, dimensions, select).
  function handleNodesChange(changes) {
    for (const change of changes.getByType('remove')) changes.remove(change);
    onNodesChange(changes);
  }

  // The only place positions are saved. Saves every node that moved (a
  // multi-selection drags several). An API error snaps them back on refetch.
  function handleNodeDragStop(_event, node, draggedNodes) {
    const moved = draggedNodes && draggedNodes.length ? draggedNodes : [node];
    for (const n of moved) {
      const stored = services.find((s) => s.id === n.id);
      if (stored && (stored.position.x !== n.position.x || stored.position.y !== n.position.y)) {
        onMove(n.id, { x: n.position.x, y: n.position.y });
      }
    }
  }

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      onNodesChange={handleNodesChange}
      onNodeDragStop={handleNodeDragStop}
      onConnect={({ source, target }) => onConnect(source, target)}
      onNodeClick={(_event, node) => onSelect(node.id)}
      onPaneClick={() => onSelect(null)}
      deleteKeyCode={null}
      // React Flow 13 follows the OS theme by default; the rest of the app is light.
      // (v13 replaced v12's colorMode prop with forceColorMode.)
      forceColorMode="light"
      fitView
      fitViewOptions={{ padding: 0.2 }}
    >
      <Background />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}
