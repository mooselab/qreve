"use strict";

const VqeMeasurementCircuits = (() => {
  const ket = typeof module !== "undefined" && module.exports ? require("./engine.js") : Ket;
  const pauliMath = pauli => [...pauli].flatMap((axis, i) => axis === "I" ? [] :
    [axis + "_{" + (pauli.length - 1 - i) + "}"]).join(" ") || "I";
  function number(value) {
    const [mantissa, exponent] = String(value === 0 ? 0 : Number(value.toPrecision(7))).split("e");
    return exponent === undefined ? mantissa : mantissa + "\\times 10^{" + Number(exponent) + "}";
  }

  // Pure, deterministic model: the supplied preparation is never reconstructed from row.params.
  function build(program, pauli, coefficient = 1) {
    if (!program || !Array.isArray(program.ops)) throw new TypeError("Supply a complete preparation circuit.");
    ket.check(program.n, program.ops);
    if (typeof pauli !== "string" || !/^[IXYZ]+$/.test(pauli) || pauli.length !== program.n)
      throw new RangeError("Use one I, X, Y or Z per preparation wire, with q0 on the right.");
    if (!Number.isFinite(coefficient)) throw new RangeError("Use a finite Hamiltonian coefficient.");
    const circuit = structuredClone(program), readout = [];
    circuit.annotations = circuit.ops.map((op, i) => circuit.annotations?.[i] || {
      layer: 0, block: "Preparation", section: "State preparation", expression: "",
      detail: "Actual supplied preparation gate."
    });
    const basis = [...pauli].reverse().map((axis, q) => ({axis, q}));
    // Match optimization.js's private measurement(): H for X, positive RX(pi/2) for Y.
    for (const {axis, q} of basis) {
      if (axis !== "I") readout.push(q);
      if (axis !== "X" && axis !== "Y") continue;
      circuit.ops.push(axis === "X" ? {g: "h", q: [q]} : {g: "rx", q: [q], a: Math.PI / 2});
      circuit.annotations.push({layer: 0, block: "Measurement basis", section: "Basis change",
        expression: axis === "Y" ? "pi/2" : "",
        detail: "Measure " + axis + " on q" + q + ": apply " + (axis === "X" ? "H" : "RX(pi/2)") +
          ", then read in Z. This fixed basis change is not a trained preparation gate."});
    }
    const result = {pauli, coefficient, circuit, basis, readout, preparationGates: program.ops.length,
      requiresExecution: readout.length > 0, probabilities: null, outcomes: [], parity: null,
      expectation: 1, contribution: coefficient};
    // Identity has no stochastic readout, not a fabricated all-zero measurement outcome.
    if (!readout.length) return result;
    const probabilities = ket.probabilities(ket.evolve(circuit.n, circuit.ops));
    const outcomes = Array.from({length: 2 ** readout.length}, (_, index) => {
      const bits = readout.map((q, k) => (index >> k) & 1), parity = bits.reduce((a, b) => a ^ b, 0);
      return {bits: bits.join(""), probability: 0, parity: parity ? "odd" : "even", score: parity ? -1 : 1};
    });
    probabilities.forEach((probability, bits) => {
      const index = readout.reduce((value, q, k) => value | (((bits >> q) & 1) << k), 0);
      outcomes[index].probability += probability;
    });
    const parity = {even: 0, odd: 0};
    for (const outcome of outcomes) parity[outcome.parity] += outcome.probability;
    const expectation = parity.even - parity.odd;
    return {...result, probabilities, outcomes, parity, expectation, contribution: coefficient * expectation};
  }

  // An odd-Y Pauli is imaginary and antisymmetric, so its mean on a real
  // preparation is exactly zero. Do not threshold small means from complex states.
  function displayTerm(program, term) {
    return (term.pauli.match(/Y/g) || []).length % 2 &&
      program.ops.every(op => op.g === "ry" || op.g === "cx" || (op.g === "rz" && op.a === 0))
      ? {...term, expectation: 0, contribution: 0} : term;
  }

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  const math = source => QuantumMath.tex(source, source, false);
  function prose(parent, ...parts) {
    const p = el("p"); p.append(...parts); parent.append(p);
  }
  function equation(parent, source, label) {
    const wrap = el("div", undefined, "qm-equation");
    wrap.append(QuantumMath.tex(source, label, true)); parent.append(wrap);
  }
  function termDescription(pauli) {
    return [...pauli].flatMap((axis, i) => axis === "I" ? [] :
      [axis + " on wire " + (pauli.length - 1 - i)]).join(", ") || "Identity (no readout)";
  }

  function create({spec, config = spec.config}) {
    const hamiltonian = spec.hamiltonian || config?.hamiltonian;
    if (!hamiltonian?.terms?.length) throw new RangeError("Supply at least one Hamiltonian term.");
    const panel = el("section", undefined, "vqe-energy-guide vqe-measurement-circuits");
    panel.dataset.vqeMeasurementCircuits = "";
    panel.append(el("h3", "Complete per-Pauli measurement circuits"));
    prose(panel, "Prepare a fresh state for each measurement setting. Run the complete preparation again at the selected iteration's angles, then its basis changes, then final readout. Do not measure different settings successively on one copy of the state.");
    prose(panel, "To measure Z, read directly in the computational (Z) basis. To measure X, apply a Hadamard ", math("H"),
      " then read in Z. To measure Y, apply ", math(String.raw`R_X(\pi/2)`),
      " (a positive quarter-turn about X) then read in Z. An I factor needs no rotation or readout.");
    prose(panel, "The Pauli letters specify observables, not gates to apply. Only the basis changes are appended to the actual preparation. The rightmost input letter acts on ", math("q_0"), ".");
    const label = el("label", "Hamiltonian term: "), select = el("select");
    select.dataset.vqeMeasurementTerm = "";
    select.setAttribute("aria-label", "Hamiltonian term for complete measurement circuit");
    hamiltonian.terms.forEach(([pauli], i) => {
      // Native options cannot contain rendered math; the selected operator is typeset below.
      const option = el("option", "Term " + (i + 1) + ": " + termDescription(pauli));
      option.value = pauli; select.append(option);
    });
    select.value = hamiltonian.terms[0][0]; label.append(select);
    const description = el("div"), circuitRoot = el("div"), results = el("div");
    description.dataset.vqeMeasurementBasis = "";
    circuitRoot.dataset.vqeMeasurementCircuit = "";
    results.dataset.vqeMeasurementResults = "";
    results.setAttribute("aria-live", "polite");
    panel.append(label, description, circuitRoot, results);
    prose(results, "Select an iteration to inspect its actual preparation and exact measurement probabilities.");
    let current;

    function render() {
      if (!current) return null;
      const index = hamiltonian.terms.findIndex(([pauli]) => pauli === select.value);
      const [pauli, coefficient] = hamiltonian.terms[index];
      const model = displayTerm(current.program, build(current.program, pauli, coefficient)), iteration = current.row?.iteration ?? 0;
      const operator = pauliMath(pauli);
      description.replaceChildren();
      const heading = el("h4", "Term " + (index + 1) + ": ");
      heading.append(math("(" + number(coefficient) + ")\\," + operator)); description.append(heading);
      prose(description, "Iteration " + iteration + ". The full supplied preparation contains " + model.preparationGates +
        (model.preparationGates === 1 ? " gate." : " gates.") + " Basis rotations below are fixed, not additional variational parameters.");
      const list = el("ul");
      for (const {axis, q} of model.basis) {
        const item = el("li"); item.append(math(axis + "_{" + q + "}"), " on ", math("q_{" + q + "}"), ": ");
        if (axis === "I") item.append("identity factor; ignore this wire in the parity and do not measure it.");
        else {
          if (axis === "X") item.append("apply Hadamard ", math("H"), ", then ");
          if (axis === "Y") item.append("apply ", math(String.raw`R_X(\pi/2)`), ", then ");
          if (axis === "Z") item.append("no basis change; ");
          item.append("read in Z into ", math("c_{" + q + "}"), ".");
        }
        list.append(item);
      }
      description.append(list);
      if (!model.requiresExecution) prose(description,
        "Identity shortcut: no execution required, no basis changes and no measured wires. The preparation diagram is context only; this term's mean is always 1.");
      else prose(description, "All final meters come after every preparation and basis-change gate. Only the listed non-identity wires are measured.");
      OptimizerCircuit.render(circuitRoot, {circuit: model.circuit, spec, iteration, key: "vqe-measurement",
        title: model.requiresExecution ? "Complete measurement circuit for term " + (index + 1) : "Identity term: no execution required",
        kicker: "State preparation / Basis change / Final readout", readout: model.readout});

      results.replaceChildren();
      for (const [key, value] of Object.entries({pauli, iteration, expectation: model.expectation,
        contribution: model.contribution, requiresExecution: model.requiresExecution})) results.dataset[key] = String(value);
      delete results.dataset.even; delete results.dataset.odd;
      if (model.requiresExecution) {
        results.dataset.even = String(model.parity.even); results.dataset.odd = String(model.parity.odd);
        results.append(el("h4", "Exact probabilities from this complete circuit"));
        prose(results, "These probabilities are calculated by executing the displayed preparation and basis rotations in the ideal simulator. No shots were sampled; these are not observed counts. On hardware, repeat this full scheme with fresh preparations to estimate them.");
        const order = model.readout.map(q => "c_{" + q + "}").join(",\\,");
        prose(results, "Read the table's bits left to right in this order: ", math(order),
          ". Each bit 0 scores +1 and each bit 1 scores -1. Multiply those scores: an even number of 1 bits scores +1, an odd number scores -1.");
        if (model.readout.length < model.circuit.n) prose(results,
          "Probabilities are summed over the unmeasured wires. Identity factors do not enter the parity.");
        const table = el("table"), head = el("thead"), header = el("tr"), body = el("tbody");
        table.append(el("caption", "Readout outcomes (probabilities rounded to 7 significant digits)"));
        for (const title of ["Readout bits", "Exact probability", "Parity", "Product score"]) {
          const cell = el("th", title); cell.scope = "col"; header.append(cell);
        }
        head.append(header);
        for (const outcome of model.outcomes) {
          const tr = el("tr"), bits = el("th", outcome.bits), probability = el("td"), score = el("td");
          bits.scope = "row"; probability.append(math(number(outcome.probability))); score.append(math(String(outcome.score)));
          tr.dataset.bits = outcome.bits; tr.dataset.probability = String(outcome.probability);
          tr.append(bits, probability, el("td", outcome.parity), score); body.append(tr);
        }
        table.append(head, body);
        const scroll = el("div", undefined, "or-scroll"); scroll.tabIndex = 0;
        scroll.setAttribute("role", "region"); scroll.setAttribute("aria-label", "Exact readout outcome probabilities");
        scroll.append(table); results.append(scroll);
        equation(results, String.raw`P(\mathrm{even})\approx ` + number(model.parity.even) +
          String.raw`,\qquad P(\mathrm{odd})\approx ` + number(model.parity.odd), "Exact even and odd parity probabilities, rounded for display");
        equation(results, String.raw`\langle ` + operator + String.raw`\rangle=P(\mathrm{even})-P(\mathrm{odd})\approx ` +
          number(model.parity.even) + "-" + number(model.parity.odd) + String.raw`\approx ` + number(model.expectation),
        "Pauli expectation equals even probability minus odd probability");
      } else {
        results.append(el("h4", "Identity contribution without execution"));
        prose(results, "No readout probabilities or counts are needed. The identity always has eigenvalue +1, independent of this iteration's state.");
        equation(results, String.raw`\langle I\rangle=1`, "Identity expectation is exactly one");
      }
      equation(results, "c_{" + (index + 1) + String.raw`}\langle ` + operator + String.raw`\rangle\approx (` +
        number(coefficient) + ")(" + number(model.expectation) + String.raw`)\approx ` + number(model.contribution),
      "Coefficient times expectation gives this term's energy contribution");
      prose(results, "Sum these coefficient-weighted contributions over all Hamiltonian terms to get the energy. Displayed values are rounded; the calculation uses full precision.");
      return model;
    }

    function show(program, row) {
      if (program?.n !== hamiltonian.n) throw new RangeError("Circuit and Hamiltonian widths must match.");
      current = {program, row};
      return render();
    }
    function selectTerm(pauli) {
      if (!hamiltonian.terms.some(([term]) => term === pauli)) return false;
      select.value = pauli; render(); return true;
    }
    select.onchange = render;
    return {panel, show, selectTerm};
  }
  return {create, build, displayTerm, pauliMath};
})();
if (typeof module !== "undefined" && module.exports) module.exports = VqeMeasurementCircuits;
