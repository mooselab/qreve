"use strict";

const VqeEnergyGuide = (() => {
  const theta = String.raw`\boldsymbol\theta`;
  function exactNumber(value) {
    if (!Number.isFinite(value)) return String.raw`\text{unavailable}`;
    const scientific = value !== 0 && (Math.abs(value) >= 1e6 || Math.abs(value) < 1e-4);
    const [mantissa, exponent] = (scientific ? value.toExponential() : String(value)).split("e");
    return exponent === undefined ? mantissa : mantissa + "\\times 10^{" + Number(exponent) + "}";
  }
  const significant = value => exactNumber(Number.isFinite(value) ? Number(value.toPrecision(6)) : value);
  // Suppress cancellation noise in dimensionless Pauli means, not probabilities or energy scales.
  const number = value => significant(Math.abs(value) < 8 * Number.EPSILON ? 0 : value);
  const contribution = term => Math.abs(term.expectation) < 8 * Number.EPSILON ? 0 : term.contribution;
  const angle = value => Math.abs(value) >= 1e5 ? exactNumber(value) : significant(value);
  const pauliMath = pauli => [...pauli].flatMap((axis, i) => axis === "I" ? [] :
    [axis + "_{" + (pauli.length - 1 - i) + "}"]).join(" ") || "I";
  function weighted(terms, format = number) {
    return terms.filter(([c, expression]) => c !== 0 && expression !== "0").map(([c, expression], i) =>
      (c < 0 ? (i ? " - " : "-") : (i ? " + " : "")) +
      (expression === "1" ? format(Math.abs(c)) :
        (Math.abs(c) === 1 ? "" : format(Math.abs(c)) + "\\,") + expression)).join("") || "0";
  }
  function closedForm(program, row, hamiltonian) {
    const ops = program?.ops, params = row.params;
    if (!Array.isArray(ops) || !Array.isArray(params) || !params.every(Number.isFinite) ||
        program.n !== hamiltonian.n) return null;
    const gate = (i, g, wires, parameter) => {
      const op = ops[i];
      return op?.g === g && Array.isArray(op.q) && op.q.length === wires.length &&
        op.q.every((q, j) => q === wires[j]) && (parameter === undefined || op.a === params[parameter]);
    };
    let kind, means;
    if (program.n === 1 && params.length === 1 && ops.length === 1 && gate(0, "ry", [0], 0)) {
      kind = "single";
      means = {Z: [String.raw`\cos\theta_1`, Math.cos(params[0])],
        X: [String.raw`\sin\theta_1`, Math.sin(params[0])], Y: ["0", 0], I: ["1", 1]};
    } else if (program.n === 2 && params.length === 2 && ops.length === 3 &&
        gate(0, "ry", [0], 0) && gate(1, "cx", [0, 1]) && gate(2, "ry", [1], 1)) {
      kind = "pair";
      const c1 = Math.cos(params[0]), c2 = Math.cos(params[1]);
      means = {ZZ: [String.raw`\cos\theta_2`, c2],
        XX: [String.raw`\sin\theta_1\cos\theta_2`, Math.sin(params[0]) * c2],
        ZI: [String.raw`\cos\theta_1\cos\theta_2`, c1 * c2], IZ: [String.raw`\cos\theta_1`, c1], II: ["1", 1]};
    } else return null;
    // A familiar example name or layer count is not evidence of the actual gate pattern.
    if (!hamiltonian.terms.every(([p]) => Object.hasOwn(means, p))) return null;
    return {kind, means, energy: "E(" + theta + ")=" + weighted(hamiltonian.terms.map(([p, c]) => [c, means[p][0]]), exactNumber)};
  }
  function numericTerms(hamiltonian, row) {
    return hamiltonian.terms.map(([pauli, coefficient], i) => {
      const term = row.terms?.[i]?.pauli === pauli ? row.terms[i] : row.terms?.find(t => t.pauli === pauli);
      const expectation = term?.expectation;
      return {pauli, coefficient, expectation, contribution: Number.isFinite(expectation) ? coefficient * expectation : null};
    });
  }
  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  const math = source => QuantumMath.tex(source, source, false);
  function equation(parent, source, label) {
    const wrap = el("div", undefined, "qm-equation");
    wrap.append(QuantumMath.tex(source, label || source, true)); parent.append(wrap); return wrap;
  }
  function prose(parent, ...parts) {
    const p = el("p"); p.append(...parts); parent.append(p);
  }
  function basis(pauli) {
    const cell = el("td"), axes = [...pauli].reverse();
    axes.forEach((axis, q) => {
      if (axis === "I") return;
      if (cell.childNodes.length) cell.append("; ");
      cell.append(math(axis + "_{" + q + "}"), ": ");
      if (axis === "X") cell.append("Hadamard ", math("H"), " then ");
      if (axis === "Y") cell.append(math(String.raw`R_X(\pi/2)`), " then ");
      cell.append("read ", math("Z_{" + q + "}"));
    });
    if (!cell.childNodes.length) cell.append("No measurement (identity)");
    else axes.forEach((axis, q) => {
      if (axis === "I") cell.append("; ignore ", math("q_{" + q + "}"), " (identity)");
    });
    return cell;
  }
  function workedExample(program, terms, closed) {
    const term = terms.find(t => t.pauli.replace(/I/g, "") === "XX" && t.coefficient !== 0) ||
      terms.find(t => /[XYZ]/.test(t.pauli) && t.coefficient !== 0) ||
      terms.find(t => /[XYZ]/.test(t.pauli)) || terms[0];
    if (!term) return null;
    // Resolve at render time: the measurement module loads after this guide in the browser.
    const measurements = typeof module !== "undefined" && module.exports ? require("./vqe-measurement-circuits.js") : VqeMeasurementCircuits;
    const model = measurements.displayTerm(program, measurements.build(program, term.pauli, term.coefficient));
    const example = el("div", undefined, "vqe-energy-example");
    example.dataset.vqeWorkedTerm = term.pauli;
    for (const [key, value] of Object.entries({pauli: term.pauli, expectation: model.expectation,
      coefficient: term.coefficient, contribution: model.contribution})) example.dataset[key] = String(value);
    if (closed) example.dataset.circuitPattern = closed.kind;
    const heading = el("h4", "3. Work through one term: ");
    heading.append(math(pauliMath(term.pauli))); example.append(heading);
    if (!model.requiresExecution) {
      prose(example, "This is an identity term. It always scores ", math("+1"),
        ", whatever state the circuit prepares. No readout probabilities or shots are needed.");
    } else {
      example.dataset.even = String(model.parity.even); example.dataset.odd = String(model.parity.odd);
      const wires = model.readout, active = term.pauli.replace(/I/g, "");
      const wireMath = wires.map(q => "q_{" + q + "}").join(",\\,");
      if (active === "XX") prose(example, "Prepare a fresh copy of the current state at the angles above. Apply a Hadamard ", math("H"),
        " to both measured wires, ", math(wireMath), ", then read both in the ", math("Z"), " basis. These fixed Hadamards only change the measurement basis; they are not the Hamiltonian applied as a state-preparation circuit (ansatz).");
      else if (active === "ZZ") prose(example, "Prepare a fresh copy of the current state at the angles above. Read both measured wires, ",
        math(wireMath), ", directly in the ", math("Z"), " basis; no basis-change gates are needed.");
      else prose(example, "Prepare a fresh copy of the current state at the angles above. Then use this readout: ", ...basis(term.pauli).childNodes, ".");
      if (wires.length < program.n) prose(example, "Ignore the identity wires: their bits do not enter the score. The probabilities below already sum over all their possible outcomes.");
      prose(example, "These are exact ideal-simulator probabilities, rounded for display, not measured counts. Read the bit strings from left to right as ", math(wireMath), ".");
      // Keep the worked example compact; larger products need only the two parity totals.
      if (wires.length <= 2) {
        for (const parity of ["even", "odd"]) equation(example, model.outcomes.filter(outcome => outcome.parity === parity)
          .map(outcome => String.raw`P(\mathtt{` + outcome.bits + String.raw`})\approx ` + significant(outcome.probability)).join(String.raw`,\qquad `));
      }
      if (wires.length === 2) prose(example, "Multiply the two bit scores: ", math(String.raw`\mathtt{00}`), " and ", math(String.raw`\mathtt{11}`),
        " are even and score ", math("+1"), "; ", math(String.raw`\mathtt{01}`), " and ", math(String.raw`\mathtt{10}`), " are odd and score ", math("-1"), ".");
      else if (wires.length === 1) prose(example, "Only one wire contributes: bit ", math("0"), " scores ", math("+1"),
        "; bit ", math("1"), " scores ", math("-1"), ". Here even means the zero outcome, and odd means the one outcome.");
      else prose(example, "Multiply the scores of the measured bits. An even number of ones scores ", math("+1"),
        "; an odd number scores ", math("-1"), ".");
      prose(example, "The total probability of a positive (even) score is ", math(significant(model.parity.even)),
        "; the total probability of a negative (odd) score is ", math(significant(model.parity.odd)), ". Subtract the second from the first to get the measurement mean:");
      equation(example, String.raw`\langle ` + pauliMath(term.pauli) + String.raw`\rangle\approx ` +
        significant(model.parity.even) + " - " + significant(model.parity.odd) + String.raw`\approx ` + number(model.expectation));
      prose(example, "The angle brackets mean this average score, not a gate and not a probability. On hardware, repeat the full preparation, basis change and readout for many shots; average their ",
        math("+1"), " and ", math("-1"), " scores to estimate this number. No shots were sampled for the values shown here.");
    }
    prose(example, "Now multiply that mean by this term's fixed coefficient to get its energy contribution:");
    equation(example, "(" + exactNumber(term.coefficient) + String.raw`)\times (` + number(model.expectation) + String.raw`)\approx ` + significant(contribution(model)));
    if (term.coefficient < 0) prose(example, "The coefficient is negative, which is allowed: it is an energy weight, not a probability. It reverses the sign of the mean when forming this contribution.");
    return example;
  }
  function create({spec, config = spec.config, formulas, onMeasure}) {
    const panel = el("section", undefined, "vqe-energy-guide"),
      calculation = el("section", undefined, "vqe-energy-guide vqe-energy-calculation"), live = el("div");
    panel.dataset.generalObjective = "vqe";
    panel.append(el("h3", "What energy does VQE minimize?"));
    prose(panel, math("H"), " is the Hamiltonian: a fixed energy-scoring operator, not a list of gates to apply. It tells us how to score a prepared state. For a specific physical system it comes from the chosen physical model, fields and interactions; VQE does not pick it. Custom Pauli input is a mathematical Hamiltonian sandbox, not automatically a model of a particular material or device. Changing coefficients changes the problem; they stay fixed during angle optimization. Coefficients use the chosen model energy units, so field coefficients are not automatically measured in tesla.");
    panel.append(el("h4", "1. Write down the energy model"));
    equation(panel, String.raw`H=\sum_j c_j P_j`);
    prose(panel, math("P_j"), " is a Hermitian Pauli term: a single observable (something to measure) or a product of observables on different wires. The real coefficients ", math(String.raw`c_1,c_2,\ldots`), " give the signed strengths of the corresponding terms; their values depend on the chosen problem. They are energy weights, not probabilities: they may be negative and do not have to add up to one.");
    prose(panel, math("X"), ", ", math("Y"), " and ", math("Z"), " are the Pauli operators; ", math("I"), " is the identity operator. In a Hamiltonian they are energy observables, not instructions to apply ", math("X"), ", ", math("Y"), " or ", math("Z"), " gates. The same matrices can represent gates in a circuit, but here they specify what to measure.");
    equation(panel, String.raw`X=\begin{pmatrix}0&1\\1&0\end{pmatrix},\qquad Z=\begin{pmatrix}1&0\\0&-1\end{pmatrix}`);
    equation(panel, String.raw`Y=\begin{pmatrix}0&-i\\i&0\end{pmatrix},\qquad I=\begin{pmatrix}1&0\\0&1\end{pmatrix}`);
    prose(panel, "These matrices use the computational basis ", math(String.raw`|0\rangle,|1\rangle`), ". An operator subscript identifies its wire: ", math("Z_q"), " acts on wire ", math("q"), ". The rightmost input Pauli letter acts on ", math("q_0"), ".");
    prose(panel, "In these spin-model examples, a single-spin term describes a field acting on that spin. A product of operators on different spins describes an interaction: its energy depends on their joint measurement results. The coefficient gives that term's signed strength. We add the terms because all of these contributions make up the total energy.");
    prose(panel, "For example, a single-qubit Hamiltonian with ", math("Z"), " and ", math("X"), " fields is");
    equation(panel, String.raw`H=h_z Z_0+h_x X_0`);
    prose(panel, math("h_z"), " and ", math("h_x"), " are the chosen field coefficients along the ", math("Z"), " and ", math("X"), " directions. This is an illustrative model, not a required naming or ordering of the coefficients in an arbitrary Pauli input.");
    if (config?.modelSettings) {
      const model = config.modelSettings.model;
      equation(panel, model === "heisenberg" ? String.raw`H=J\sum_{(r,s)\in\mathcal E}(X_rX_s+Y_rY_s+Z_rZ_s)+h_x\sum_r X_r+h_z\sum_r Z_r` : String.raw`H=J\sum_{(r,s)\in\mathcal E}Z_rZ_s+h_x\sum_r X_r+h_z\sum_r Z_r`);
      prose(panel, math(String.raw`\mathcal E`), " contains the neighboring pairs chosen by the chain or ring setting. ", math("J"), " is the interaction strength; ", math("h_x"), " and ", math("h_z"), " are the field coefficients. Your input values are substituted below.");
    }
    prose(panel, "An identity term adds the same constant to every state's energy, so it changes the energy value but not which state minimizes it.");
    panel.append(el("h4", "2. Turn that energy rule into a function of the angles"));
    prose(panel, math(theta), " is the list of adjustable gate angles, in radians. During a VQE run, only these angles are optimized; the Hamiltonian, its coefficients and the circuit structure stay fixed. The angles determine the prepared state ", math(String.raw`|\psi(\boldsymbol\theta)\rangle`), ".");
    prose(panel, math(String.raw`E(\boldsymbol\theta)`), " is one real number (a scalar): the average energy score of that current prepared state. It is not another operator or a list of gates. The state determines each measurement average; multiply those averages by the fixed coefficients and add them. Smaller means lower energy.");
    equation(panel, String.raw`\min_{\boldsymbol\theta} E(\boldsymbol\theta),\qquad E(\boldsymbol\theta)=\langle\psi(\boldsymbol\theta)|H|\psi(\boldsymbol\theta)\rangle=\sum_j c_j\langle P_j\rangle_{\boldsymbol\theta}`);
    prose(panel, math("P_j"), " is one Pauli term, ", math("c_j"), " its fixed coefficient, and ", math(theta), " the list of adjustable circuit angles. Read ", math(String.raw`\langle P_j\rangle_{\boldsymbol\theta}`), " as \"the average score when measuring this term on the state prepared with these angles.\" Each shot scores ", math("+1"), " or ", math("-1"), "; the angle brackets mean the average of those scores, not one shot and not a probability. The longer bracket around ", math("H"), " expresses the total average energy in that state.");
    prose(panel, "For the single-qubit field example, the same rule becomes");
    equation(panel, String.raw`E(\boldsymbol\theta)=h_z\langle Z_0\rangle_{\boldsymbol\theta}+h_x\langle X_0\rangle_{\boldsymbol\theta}`);
    panel.append(el("h4", "3. Calculate each average and add the contributions"));
    equation(panel, String.raw`|\psi(\boldsymbol\theta)\rangle=U(\boldsymbol\theta)|0\rangle^{\otimes n}`);
    prose(panel, math("n"), " is the number of qubits, and ", math(String.raw`U(\boldsymbol\theta)`), " is the state-preparation circuit.");
    prose(panel, "Prepare the state with the circuit. For each Pauli term, choose its measurement basis and average the outcomes. Use fresh state preparations for distinct basis settings, not successive measurements on one copy.");
    equation(panel, String.raw`\langle A\rangle_{\boldsymbol\theta}=P_A(0)-P_A(1),\qquad A\in\{X,Y,Z\}`);
    prose(panel, math("P_A(0)"), " and ", math("P_A(1)"), " are the probabilities of the bits labeling the ", math("+1"), " and ", math("-1"), " outcomes in the measurement basis of ", math("A"), ". To measure ", math("Z"), ", read directly in the computational (", math("Z"), ") basis. To measure ", math("X"), ", apply a Hadamard gate then read in the ", math("Z"), " basis on a freshly prepared state. This basis change is a measurement operation, not an instruction to apply the Hamiltonian's terms as gates. The Hadamard gate is also named ", math("H"), ", but it is not the full Hamiltonian ", math("H"), ".");
    prose(panel, "After the basis change, score ", math("+1"), " for bit ", math("0"), " and ", math("-1"), " for bit ", math("1"),
      ". For a product, multiply the scores from the active (non-identity) wires. For two active bits, ", math(String.raw`\mathtt{00}`), " and ", math(String.raw`\mathtt{11}`), " give ", math("+1"), " (even parity), while ", math(String.raw`\mathtt{01}`), " and ", math(String.raw`\mathtt{10}`), " give ", math("-1"), " (odd parity). Ignore identity factors: their wires do not enter this product.");
    equation(panel, String.raw`\langle P_j\rangle_{\boldsymbol\theta}=P_{\mathrm{even}}-P_{\mathrm{odd}}`);
    prose(panel, math(String.raw`P_{\mathrm{even}}`), " adds the probabilities of all positive-score outcomes; ", math(String.raw`P_{\mathrm{odd}}`), " adds those of all negative-score outcomes, after the correct basis changes. For more wires, even or odd refers to the number of measured one bits.");
    prose(panel, "For ", math("X_1X_0"), ", prepare a fresh state, apply a Hadamard on both wires, then read both in ", math("Z"), ". For ", math("Z_1Z_0"), ", read both directly in ", math("Z"), ". For ", math("Z_1I_0=Z_1"), ", read only ", math("q_1"), " and ignore ", math("q_0"), ". These measurement settings do not turn the Hamiltonian terms into an ansatz (the state-preparation circuit).");
    prose(panel, "The identity mean is always ", math(String.raw`\langle I\rangle=1`), ". Multiply each mean by its fixed coefficient, then add. The simulator supplies exact means; hardware estimates them from repeated shots.");
    calculation.dataset.vqeEnergyCalculation = "true";
    calculation.append(el("h3", "Calculate energy for the chosen coefficients"));
    prose(calculation, "These are your chosen coefficients, held fixed while the angles change. The first line is the energy-scoring operator; the second says which measurement averages to weight and add:");
    equation(calculation, formulas.hamiltonian, "Current Hamiltonian: " + formulas.hamiltonian).dataset.currentFormula = "hamiltonian";
    equation(calculation, formulas.energy, "Current energy: " + formulas.energy).dataset.currentFormula = "energy";
    live.dataset.vqeObjectiveLive = "true"; calculation.append(live);
    function show(program, row) {
      live.replaceChildren();
      if (Number.isFinite(row.value)) live.dataset.energy = String(row.value); else delete live.dataset.energy;
      live.append(el("h4", "1. Prepare the state at the current angles"));
      equation(live, theta + String.raw`\approx\left(` + row.params.map(angle).join(",\\,") + String.raw`\right)`, "Current angle vector in radians: " + row.params.map(angle).join(", "));
      prose(live, "These are the current gate angles in radians, in the circuit's parameter order. They are the only values the optimizer changes. The table below scores the state this circuit actually prepares, not a different trial state.");
      live.append(el("h4", "2. Read the table from left to right"));
      const columns = el("ul");
      for (const [title, description] of [
        ["Indexed Pauli", "What to measure; subscripts identify the wires, not an order of gates."],
        ["Coefficient", "The fixed signed energy weight you chose, not a probability."],
        ["Measurement mean", "The average of the +1 and -1 scores in that term's basis, between -1 and +1; not the probability of seeing a one bit."],
        ["Weighted contribution", "Coefficient times measurement mean: this row's share of the total energy."],
        ["Measurement basis", "How to read that observable after fresh state preparation. Identity wires are ignored."]
      ]) {
        const item = el("li"); item.append(el("strong", title + ": "), description); columns.append(item);
      }
      live.append(columns);
      prose(live, "The simulator calculates exact probabilities and averages without sampling shots. Hardware instead repeats each complete measurement circuit many times and averages the resulting scores; a finite-shot estimate will fluctuate.");
      const terms = numericTerms(spec.hamiltonian, row), table = el("table"), head = el("tr"), body = el("tbody");
      table.append(el("caption", "Current Hamiltonian: each term's contribution"));
      for (const title of ["Indexed Pauli", "Coefficient", "Measurement mean", "Weighted contribution", "Measurement basis"]) {
        const th = el("th", title); th.scope = "col"; head.append(th);
      }
      const thead = el("thead"); thead.append(head); table.append(thead, body);
      for (const term of terms) {
        const tr = el("tr");
        [pauliMath(term.pauli), exactNumber(term.coefficient), number(term.expectation), significant(contribution(term))].forEach((source, i) => {
          const cell = el(i ? "td" : "th"); if (!i) cell.scope = "row"; cell.append(math(source)); tr.append(cell);
        });
        const measurement = basis(term.pauli);
        if (onMeasure) {
          const button = el("button", /^I+$/.test(term.pauli) ? "Why no measurement?" : "View complete circuit");
          button.type = "button"; button.dataset.measurePauli = term.pauli;
          button.onclick = () => onMeasure(term.pauli); measurement.append(el("br"), button);
        }
        tr.append(measurement); body.append(tr);
      }
      const scroll = el("div", undefined, "or-scroll"); scroll.append(table); live.append(scroll);
      const example = workedExample(program, terms, closedForm(program, row, spec.hamiltonian));
      if (example) live.append(example);
      live.append(el("h4", "4. Add every weighted contribution"));
      const products = terms.map(t => "(" + exactNumber(t.coefficient) + ")(" + number(t.expectation) + ")").join(" + ") || "0";
      const contributions = terms.every(t => Number.isFinite(t.contribution)) ? weighted(terms.map(t => [contribution(t), "1"]), significant) : String.raw`\text{unavailable}`;
      equation(live, "E(" + row.params.map(angle).join(",\\,") + String.raw`)\approx ` + products + String.raw`\approx ` + contributions + String.raw`\approx ` + significant(row.value));
      prose(live, "This single number is the average energy score for the current prepared state. It is what VQE tries to lower by changing the gate angles, not the coefficients. Displayed numbers are rounded; the live energy uses the unrounded calculation.");
      if (Number.isFinite(spec.reference)) {
        live.append(el("h4", "Exact ground-state energy (reference only)"));
        equation(live, String.raw`E_{\mathrm{ground}}\approx ` + significant(spec.reference));
        prose(live, "This is the lowest eigenvalue of the fixed Hamiltonian, not a claim that the current circuit or optimizer has reached it. The circuit may not be able to prepare its ground state.");
      }
    }
    return {panel, calculation, show};
  }
  return {create, closedForm, numericTerms, number, pauliMath};
})();
if (typeof module !== "undefined" && module.exports) module.exports = VqeEnergyGuide;
