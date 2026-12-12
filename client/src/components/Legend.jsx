import { CRITICALITIES } from '../api/services';

export default function Legend() {
  return (
    <div className="card legend">
      <h2>Legend</h2>
      <ul>
        {CRITICALITIES.map((c) => (
          <li key={c}>
            <span className={`swatch crit-${c}`} /> {c}
          </li>
        ))}
      </ul>
      <p>A -&gt; B: A depends on B. Failure spreads against the arrows.</p>
      <p className="muted">
        Drag from a node&apos;s bottom handle to another node&apos;s top handle to add a dependency.
      </p>
    </div>
  );
}
