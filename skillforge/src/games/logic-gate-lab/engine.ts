import type {
  Circuit,
  CircuitRun,
  GateEvaluation,
  GateInstance,
  GateType,
  LogicLevel,
  PortRef,
  RowResult,
  ScoreResult,
  Wire,
} from './types'
import { GATE_SPECS } from './levels'

export function gateArity(type: GateType): 1 | 2 {
  return GATE_SPECS[type].arity
}

export function evaluateGate(type: GateType, inputs: boolean[]): boolean {
  const a = inputs[0] ?? false
  const b = inputs[1] ?? false
  switch (type) {
    case 'NAND':
      return !(a && b)
    case 'NOT':
      return !a
    case 'AND':
      return a && b
    case 'OR':
      return a || b
    case 'XOR':
      return a !== b
  }
}

export function isSourcePort(port: PortRef): boolean {
  return port.kind === 'switch' || (port.kind === 'gate' && port.port === 'out')
}

export function isSinkPort(port: PortRef): boolean {
  return (
    port.kind === 'lamp' || (port.kind === 'gate' && port.port === 'in')
  )
}

export function portKey(port: PortRef): string {
  switch (port.kind) {
    case 'switch':
      return `switch:${port.index}`
    case 'lamp':
      return `lamp:${port.index}`
    case 'gate':
      return port.port === 'out'
        ? `gate:${port.id}:out`
        : `gate:${port.id}:in:${port.index}`
  }
}

type WireMap = {
  gateInputs: Map<string, Wire>
  lamps: Map<number, Wire>
}

function collectWires(circuit: Circuit): WireMap {
  const gateIds = new Set(circuit.gates.map((gate) => gate.id))
  const gateInputs = new Map<string, Wire>()
  const lamps = new Map<number, Wire>()

  for (const wire of circuit.wires) {
    if (!isSourcePort(wire.from)) continue
    if (wire.from.kind === 'gate' && !gateIds.has(wire.from.id)) continue
    if (!isSinkPort(wire.to)) continue

    if (wire.to.kind === 'lamp') {
      lamps.set(wire.to.index, wire)
      continue
    }

    if (wire.to.kind === 'gate' && wire.to.port === 'in' && gateIds.has(wire.to.id)) {
      gateInputs.set(`${wire.to.id}:in:${wire.to.index}`, wire)
    }
  }

  return { gateInputs, lamps }
}

function topologicalOrder(circuit: Circuit, gateInputs: Map<string, Wire>): GateInstance[] | null {
  const byId = new Map(circuit.gates.map((gate) => [gate.id, gate]))
  const dependencies = new Map<string, Set<string>>()
  const dependents = new Map<string, string[]>()

  for (const gate of circuit.gates) {
    dependencies.set(gate.id, new Set())
    dependents.set(gate.id, [])
  }

  for (const gate of circuit.gates) {
    for (let index = 0; index < gateArity(gate.type); index += 1) {
      const wire = gateInputs.get(`${gate.id}:in:${index}`)
      if (!wire || wire.from.kind !== 'gate' || !byId.has(wire.from.id)) continue
      dependencies.get(gate.id)?.add(wire.from.id)
    }
  }

  for (const [gateId, sources] of dependencies) {
    for (const sourceId of sources) {
      dependents.get(sourceId)?.push(gateId)
    }
  }

  const indegree = new Map<string, number>()
  for (const [gateId, sources] of dependencies) {
    indegree.set(gateId, sources.size)
  }

  const ready = circuit.gates
    .filter((gate) => (indegree.get(gate.id) ?? 0) === 0)
    .map((gate) => gate.id)
  const order: GateInstance[] = []

  while (ready.length > 0) {
    const id = ready.shift()
    if (!id) break
    const gate = byId.get(id)
    if (!gate) continue
    order.push(gate)
    for (const nextId of dependents.get(id) ?? []) {
      const nextDegree = (indegree.get(nextId) ?? 0) - 1
      indegree.set(nextId, nextDegree)
      if (nextDegree === 0) ready.push(nextId)
    }
  }

  return order.length === circuit.gates.length ? order : null
}

export function evaluateCircuit(
  level: LogicLevel,
  circuit: Circuit,
  inputs: boolean[],
): GateEvaluation {
  const { gateInputs, lamps } = collectWires(circuit)
  const order = topologicalOrder(circuit, gateInputs)
  const emptyOutputs = level.outputs.map(() => null)

  if (!order) {
    return {
      outputs: emptyOutputs,
      gateValues: {},
      wireValues: {},
      error: 'cycle',
    }
  }

  const gateById = new Map(circuit.gates.map((gate) => [gate.id, gate]))
  const gateValues: Record<string, boolean> = {}

  const switchValue = (index: number): boolean => inputs[index] ?? false
  const sourceValue = (port: PortRef): boolean => {
    if (port.kind === 'switch') return switchValue(port.index)
    if (port.kind === 'gate' && port.port === 'out') return gateValues[port.id] ?? false
    return false
  }

  for (const gate of order) {
    const arity = gateArity(gate.type)
    const gateInputsValues: boolean[] = []
    for (let index = 0; index < arity; index += 1) {
      const wire = gateInputs.get(`${gate.id}:in:${index}`)
      gateInputsValues.push(wire ? sourceValue(wire.from) : false)
    }
    gateValues[gate.id] = evaluateGate(gate.type, gateInputsValues)
  }

  const wireValues: Record<string, boolean> = {}
  for (const wire of circuit.wires) {
    if (!isSourcePort(wire.from)) continue
    if (wire.from.kind === 'gate' && !gateById.has(wire.from.id)) continue
    wireValues[wire.id] = sourceValue(wire.from)
  }

  const outputs = level.outputs.map((_, index) => {
    const wire = lamps.get(index)
    if (!wire) return null
    return sourceValue(wire.from)
  })

  return {
    outputs,
    gateValues,
    wireValues,
    error: null,
  }
}

function compareOutputs(
  expected: boolean[],
  actual: (boolean | null)[],
): { passed: boolean; failedOutputs: number[] } {
  const failedOutputs = expected
    .map((value, index) => (actual[index] === value ? -1 : index))
    .filter((index) => index >= 0)
  return { passed: failedOutputs.length === 0, failedOutputs }
}

export function runCircuit(level: LogicLevel, circuit: Circuit): CircuitRun {
  const gateCount = circuit.gates.length

  if (gateCount > level.limitGates) {
    return {
      rows: [],
      passed: false,
      error: `На стенде максимум ${level.limitGates} вентилей. Убери лишние.`,
      firstFailIndex: -1,
      gateCount,
    }
  }

  const rows: RowResult[] = []
  for (const targetRow of level.target) {
    const evaluated = evaluateCircuit(level, circuit, targetRow.inputs)
    if (evaluated.error) {
      return {
        rows: [],
        passed: false,
        error: 'Петля: сигнал возвращается во вход. Убери обратную связь.',
        firstFailIndex: -1,
        gateCount,
      }
    }
    const compared = compareOutputs(targetRow.expected, evaluated.outputs)
    rows.push({
      ...evaluated,
      inputs: targetRow.inputs,
      expected: targetRow.expected,
      passed: compared.passed,
      failedOutputs: compared.failedOutputs,
    })
  }

  const firstFailIndex = rows.findIndex((row) => !row.passed)

  return {
    rows,
    passed: firstFailIndex === -1,
    error: null,
    firstFailIndex,
    gateCount,
  }
}

export function starsForGateCount(gateCount: number, parGates: number): 0 | 1 | 2 | 3 {
  if (!Number.isFinite(gateCount) || gateCount < 1) return 0
  if (gateCount <= parGates) return 3
  if (gateCount <= parGates + 2) return 2
  return 1
}

export function scoreCircuit(
  gateCount: number,
  parGates: number,
  attempts = 1,
): ScoreResult {
  const stars = starsForGateCount(gateCount, parGates)
  if (stars === 0) return { stars: 0, score: 0 }
  const extraGates = Math.max(0, gateCount - parGates)
  const extraAttempts = Math.max(0, attempts - 1)
  return {
    stars,
    score: Math.max(30, 100 - extraGates * 8 - extraAttempts * 3),
  }
}
