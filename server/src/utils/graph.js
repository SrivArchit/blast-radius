// Pure graph logic for Blast Radius: plain objects in, plain objects out.
// No database and no Express, so it can be unit-tested directly.
// A service is { id, name, criticality, dependsOn: [id] }, every id a string.
// "A dependsOn B" means A breaks if B fails.

// Severity from how many critical services are affected (failed + impacted).
function severityFor(criticalCount) {
  if (criticalCount >= 2) return 'SEV1';
  if (criticalCount === 1) return 'SEV2';
  return 'SEV3';
}

function indexById(services) {
  return new Map(services.map((s) => [s.id, s]));
}

// Would adding "fromId dependsOn toId" create a cycle?
// Yes if they are the same service, or if toId can already reach fromId by
// following dependsOn. Depth-first walk with a visited set, so it always ends.
function wouldCreateCycle(services, fromId, toId) {
  if (fromId === toId) return true;

  const byId = indexById(services);
  const stack = [toId];
  const visited = new Set([toId]);

  while (stack.length > 0) {
    const current = byId.get(stack.pop());
    if (!current) continue; // id not in this graph (e.g. a deleted service)

    for (const next of current.dependsOn || []) {
      if (next === fromId) return true;
      if (!visited.has(next)) {
        visited.add(next);
        stack.push(next);
      }
    }
  }
  return false;
}

// Everything that breaks when failedId fails: breadth-first search over the
// reversed dependsOn edges. depth = fewest hops from the failed service.
function computeBlastRadius(services, failedId) {
  const byId = indexById(services);
  const failedService = byId.get(failedId);
  if (!failedService) throw new Error(`Unknown service id: ${failedId}`);

  // Reverse the edges: dependents.get(B) lists every service that depends on B.
  const dependents = new Map(services.map((s) => [s.id, []]));
  for (const s of services) {
    for (const dep of s.dependsOn || []) {
      if (dependents.has(dep)) dependents.get(dep).push(s.id); // skip unknown ids
    }
  }

  // BFS. A node is marked when it is queued, so a service reachable by two
  // paths (the diamond) is queued once, at its shortest depth.
  const depth = new Map([[failedId, 0]]);
  const queue = [failedId];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    for (const next of dependents.get(current)) {
      if (!depth.has(next)) {
        depth.set(next, depth.get(current) + 1);
        queue.push(next);
      }
    }
  }

  const impacted = queue
    .slice(1) // everything except the failed service itself
    .map((id) => {
      const s = byId.get(id);
      return { id, name: s.name, criticality: s.criticality, depth: depth.get(id) };
    })
    .sort((a, b) => a.depth - b.depth || a.name.localeCompare(b.name));

  const failed = {
    id: failedService.id,
    name: failedService.name,
    criticality: failedService.criticality,
  };
  const critical = [failed, ...impacted].filter((s) => s.criticality === 'critical').length;

  return {
    failed,
    impacted,
    counts: { total: impacted.length + 1, critical },
    severity: severityFor(critical),
  };
}

module.exports = { wouldCreateCycle, computeBlastRadius, severityFor };