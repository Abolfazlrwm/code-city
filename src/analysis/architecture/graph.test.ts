import { describe, expect, it } from 'vitest';
import {
  adjacency,
  condense,
  cycleThrough,
  layersOfDag,
  reachCount,
  reverse,
  shortestPath,
  stronglyConnectedComponents,
} from './graph.ts';

// 0 → 1 → 2 → 0 is a cycle; 2 → 3 → 4; 5 is alone; 6 → 4.
const graph = adjacency(7, [
  [0, 1],
  [1, 2],
  [2, 0],
  [2, 3],
  [3, 4],
  [6, 4],
  [0, 1], // duplicates and self-loops are dropped
  [5, 5],
]);

describe('stronglyConnectedComponents', () => {
  it('finds cycles and lists dependencies before dependents', () => {
    const components = stronglyConnectedComponents(graph);
    expect(components.filter((c) => c.length > 1)).toEqual([[0, 1, 2]]);
    const order = components.map((c) => c[0]);
    // 4 is a dependency of 3, which is a dependency of the 0-1-2 cycle.
    expect(order.indexOf(4)).toBeLessThan(order.indexOf(3));
    expect(order.indexOf(3)).toBeLessThan(order.indexOf(0));
  });

  it('copes with long chains without recursion', () => {
    const n = 50_000;
    const chain = adjacency(
      n,
      Array.from({ length: n - 1 }, (_, i): [number, number] => [i, i + 1]),
    );
    expect(stronglyConnectedComponents(chain)).toHaveLength(n);
    expect(layersOfDag(chain)[0]).toBe(n - 1);
  });
});

describe('condensation and layers', () => {
  it('layers components from foundations (0) upwards', () => {
    const { componentOf, dag } = condense(graph);
    const layers = layersOfDag(dag);
    const layerOf = (node: number): number => layers[componentOf[node] ?? 0] ?? -1;
    expect(layerOf(4)).toBe(0);
    expect(layerOf(5)).toBe(0);
    expect(layerOf(3)).toBe(1);
    expect(layerOf(0)).toBe(2);
    expect(layerOf(1)).toBe(2);
    expect(layerOf(6)).toBe(1);
  });
});

describe('reach and paths', () => {
  it('counts transitive dependents on the reversed graph', () => {
    // Everything except 5 depends on 4, directly or not.
    expect(reachCount(reverse(graph), 4)).toBe(5);
    expect(reachCount(reverse(graph), 4, 2)).toBe(2);
    expect(reachCount(graph, 5)).toBe(0);
  });

  it('finds shortest paths and concrete cycles', () => {
    expect(shortestPath(graph, 0, 4)).toEqual([0, 1, 2, 3, 4]);
    expect(shortestPath(graph, 4, 0)).toBeNull();
    expect(cycleThrough(graph, [0, 1, 2], 1)).toEqual([1, 2, 0, 1]);
    expect(cycleThrough(graph, [3], 3)).toBeNull();
  });
});
