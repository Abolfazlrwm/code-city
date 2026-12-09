/**
 * Small graph algorithms over integer nodes 0..n-1 with adjacency lists.
 * Iterative throughout: dependency graphs of large repositories are deep
 * enough to overflow the call stack with recursive versions.
 */
export type Adjacency = readonly (readonly number[])[];

/** Build adjacency lists (deduplicated, self-loops dropped) from directed edges. */
export function adjacency(n: number, edges: Iterable<readonly [number, number]>): number[][] {
  const lists: number[][] = Array.from({ length: n }, () => []);
  const seen = new Set<number>();
  for (const [from, to] of edges) {
    if (from === to || from < 0 || to < 0 || from >= n || to >= n) continue;
    const key = from * n + to;
    if (seen.has(key)) continue;
    seen.add(key);
    lists[from]?.push(to);
  }
  return lists;
}

/** The same edges, reversed. */
export function reverse(graph: Adjacency): number[][] {
  const lists: number[][] = Array.from({ length: graph.length }, () => []);
  graph.forEach((targets, from) => {
    for (const to of targets) lists[to]?.push(from);
  });
  return lists;
}

/**
 * Strongly connected components (Tarjan), each sorted ascending, components
 * in reverse topological order of the condensation (dependencies first).
 */
export function stronglyConnectedComponents(graph: Adjacency): number[][] {
  const n = graph.length;
  const index = new Int32Array(n).fill(-1);
  const low = new Int32Array(n);
  const onStack = new Uint8Array(n);
  const stack: number[] = [];
  const components: number[][] = [];
  let counter = 0;
  // Explicit call stack: [node, position in its adjacency list].
  const frames: [number, number][] = [];
  for (let start = 0; start < n; start++) {
    if (index[start] !== -1) continue;
    frames.push([start, 0]);
    index[start] = low[start] = counter++;
    stack.push(start);
    onStack[start] = 1;
    while (frames.length > 0) {
      const frame = frames[frames.length - 1];
      if (!frame) break;
      const [node, position] = frame;
      const targets = graph[node] ?? [];
      if (position < targets.length) {
        frame[1] = position + 1;
        const next = targets[position] ?? -1;
        if (index[next] === -1) {
          index[next] = low[next] = counter++;
          stack.push(next);
          onStack[next] = 1;
          frames.push([next, 0]);
        } else if (onStack[next] === 1) {
          low[node] = Math.min(low[node] ?? 0, index[next] ?? 0);
        }
        continue;
      }
      frames.pop();
      const parent = frames[frames.length - 1];
      if (parent) low[parent[0]] = Math.min(low[parent[0]] ?? 0, low[node] ?? 0);
      if (low[node] === index[node]) {
        const component: number[] = [];
        for (;;) {
          const member = stack.pop() ?? node;
          onStack[member] = 0;
          component.push(member);
          if (member === node) break;
        }
        components.push(component.sort((a, b) => a - b));
      }
    }
  }
  return components;
}

export interface Condensation {
  /** Component of each node. */
  readonly componentOf: Int32Array;
  readonly components: readonly (readonly number[])[];
  /** Edges between components (a DAG). */
  readonly dag: number[][];
}

export function condense(graph: Adjacency): Condensation {
  const components = stronglyConnectedComponents(graph);
  const componentOf = new Int32Array(graph.length);
  components.forEach((members, c) => {
    for (const node of members) componentOf[node] = c;
  });
  const edges: [number, number][] = [];
  graph.forEach((targets, from) => {
    for (const to of targets) edges.push([componentOf[from] ?? 0, componentOf[to] ?? 0]);
  });
  return { componentOf, components, dag: adjacency(components.length, edges) };
}

/**
 * Layer of every node of a DAG by the longest path to a node with no
 * outgoing edges: 0 for foundations that depend on nothing, higher for code
 * that builds on more levels.
 */
export function layersOfDag(dag: Adjacency): Int32Array {
  const n = dag.length;
  const layer = new Int32Array(n).fill(-1);
  const frames: [number, number][] = [];
  for (let start = 0; start < n; start++) {
    if (layer[start] !== -1) continue;
    frames.push([start, 0]);
    while (frames.length > 0) {
      const frame = frames[frames.length - 1];
      if (!frame) break;
      const [node, position] = frame;
      const targets = dag[node] ?? [];
      if (position < targets.length) {
        frame[1] = position + 1;
        const next = targets[position] ?? -1;
        // -2 marks "in progress": impossible in a DAG, guarded anyway.
        if (layer[next] === -1) {
          layer[next] = -2;
          frames.push([next, 0]);
        }
        continue;
      }
      frames.pop();
      let best = 0;
      for (const target of targets) best = Math.max(best, (layer[target] ?? 0) + 1);
      layer[node] = best;
    }
  }
  return layer;
}

/** How many nodes can reach `start` (or be reached from it, on a reversed graph), up to `cap`. */
export function reachCount(
  graph: Adjacency,
  start: number,
  cap = Number.POSITIVE_INFINITY,
): number {
  const seen = new Uint8Array(graph.length);
  seen[start] = 1;
  const queue = [start];
  let count = 0;
  for (let head = 0; head < queue.length && count < cap; head++) {
    for (const next of graph[queue[head] ?? 0] ?? []) {
      if (seen[next] === 1) continue;
      seen[next] = 1;
      count++;
      queue.push(next);
    }
  }
  return Math.min(count, cap);
}

/** A shortest path from `from` to `to` (both included), or null. */
export function shortestPath(
  graph: Adjacency,
  from: number,
  to: number,
  allowed?: (node: number) => boolean,
): number[] | null {
  const previous = new Int32Array(graph.length).fill(-1);
  const seen = new Uint8Array(graph.length);
  seen[from] = 1;
  const queue = [from];
  // Array iterators re-read the length, so the queue may grow while walked.
  for (const node of queue) {
    for (const next of graph[node] ?? []) {
      if (seen[next] === 1 || (allowed && !allowed(next))) continue;
      seen[next] = 1;
      previous[next] = node;
      if (next === to) {
        const path = [to];
        let step = node;
        while (step !== -1 && step !== from) {
          path.push(step);
          step = previous[step] ?? -1;
        }
        path.push(from);
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}

/** A concrete cycle through `start` inside one strongly connected component (start repeated at the end). */
export function cycleThrough(
  graph: Adjacency,
  component: readonly number[],
  start: number,
): number[] | null {
  const members = new Set(component);
  for (const next of graph[start] ?? []) {
    if (!members.has(next)) continue;
    if (next === start) return [start, start];
    const back = shortestPath(graph, next, start, (node) => members.has(node));
    if (back) return [start, ...back];
  }
  return null;
}
