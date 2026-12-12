// Unit tests for utils/graph.js. Plain objects, string ids, no DB.
// DRAFT: every expected value below is derived from SPEC §5, §7 and C5 and is to be
// verified by the user. The comment on each assertion says why that value is expected.
const { wouldCreateCycle, computeBlastRadius, severityFor } = require('../utils/graph');

// svc('A', 'critical', ['B']) -> { id: 'A', name: 'A', criticality: 'critical', dependsOn: ['B'] }
function svc(id, criticality = 'low', dependsOn = [], name = id) {
  return { id, name, criticality, dependsOn };
}

// §7 demo architecture. "X dependsOn Y" means X breaks if Y fails.
const DEMO = [
  svc('web', 'low', ['gateway'], 'Web App'),
  svc('gateway', 'medium', ['auth', 'payments'], 'API Gateway'),
  svc('auth', 'critical', ['db'], 'Auth Service'),
  svc('payments', 'critical', ['db', 'stripe'], 'Payments'),
  svc('db', 'critical', [], 'Database'),
  svc('stripe', 'medium', [], 'Stripe API'),
];

// impacted as [name, depth] pairs, in the returned order.
function namesAndDepths(result) {
  return result.impacted.map((s) => [s.name, s.depth]);
}

describe('wouldCreateCycle(services, fromId, toId) — adding "from dependsOn to"', () => {
  test('G1. self: A dependsOn A is a cycle', () => {
    const services = [svc('A')];
    expect(wouldCreateCycle(services, 'A', 'A')).toBe(true); // A reaches itself in 0 hops
  });

  test('G2. duplicate: re-adding an existing edge A->B is not a cycle', () => {
    const services = [svc('A', 'low', ['B']), svc('B')];
    // B cannot reach A, so no cycle; rejecting the duplicate is the service layer's job.
    expect(wouldCreateCycle(services, 'A', 'B')).toBe(false);
  });

  test('G3. 2-node cycle: A->B exists, adding B->A', () => {
    const services = [svc('A', 'low', ['B']), svc('B')];
    expect(wouldCreateCycle(services, 'B', 'A')).toBe(true); // A already reaches B
  });

  test('G4. 3-node cycle: A->B, B->C exist, adding C->A', () => {
    const services = [svc('A', 'low', ['B']), svc('B', 'low', ['C']), svc('C')];
    expect(wouldCreateCycle(services, 'C', 'A')).toBe(true); // A reaches C via B
  });

  test('G5. no cycle: A->B exists, adding A->C', () => {
    const services = [svc('A', 'low', ['B']), svc('B'), svc('C')];
    expect(wouldCreateCycle(services, 'A', 'C')).toBe(false); // C reaches nothing
  });

  test('G6. closing a diamond is not a cycle: A->B, A->C, B->D exist, adding C->D', () => {
    const services = [svc('A', 'low', ['B', 'C']), svc('B', 'low', ['D']), svc('C'), svc('D')];
    // Two paths A->...->D is fine; D reaches nothing, so it cannot reach C.
    expect(wouldCreateCycle(services, 'C', 'D')).toBe(false);
  });

  test('G7. disconnected components: A->B and X->Y, adding B->X', () => {
    const services = [svc('A', 'low', ['B']), svc('B'), svc('X', 'low', ['Y']), svc('Y')];
    expect(wouldCreateCycle(services, 'B', 'X')).toBe(false); // X reaches only Y, never B
  });
});

describe('computeBlastRadius(services, failedId)', () => {
  test('G8. direct: A->B, B fails -> A at depth 1; failed is { id, name, criticality }', () => {
    const services = [svc('A', 'low', ['B']), svc('B', 'medium')];
    const result = computeBlastRadius(services, 'B');

    expect(result.failed).toEqual({ id: 'B', name: 'B', criticality: 'medium' });
    expect(result.impacted).toEqual([{ id: 'A', name: 'A', criticality: 'low', depth: 1 }]);
  });

  test('G9. indirect: A->B->C, C fails -> B at 1, A at 2', () => {
    const services = [svc('A', 'low', ['B']), svc('B', 'low', ['C']), svc('C')];
    expect(namesAndDepths(computeBlastRadius(services, 'C'))).toEqual([
      ['B', 1], // B depends on C directly
      ['A', 2], // A depends on C through B
    ]);
  });

  test('G10. diamond: A->B, A->C, B->D, C->D, D fails -> B 1, C 1, A 2, A exactly once', () => {
    const services = [
      svc('A', 'low', ['B', 'C']),
      svc('B', 'low', ['D']),
      svc('C', 'low', ['D']),
      svc('D'),
    ];
    const result = computeBlastRadius(services, 'D');

    expect(namesAndDepths(result)).toEqual([
      ['B', 1],
      ['C', 1],
      ['A', 2], // reachable via B and via C, listed once
    ]);
    expect(result.counts.total).toBe(4); // D + B + C + A, A not double-counted
  });

  test('G11. shortest depth: A->D and A->B->D, D fails -> A at depth 1, not 2', () => {
    const services = [svc('A', 'low', ['B', 'D']), svc('B', 'low', ['D']), svc('D')];
    expect(namesAndDepths(computeBlastRadius(services, 'D'))).toEqual([
      ['A', 1], // direct edge A->D wins over A->B->D
      ['B', 1],
    ]);
  });

  test('G12. disconnected: X->Y unrelated to D -> X and Y not impacted', () => {
    const services = [svc('A', 'low', ['D']), svc('D'), svc('X', 'low', ['Y']), svc('Y')];
    const ids = computeBlastRadius(services, 'D').impacted.map((s) => s.id);
    expect(ids).toEqual(['A']); // only A depends on D
  });

  test('G13. no dependents: top service A fails -> nothing impacted, total 1, critical 0, SEV3', () => {
    const services = [svc('A', 'low', ['B']), svc('B', 'critical')];
    const result = computeBlastRadius(services, 'A');

    expect(result.impacted).toEqual([]); // nothing depends on A
    expect(result.counts).toEqual({ total: 1, critical: 0 }); // just A, which is low
    expect(result.severity).toBe('SEV3');
  });

  test('G14. impacted sorted by depth, then name; failed service never in impacted', () => {
    // Inserted Zeta before Alpha so insertion order differs from name order.
    const services = [
      svc('f', 'low', [], 'Failed'),
      svc('z', 'low', ['f'], 'Zeta'),
      svc('a', 'low', ['f'], 'Alpha'),
      svc('b', 'low', ['z'], 'Beta'),
    ];
    const result = computeBlastRadius(services, 'f');

    expect(namesAndDepths(result)).toEqual([
      ['Alpha', 1], // depth 1, A before Z
      ['Zeta', 1],
      ['Beta', 2], // depth 2 comes after every depth 1, despite B < Z
    ]);
    expect(result.impacted.map((s) => s.id)).not.toContain('f');
  });

  test('G15. §7 Database fails -> Auth, Payments, Gateway, Web; total 5, critical 3, SEV1', () => {
    const result = computeBlastRadius(DEMO, 'db');

    expect(result.failed).toEqual({ id: 'db', name: 'Database', criticality: 'critical' });
    expect(namesAndDepths(result)).toEqual([
      ['Auth Service', 1], // Auth -> Database
      ['Payments', 1], // Payments -> Database
      ['API Gateway', 2], // Gateway -> Auth/Payments -> Database
      ['Web App', 3], // Web -> Gateway -> ... -> Database
    ]);
    // total = Database + 4 impacted; critical = Database, Auth Service, Payments
    expect(result.counts).toEqual({ total: 5, critical: 3 });
    expect(result.severity).toBe('SEV1'); // 3 critical >= 2
  });

  test('G16. §7 Stripe API fails -> Payments, Gateway, Web; total 4, critical 1, SEV2', () => {
    const result = computeBlastRadius(DEMO, 'stripe');

    expect(result.failed).toEqual({ id: 'stripe', name: 'Stripe API', criticality: 'medium' });
    expect(namesAndDepths(result)).toEqual([
      ['Payments', 1],
      ['API Gateway', 2],
      ['Web App', 3],
    ]); // Auth Service and Database do not depend on Stripe
    // critical = Payments only (Stripe medium, Gateway medium, Web low)
    expect(result.counts).toEqual({ total: 4, critical: 1 });
    expect(result.severity).toBe('SEV2'); // exactly 1 critical
  });

  test('G17. §7 Web App fails -> nothing impacted; total 1, critical 0, SEV3', () => {
    const result = computeBlastRadius(DEMO, 'web');

    expect(result.failed).toEqual({ id: 'web', name: 'Web App', criticality: 'low' });
    expect(result.impacted).toEqual([]); // nothing depends on Web App
    expect(result.counts).toEqual({ total: 1, critical: 0 }); // Web App is low
    expect(result.severity).toBe('SEV3');
  });
});

describe('robustness: data the API would never write', () => {
  test('G19. a dependsOn id that is not among the services is skipped by both functions', () => {
    const services = [svc('A', 'low', ['ghost', 'B']), svc('B'), svc('C', 'low', ['ghost'])];

    const result = computeBlastRadius(services, 'B'); // must not throw on 'ghost'
    expect(namesAndDepths(result)).toEqual([['A', 1]]); // A still depends on B
    expect(result.counts).toEqual({ total: 2, critical: 0 }); // B + A, both low

    expect(wouldCreateCycle(services, 'B', 'C')).toBe(false); // C reaches only the ghost
    expect(wouldCreateCycle(services, 'B', 'A')).toBe(true); // the ghost doesn't stop A -> B
  });

  test('G20. both functions terminate on data that already contains a cycle', () => {
    // A -> B -> C -> A is a cycle; D -> A hangs off it. A hang fails on the test timeout.
    const services = [
      svc('A', 'low', ['B']),
      svc('B', 'low', ['C']),
      svc('C', 'low', ['A']),
      svc('D', 'low', ['A']),
    ];

    // The walk from A goes A -> B -> C -> A (already visited) and never reaches D.
    expect(wouldCreateCycle(services, 'D', 'A')).toBe(false);

    const result = computeBlastRadius(services, 'A');
    expect(namesAndDepths(result)).toEqual([
      ['C', 1], // C dependsOn A
      ['D', 1], // D dependsOn A
      ['B', 2], // B dependsOn C; B's dependent A is the failed service, not re-added
    ]);
    expect(result.impacted.map((s) => s.id)).not.toContain('A');
    expect(result.counts.total).toBe(4);
  });

  test('G21. computeBlastRadius throws on an unknown failedId', () => {
    expect(() => computeBlastRadius(DEMO, 'nope')).toThrow();
    expect(() => computeBlastRadius([], 'A')).toThrow();
  });
});

describe('severityFor(criticalCount)', () => {
  test('G18. 0 -> SEV3, 1 -> SEV2, 2 -> SEV1, 5 -> SEV1', () => {
    expect(severityFor(0)).toBe('SEV3'); // no critical service affected
    expect(severityFor(1)).toBe('SEV2'); // exactly one
    expect(severityFor(2)).toBe('SEV1'); // two or more
    expect(severityFor(5)).toBe('SEV1');
  });
});
