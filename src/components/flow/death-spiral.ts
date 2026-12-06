import type { FactoryProject, ThroughputResult } from "@/lib/model/types";
import { formatMachineTitle, makeResourceKey } from "@/lib/model";
import { DEAD_RING_EPSILON, stronglyConnectedComponents } from "@/lib/solver/equilibrium";
import { getSetupRules } from "@/lib/model/setup-rules";
import { getPoolProject } from "@/lib/solver/pool-mode";
import { findBareSlots } from "./bare-slots";

/**
 * Death spirals: rings of machines that feed each other and cannot start.
 *
 * The solver already gets these right: a ring that makes AT LEAST as much of
 * the looped good as it eats sustains itself (an exactly balanced one via the
 * balanced-ring rescue in equilibrium.ts), and one that loses even a little
 * per pass winds down to zero, as it would in game. Nothing here changes a
 * number; it explains the zeros. Otherwise a dead ring is a field of 0%
 * cards each blaming the next machine round the ring, because "follow the
 * blocked cards upstream" only terminates on acyclic chains.
 *
 * An UNWIRED input is assumed hand-fed, so a lossy ring reads healthy until
 * it is wired closed and then falls to zero. That is the planner telling the
 * truth, and the story must say so.
 */

/** Below this a node has converged to a hard stop, not merely to "slow".
 * Shared with the solver's balanced-ring rescue so the badge never calls a
 * ring dead that the rescue was not offered. */
const DEAD_EPSILON = DEAD_RING_EPSILON;
const RATE_EPSILON = 1e-6;

export interface DeathSpiralCulprit {
  nodeId: string;
  machineName: string;
  resourceKey: string;
  resourceName: string;
  producedPerSecond: number;
  consumedPerSecond: number;
  deficitPerSecond: number;
  cause: "dead-feeder" | "external-tap" | "internal-loss" | "needs-priming";
}

export interface DeathSpiral {
  /** Stable id: the smallest member node id. Survives re-solves. */
  id: string;
  /** Every node in the ring, sorted, machines and pass-through buffers alike. */
  nodeIds: string[];
  /** Machine members only — what the copy counts. */
  machineIds: string[];
  /** The specific machine(s) causing the deficit, ordered most severe first. */
  culprits: DeathSpiralCulprit[];
  /** Unique machine ids of the culprit(s) to highlight and focus with Show me. */
  culpritNodeIds: string[];
  /** The wires that make up the ring — both ends inside it. */
  edgeIds: string[];
  /** Display names of the goods that travel round the ring. */
  resourceNames: string[];
  /** Something outside the ring is wired into it. */
  hasExternalSource: boolean;
  /** ...but it delivers nothing, so it cannot prime the ring either. */
  externalSourceDry: boolean;
  /** The outside supplier's name, when exactly one is wired in. */
  externalSourceName?: string;
  /**
   * Outside MACHINES wired into the ring that could deliver nothing at all
   * and are themselves stopped. When any exist the ring is not dying of its
   * own losses: it waits on a supplier with its own problem (an unwired
   * slot, a clog, a switch), and the story must point THERE.
   */
  deadFeeders: Array<{ nodeId: string; name: string; resourceName: string }>;
}

// Tarjan's algorithm lives in the solver (`stronglyConnectedComponents` in
// equilibrium.ts, shared with the balanced-ring rescue) so the badge and the
// rescue always agree on what a ring is.

export interface DeathSpiralIndex {
  /** Node id -> the spiral it is trapped in. */
  byNode: Map<string, DeathSpiral>;
  /**
   * Edge id -> the spiral it goes round. O(1), because the edge renderer asks
   * this once per edge and anything heavier there is O(edges) per frame.
   */
  byEdge: Map<string, DeathSpiral>;
  /** Every distinct spiral on the board, biggest first. */
  spirals: DeathSpiral[];
}

const EMPTY_INDEX: DeathSpiralIndex = { byNode: new Map(), byEdge: new Map(), spirals: [] };

// Keyed on object identity, like the board's other per-solve indexes: the
// solver hands out a fresh result per tick, so a stale index cannot outlive
// the numbers it was built from.
const cache = new WeakMap<
  FactoryProject,
  { result: ThroughputResult | undefined; index: DeathSpiralIndex }
>();

interface LoopDeficitAnalysis {
  losesMaterial: boolean;
  losingResources: Array<{
    resourceKey: string;
    resourceName: string;
    producedPerSecond: number;
    consumedPerSecond: number;
    deficitPerSecond: number;
    internalConsumedPerSecond: number;
    externalTapPerSecond: number;
    tapSourceIds: string[];
    nodeTotals: Array<{ nodeId: string; produced: number; consumed: number }>;
  }>;
}

/** A stopped ring is a dead loop only when its circulating material runs short, and identifies which resource/machine loses it. */
function analyzeLoopDeficits(
  members: ReadonlySet<string>,
  project: FactoryProject,
  result: ThroughputResult,
  storageIds: ReadonlySet<string>,
): LoopDeficitAnalysis {
  const totals = new Map<
    string,
    {
      resourceName: string;
      produced: number;
      internalConsumed: number;
      externalTap: number;
      tapSourceIds: Set<string>;
      byNode: Map<string, { produced: number; consumed: number }>;
    }
  >();
  const ensure = (key: string, displayName?: string) => {
    let entry = totals.get(key);
    if (!entry) {
      entry = {
        resourceName: displayName ?? key.split(":").pop() ?? key,
        produced: 0,
        internalConsumed: 0,
        externalTap: 0,
        tapSourceIds: new Set(),
        byNode: new Map(),
      };
      totals.set(key, entry);
    } else if (displayName && entry.resourceName === key.split(":").pop()) {
      entry.resourceName = displayName;
    }
    return entry;
  };
  const addNodeFlow = (
    nodeId: string,
    key: string,
    direction: "produced" | "consumed",
    rate: number,
    displayName?: string,
  ) => {
    if (rate <= RATE_EPSILON) return;
    const entry = ensure(key, displayName);
    if (direction === "produced") {
      entry.produced += rate;
    } else {
      entry.internalConsumed += rate;
    }
    const perNode = entry.byNode.get(nodeId) ?? { produced: 0, consumed: 0 };
    perNode[direction] += rate;
    entry.byNode.set(nodeId, perNode);
  };

  for (const nodeId of members) {
    if (storageIds.has(nodeId)) continue;
    const node = result.nodes[nodeId];
    if (!node) continue;
    for (const flow of Object.values(node.outputs)) {
      if (flow.kind !== "power") {
        addNodeFlow(nodeId, flow.key, "produced", flow.amountPerSecond, flow.displayName);
      }
    }
    for (const flow of Object.values(node.inputs)) {
      if (flow.kind !== "power") {
        addNodeFlow(nodeId, flow.key, "consumed", flow.amountPerSecond, flow.displayName);
      }
    }
  }

  // Attribute taps leaving a pass-through buffer in `members` back to the ring
  // machine(s) feeding that buffer so culprits are always machine cards.
  const ringProducersForStorage = (storageId: string, key: string): string[] => {
    const out: string[] = [];
    for (const edge of project.edges) {
      if (
        edge.target === storageId &&
        members.has(edge.source) &&
        !storageIds.has(edge.source) &&
        makeResourceKey(edge.resourceKind, edge.resourceId) === key
      ) {
        out.push(edge.source);
      }
    }
    return out;
  };

  // Material drawn off the ring by an outside consumer is a loop loss too,
  // even when every recipe itself returns exactly what it consumes.
  for (const edge of project.edges) {
    if (!members.has(edge.source) || members.has(edge.target)) continue;
    const edgeResult = result.edges[edge.id];
    const demand = edgeResult?.nameplateDemandPerSecond ?? 0;
    if (demand <= RATE_EPSILON) continue;
    const key = makeResourceKey(edge.resourceKind, edge.resourceId);
    const entry = ensure(key, edge.label ?? edge.resourceId);
    entry.externalTap += demand;
    if (!storageIds.has(edge.source)) {
      entry.tapSourceIds.add(edge.source);
    } else {
      for (const producerId of ringProducersForStorage(edge.source, key)) {
        entry.tapSourceIds.add(producerId);
      }
    }
  }

  const losingResources: LoopDeficitAnalysis["losingResources"] = [];
  for (const [resourceKey, entry] of totals) {
    const consumed = entry.internalConsumed + entry.externalTap;
    const deficit = consumed - entry.produced;
    if (deficit > Math.max(RATE_EPSILON, consumed * 1e-6)) {
      losingResources.push({
        resourceKey,
        resourceName: entry.resourceName,
        producedPerSecond: entry.produced,
        consumedPerSecond: consumed,
        deficitPerSecond: deficit,
        internalConsumedPerSecond: entry.internalConsumed,
        externalTapPerSecond: entry.externalTap,
        tapSourceIds: [...entry.tapSourceIds].sort(),
        nodeTotals: [...entry.byNode.entries()]
          .map(([nodeId, flow]) => ({ nodeId, produced: flow.produced, consumed: flow.consumed }))
          .sort((a, b) => a.nodeId.localeCompare(b.nodeId)),
      });
    }
  }
  losingResources.sort((left, right) => right.deficitPerSecond - left.deficitPerSecond);
  return { losesMaterial: losingResources.length > 0, losingResources };
}

/**
 * Every ring on the board that has converged to a standstill.
 *
 * A ring only counts as dead when EVERY machine in it has stopped. One member
 * still turning means the loop sustains itself and there is nothing to report
 * — a surplus ring is a perfectly good build, and saying otherwise about a
 * working factory would be worse than saying nothing.
 */
export function findDeathSpirals(
  project: FactoryProject,
  result: ThroughputResult | undefined,
): DeathSpiralIndex {
  // Pool mode: the graph the solve ran on, pools and all.
  project = getPoolProject(project);
  const cached = cache.get(project);
  if (cached && cached.result === result) {
    return cached.index;
  }
  if (!result) {
    return EMPTY_INDEX;
  }
  // SOLVE MODE has no death spirals: a ring at zero there means "no typed
  // amount needs this ring", not "this ring starved itself" - the diagnosis
  // describes a FIXED build's dynamics, and the build is what solve mode
  // computes. Silenced at the detector so every reader (the notice, the
  // wire tint, the verdict, the board dump) agrees.
  if (project.solveMode) {
    return EMPTY_INDEX;
  }

  const storageIds = new Set((project.storages ?? []).map((storage) => storage.id));
  const nodeById = new Map(project.nodes.map((node) => [node.id, node]));
  const recipeById = new Map(project.recipes.map((recipe) => [recipe.id, recipe]));
  const rules = getSetupRules(project);
  const incomingBy = new Map<string, FactoryProject["edges"]>();
  const outgoingBy = new Map<string, FactoryProject["edges"]>();
  for (const edge of project.edges) {
    incomingBy.set(edge.target, [...(incomingBy.get(edge.target) ?? []), edge]);
    outgoingBy.set(edge.source, [...(outgoingBy.get(edge.source) ?? []), edge]);
  }

  // Buffers ride in the graph as pass-through hops, so a ring that runs A ->
  // tank -> B -> A is still found. A hand-stocked tank has no inbound line at
  // all, so it can never sit inside a cycle — which is the correct answer:
  // stock in a tank IS the way out of a spiral.
  const outgoing = new Map<string, string[]>();
  const graphNodes: string[] = [];
  for (const node of project.nodes) {
    graphNodes.push(node.id);
  }
  for (const id of storageIds) {
    graphNodes.push(id);
  }
  for (const edge of project.edges) {
    const bucket = outgoing.get(edge.source);
    if (bucket) {
      bucket.push(edge.target);
    } else {
      outgoing.set(edge.source, [edge.target]);
    }
  }

  const selfLooped = new Set<string>();
  for (const edge of project.edges) {
    if (edge.source === edge.target) {
      selfLooped.add(edge.source);
    }
  }

  const byNode = new Map<string, DeathSpiral>();
  const byEdge = new Map<string, DeathSpiral>();
  const spirals: DeathSpiral[] = [];

  for (const component of stronglyConnectedComponents(graphNodes, outgoing)) {
    // A ring is two or more nodes, or one node wired back into itself.
    if (component.length < 2 && !selfLooped.has(component[0]!)) {
      continue;
    }

    const members = new Set(component);
    const machineIds = component.filter((id) => !storageIds.has(id)).sort();
    if (machineIds.length === 0) {
      continue;
    }

    // Disabled machines are stopped because you stopped them; that is not a
    // spiral, and a ring containing one has an obvious explanation already.
    const anyDisabled = machineIds.some((id) => nodeById.get(id)?.enabled === false);
    if (anyDisabled) {
      continue;
    }
    // The same goes for a member stopped by its own unfinished setup: no
    // power for its hatches, or a slot with no wire on it yet. Its card
    // already says so, and the ring only reads dead because that one card
    // pins it - "feed the loop" would send the player priming a ring whose
    // real problem is a wire they have not drawn yet. Unwiring one slot on
    // a working ring must not turn the whole ring blue.
    const anyUnfinished = machineIds.some((id) => {
      const nodeResult = result.nodes[id];
      if (!nodeResult) {
        return false;
      }
      if (nodeResult.powerStalled) {
        return true;
      }
      return (
        findBareSlots(nodeResult, incomingBy.get(id) ?? [], outgoingBy.get(id) ?? [], rules) !==
        undefined
      );
    });
    if (anyUnfinished) {
      continue;
    }

    // Stopped, AND stopped by capability. Both halves matter: a ring can also
    // read 0% across the board because nothing outside wants its product, and
    // that one has healthy capability, is not dying, and is fixed by wiring up
    // a consumer rather than by priming anything. Usage alone cannot tell the
    // two apart, so the test is on what the inputs would ALLOW.
    const allStarved = machineIds.every((id) => {
      const nodeResult = result.nodes[id];
      if (!nodeResult) {
        return false;
      }
      const capable = nodeResult.capableUtilization ?? 1;
      return nodeResult.utilization <= DEAD_EPSILON && capable <= DEAD_EPSILON;
    });
    const deficitAnalysis = analyzeLoopDeficits(members, project, result, storageIds);
    if (!allStarved || !deficitAnalysis.losesMaterial) {
      continue;
    }

    const resourceNames = new Set<string>();
    const edgeIds: string[] = [];
    let hasExternalSource = false;
    let externalInflow = 0;
    const externalSourceNames = new Set<string>();
    const deadFeeders: DeathSpiral["deadFeeders"] = [];
    for (const edge of project.edges) {
      const targetInside = members.has(edge.target);
      const sourceInside = members.has(edge.source);
      if (targetInside && sourceInside) {
        edgeIds.push(edge.id);
        const key = makeResourceKey(edge.resourceKind, edge.resourceId);
        const flow =
          result.nodes[edge.source]?.outputs[key as keyof (typeof result.nodes)[string]["outputs"]];
        resourceNames.add(flow?.displayName ?? edge.label ?? edge.resourceId);
        continue;
      }
      if (targetInside && !sourceInside) {
        hasExternalSource = true;
        externalInflow += result.edges[edge.id]?.transferredPerSecond ?? 0;
        const storage = (project.storages ?? []).find((entry) => entry.id === edge.source);
        if (storage) {
          externalSourceNames.add(storage.displayName ?? storage.resourceId);
        } else {
          const sourceNode = nodeById.get(edge.source);
          const recipe = sourceNode ? recipeById.get(sourceNode.recipeId) : undefined;
          const feederName = formatMachineTitle(recipe?.machineType ?? recipe?.name ?? "a machine");
          externalSourceNames.add(feederName);
          // A supplier that could deliver NOTHING (capability, not desire -
          // an idle-but-able feeder shows available flow) and is itself at a
          // standstill. Only machines qualify: a source drawer is bottomless
          // and a dry buffer already tells its own story through its feeder.
          const couldDeliver = result.edges[edge.id]?.availablePerSecond ?? 0;
          const feederUtilization = result.nodes[edge.source]?.utilization ?? 0;
          if (couldDeliver <= RATE_EPSILON && feederUtilization <= DEAD_EPSILON) {
            const key = makeResourceKey(edge.resourceKind, edge.resourceId);
            const resourceName =
              result.nodes[edge.target]?.inputs[key]?.displayName ??
              result.nodes[edge.source]?.outputs[key]?.displayName ??
              edge.label ??
              edge.resourceId;
            deadFeeders.push({ nodeId: edge.source, name: feederName, resourceName });
          }
        }
      }
    }

    const machineNameOf = (id: string): string => {
      const node = nodeById.get(id);
      const recipe = node ? recipeById.get(node.recipeId) : undefined;
      return formatMachineTitle(recipe?.machineType ?? recipe?.name ?? "a machine");
    };
    const rawCulprits: DeathSpiralCulprit[] = [];
    const seenCulprit = new Set<string>();
    const pushCulprit = (culprit: DeathSpiralCulprit) => {
      const dedupKey = `${culprit.nodeId}|${culprit.resourceKey}`;
      if (seenCulprit.has(dedupKey)) return;
      seenCulprit.add(dedupKey);
      rawCulprits.push(culprit);
    };

    if (deadFeeders.length > 0) {
      for (const feeder of deadFeeders) {
        const matchLoss = deficitAnalysis.losingResources.find(
          (entry) => entry.resourceName === feeder.resourceName,
        );
        pushCulprit({
          nodeId: feeder.nodeId,
          machineName: feeder.name,
          resourceKey: matchLoss?.resourceKey ?? feeder.resourceName,
          resourceName: feeder.resourceName,
          producedPerSecond: matchLoss?.producedPerSecond ?? 0,
          consumedPerSecond: matchLoss?.consumedPerSecond ?? 0,
          deficitPerSecond: matchLoss?.deficitPerSecond ?? 0,
          cause: "dead-feeder",
        });
      }
    } else {
      for (const loss of deficitAnalysis.losingResources) {
        const isPureExternalTap =
          loss.internalConsumedPerSecond <= loss.producedPerSecond + RATE_EPSILON &&
          loss.externalTapPerSecond > RATE_EPSILON &&
          loss.tapSourceIds.length > 0;
        if (isPureExternalTap) {
          for (const tapNodeId of loss.tapSourceIds) {
            pushCulprit({
              nodeId: tapNodeId,
              machineName: machineNameOf(tapNodeId),
              resourceKey: loss.resourceKey,
              resourceName: loss.resourceName,
              producedPerSecond: loss.producedPerSecond,
              consumedPerSecond: loss.consumedPerSecond,
              deficitPerSecond: loss.deficitPerSecond,
              cause: "external-tap",
            });
          }
          continue;
        }
        const netConsumers = loss.nodeTotals.filter(
          (entry) => entry.consumed - entry.produced > RATE_EPSILON,
        );
        const targets =
          netConsumers.length > 0
            ? netConsumers.map((entry) => entry.nodeId)
            : loss.nodeTotals.some((entry) => entry.consumed > RATE_EPSILON)
              ? loss.nodeTotals.filter((entry) => entry.consumed > RATE_EPSILON).map((e) => e.nodeId)
              : [machineIds[0]!];
        for (const targetId of targets) {
          pushCulprit({
            nodeId: targetId,
            machineName: machineNameOf(targetId),
            resourceKey: loss.resourceKey,
            resourceName: loss.resourceName,
            producedPerSecond: loss.producedPerSecond,
            consumedPerSecond: loss.consumedPerSecond,
            deficitPerSecond: loss.deficitPerSecond,
            cause: hasExternalSource ? "internal-loss" : "needs-priming",
          });
        }
      }
    }
    rawCulprits.sort((left, right) => right.deficitPerSecond - left.deficitPerSecond);
    const culpritNodeIds = [...new Set(rawCulprits.map((entry) => entry.nodeId))];

    const spiral: DeathSpiral = {
      id: machineIds[0]!,
      nodeIds: [...component].sort(),
      machineIds,
      culprits: rawCulprits,
      culpritNodeIds: culpritNodeIds.length > 0 ? culpritNodeIds : machineIds,
      edgeIds,
      resourceNames: [...resourceNames].sort(),
      hasExternalSource,
      externalSourceDry: hasExternalSource && externalInflow <= RATE_EPSILON,
      externalSourceName:
        externalSourceNames.size === 1 ? [...externalSourceNames][0] : undefined,
      deadFeeders,
    };
    spirals.push(spiral);
    for (const id of component) {
      byNode.set(id, spiral);
    }
    for (const id of edgeIds) {
      byEdge.set(id, spiral);
    }
  }

  spirals.sort((left, right) => right.machineIds.length - left.machineIds.length);
  const index: DeathSpiralIndex = { byNode, byEdge, spirals };
  cache.set(project, { result, index });
  return index;
}

function formatDeficitRate(perSecond: number): string {
  if (perSecond >= 10) return Math.round(perSecond).toString();
  return perSecond.toFixed(perSecond >= 1 ? 1 : 2);
}

/**
 * The card-level dead-loop story: separates the machine causing the deficit
 * from downstream ring members held at 0% by it.
 */
export function describeDeathSpiralForNode(
  spiral: DeathSpiral,
  nodeId: string,
): { title: string; detail: string; fix: string; isCulprit: boolean } {
  const feeder = spiral.deadFeeders[0];
  if (feeder) {
    return {
      title: "Loop waiting on stopped supplier",
      detail: `${feeder.name} stopped sending ${feeder.resourceName}, so this loop cannot run.`,
      fix: `Fix ${feeder.name}: get it running and this loop restarts on its own.`,
      isCulprit: false,
    };
  }
  const own = spiral.culprits.filter((entry) => entry.nodeId === nodeId);
  if (own.length > 0) {
    const primary = own[0]!;
    const deficitText =
      primary.deficitPerSecond > RATE_EPSILON
        ? `${primary.resourceName} loses ${formatDeficitRate(primary.deficitPerSecond)}/s`
        : `${primary.resourceName} runs short`;
    if (primary.cause === "external-tap") {
      return {
        title: "Loop drained by outside line",
        detail: `${deficitText} because an outside consumer drains ${primary.resourceName} faster than the loop replaces it.`,
        fix: `Send ${primary.resourceName} into the loop or reduce what leaves ${primary.machineName}.`,
        isCulprit: true,
      };
    }
    return {
      title: spiral.machineIds.length === 1 ? "Self-feeding loop deficit" : "Dead loop cause",
      detail: `${deficitText} (${formatDeficitRate(primary.producedPerSecond)}/s made vs ${formatDeficitRate(primary.consumedPerSecond)}/s needed).`,
      fix: spiral.hasExternalSource
        ? `Increase ${primary.resourceName} supply to ${primary.machineName}.`
        : `Wire a ${primary.resourceName} source into ${primary.machineName} to cover the shortfall.`,
      isCulprit: true,
    };
  }
  const primary = spiral.culprits[0];
  if (primary) {
    return {
      title: "Stopped by dead loop",
      detail: `Loop loses ${primary.resourceName} at ${primary.machineName}, holding all ${spiral.machineIds.length} machines at 0%.`,
      fix: `Wire ${primary.resourceName} into ${primary.machineName} to restart the loop.`,
      isCulprit: false,
    };
  }
  return {
    title: "Recycling deficit",
    detail: "The recycling loop cannot sustain its required inputs.",
    fix: "Wire a source into the loop to cover the shortfall.",
    isCulprit: false,
  };
}

/**
 * The ring's story in plain words: what is happening, why, and the one thing
 * that fixes it. It says the planner is right: machines falling to zero the
 * moment the last line is wired is the game, not the tool.
 */
export function describeDeathSpiral(spiral: DeathSpiral): {
  title: string;
  /** One line, for the board notice. The long version lives on the cards. */
  short: string;
  what: string;
  why: string;
  fix: string;
} {
  const count = spiral.machineIds.length;
  const machines = count === 1 ? "This machine feeds itself" : `${count} machines feed each other`;
  const goods =
    spiral.resourceNames.length === 0
      ? "what they pass round"
      : spiral.resourceNames.length <= 2
        ? spiral.resourceNames.join(" and ")
        : `${spiral.resourceNames.slice(0, 2).join(", ")} and ${spiral.resourceNames.length - 2} more`;

  // A ring waiting on a stopped supplier is NOT dying of its own losses, and
  // saying "loop" first would send the player priming a ring whose real
  // problem is one ordinary card somewhere else. Name the supplier, say the
  // ring restarts on its own, and stop.
  const feeder = spiral.deadFeeders[0];
  if (feeder) {
    const others =
      spiral.deadFeeders.length > 1 ? ` (and ${spiral.deadFeeders.length - 1} more like it)` : "";
    return {
      title: "This loop is waiting on its supplier",
      short: `${count === 1 ? "A self-feeding machine" : `A ring of ${count} machines`} stopped because ${feeder.name} stopped sending ${feeder.resourceName}. Fix that machine and the ring restarts.`,
      what: `${machines} in a ring, passing ${goods} round it. The ring also needs ${feeder.resourceName} from outside, and none is arriving.`,
      why: `${feeder.name}${others} has stopped, so the ${feeder.resourceName} line into this ring delivers nothing. A ring only keeps itself going once material moves round it; with its top-up gone there is nothing to go round.`,
      fix: `Go to ${feeder.name}: its own card says why it stopped. Get it running and this ring comes back on its own.`,
    };
  }

  const primary = spiral.culprits[0];
  const hasDistinctCulprit =
    Boolean(primary) && spiral.culpritNodeIds.length > 0 && spiral.culpritNodeIds.length < count;
  const shortCause =
    count === 1
      ? `A machine feeds itself and has stopped${primary ? ` (${primary.resourceName} short)` : ""}. Feed it from outside to start it.`
      : hasDistinctCulprit && primary
        ? `${count} machines stuck in a loop: ${primary.machineName} runs short on ${primary.resourceName}. Feed it there to start the ring.`
        : `${count} machines feed each other in a ring and have all stopped. Feed any one of them to start it.`;

  return {
    title: count === 1 ? "This loop cannot start itself" : "These machines are stuck in a loop",
    // The board notice is a nudge, not a lecture: name it, size it, and give
    // the one move. Anyone who wants the reasoning hovers a card.
    short: shortCause,
    what: `${machines} in a ring, passing ${goods} round it. Every one of them sits at 0%.`,
    why: "More leaves the ring than comes back round it, so every lap starts with less than the last one and it winds down to nothing. That happens whether the recipes lose a little each time or something taps the ring for its own use. Nothing outside puts the difference back, and a ring cannot start itself from empty.",
    fix: spiral.externalSourceDry
      ? `The only thing feeding it, ${spiral.externalSourceName ?? "its supplier"}, has stopped too. Get that running and the ring comes back with it.`
      : spiral.hasExternalSource
        ? "What feeds it does not cover the losses. Send more in, or take less out of the ring."
        : hasDistinctCulprit && primary
          ? `Wire a ${primary.resourceName} source into ${primary.machineName}, or hang a stocked barrel on it. Anything that puts the shortfall back in each pass will start it.`
          : "Wire a source into any machine in the ring, or hang a stocked barrel on one. Anything that puts the shortfall back in each pass will start it.",
  };
}
