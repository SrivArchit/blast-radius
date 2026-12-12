import { CriticalityBadge } from './Badges';

// The incident's impact snapshot: the impacted services as they were when it was
// declared (stored copy, never the live graph). Already sorted by depth, then name.
export default function ImpactTable({ snapshot }) {
  if (snapshot.length === 0) {
    return <p className="muted">No other services were impacted.</p>;
  }

  return (
    <table className="data-table">
      <thead>
        <tr>
          <th>Service</th>
          <th>Criticality</th>
          <th>Depth</th>
        </tr>
      </thead>
      <tbody>
        {snapshot.map((s) => (
          <tr key={s.serviceId}>
            <td>{s.name}</td>
            <td>
              <CriticalityBadge criticality={s.criticality} />
            </td>
            <td>{s.depth}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
