"use strict";

const VqeGradientGuide = (() => {
  const common = typeof module !== "undefined" && module.exports;
  const optimization = common ? require("./optimization.js") : Optimization;
  const ket = common ? require("./engine.js") : Ket;
  const delta = 1e-5, angleLimit = 1e6;
  const rounded = x => x !== 0 && Math.abs(x) < 1e-6 ? x.toExponential(10) : x.toFixed(10);
  const texNumber = x => rounded(x).replace(/e([+-]?\d+)$/, "\\times 10^{$1}");
  function analyticSum(terms) {
    const numeric = value => String(value).replace(/e([+-]?\d+)$/, "\\times 10^{$1}");
    return terms.filter(([coefficient]) => coefficient !== 0).map(([coefficient, expression], index) =>
      (coefficient < 0 ? (index ? " - " : "-") : (index ? " + " : "")) +
      (Math.abs(coefficient) === 1 && expression ? "" : numeric(Math.abs(coefficient))) + expression).join("") || "0";
  }

  function energy(spec, params, config = spec.config) {
    const {n, terms} = spec.hamiltonian;
    if (!Number.isInteger(n) || n < 1 || n > 3) throw new RangeError("Use 1 to 3 spins.");
    const trial = optimization.circuit("vqe", params, config), groups = new Map();
    if (trial.n !== n) throw new RangeError("Circuit and Hamiltonian widths must match.");
    return terms.reduce((total, [pauli, coefficient]) => {
      const read = [], rotate = [];
      // Match optimization.js: rightmost Pauli is q0; H reads X, RX(pi/2) reads Y.
      Array.from(pauli).reverse().forEach((axis, q) => {
        if (axis !== "I") read.push(q);
        if (axis === "X") rotate.push({g:"h", q:[q]});
        if (axis === "Y") rotate.push({g:"rx", q:[q], a:Math.PI / 2});
      });
      const key = JSON.stringify(rotate);
      if (!groups.has(key)) groups.set(key, ket.probabilities(ket.evolve(n, trial.ops.concat(rotate))));
      const mean = optimization.averagesZero(pauli, trial.ops) ? 0 : groups.get(key).reduce((sum, probability, bits) => {
        const parity = read.reduce((acc, q) => acc ^ ((bits >> q) & 1), 0);
        return sum + (parity ? -probability : probability);
      }, 0);
      return total + coefficient * mean;
    }, 0);
  }

  function parameterGates(trial, parameter) {
    return (trial.annotations || []).flatMap((annotation, index) => annotation.parameter === parameter ?
      [{...trial.ops[index], index, factor:annotation.factor}] : []);
  }
  function supportsParameterShift(trial, parameter) {
    const gates = parameterGates(trial, parameter);
    return gates.length === 1 && ["ry", "rz"].includes(gates[0].g) && gates[0].q.length === 1 && gates[0].factor === 1;
  }
  function parameterShift(spec, params, parameter, config = spec.config) {
    if (!supportsParameterShift(optimization.circuit("vqe", params, config), parameter)) return null;
    const plus = params.slice(), minus = params.slice();
    plus[parameter] += Math.PI / 2; minus[parameter] -= Math.PI / 2;
    if (plus[parameter] > angleLimit || minus[parameter] < -angleLimit) return null;
    return 0.5 * (energy(spec, plus, config) - energy(spec, minus, config));
  }
  function inspect({spec, config = spec.config, row, previous, parameter = 0}) {
    if (!Number.isInteger(parameter) || parameter < 0 || parameter >= spec.parameters.length) throw new RangeError("Choose a parameter.");
    // The incoming update uses the OLD gradient, never the gradient stored at its destination.
    const hasPrevious = row.iteration > 0 && !!previous, base = hasPrevious ? previous : row;
    const plusParams = base.params.slice(), minusParams = base.params.slice();
    plusParams[parameter] += delta; minusParams[parameter] -= delta;
    // Match the optimizer: reuse the base energy when only one displacement is legal.
    const plusEnergy = plusParams[parameter] > angleLimit ? null : energy(spec, plusParams, config);
    const minusEnergy = minusParams[parameter] < -angleLimit ? null : energy(spec, minusParams, config);
    const method = plusEnergy === null ? "backward" : minusEnergy === null ? "forward" : "central";
    const derivative = ((plusEnergy ?? base.value) - (minusEnergy ?? base.value)) / (method === "central" ? 2 * delta : delta);
    return {baseIteration:base.iteration, baseValue:base.value, plusParams, minusParams, plusEnergy, minusEnergy,
      method, derivative, storedGradient:base.gradient[parameter], norm2:base.gradient.reduce((s,x)=>s+x*x,0), delta,
      oldAngle:base.params[parameter], newAngle:row.params[parameter], rate:hasPrevious ? row.stepSize : 0,
      hasPrevious, gates:parameterGates(optimization.circuit("vqe", base.params, config), parameter)};
  }

  const node = (tag, text, cls) => {
    const element = document.createElement(tag);
    if (text != null) element.append(text);
    if (cls) element.className = cls;
    return element;
  };
  const math = (source, label) => {
    const wrap = node("div", null, "vqe-gradient-math");
    wrap.append(QuantumMath.tex(source, label, true)); return wrap;
  };
  function create({spec, config = spec.config}) {
    const panel = node("div", null, "vqe-gradient"), result = node("div", null, "vqe-gradient-result");
    panel.dataset.vqeGradient = ""; result.dataset.vqeGradientResult = "";
    result.setAttribute("aria-live", "polite");
    panel.append(node("p", "Keep the Hamiltonian and circuit structure fixed. Each angle setting produces a state, and its measurement averages give one energy value. The classical computer treats this as a function: provide angles, receive a number. It can estimate the derivative by changing one angle slightly and comparing the two energies."));
    panel.append(math(String.raw`\boldsymbol\theta\ \longrightarrow\ U(\boldsymbol\theta)|0\cdots0\rangle\ \longrightarrow\ \{\langle P_j\rangle\}_j\ \longrightarrow\ E(\boldsymbol\theta)=\sum_j c_j\langle P_j\rangle`, "Angles become a prepared state, measurement averages, and then one scalar energy"));
    const label = node("label", "Inspect one angle: "), select = node("select");
    select.dataset.gradientParameter = ""; select.setAttribute("aria-label", "Gradient parameter");
    spec.parameters.forEach((name, j) => { const option = node("option", "Angle " + (j + 1)); option.value = String(j); select.append(option); });
    select.value = "0"; label.append(select); panel.append(label, result);
    let selected;
    function show({row, previous}) {
      selected = {row, previous};
      const j = Number(select.value), r = inspect({spec, config, row, previous, parameter:j});
      result.replaceChildren();
      const keys = ["baseIteration", "baseValue", "method", "plusEnergy", "minusEnergy", "derivative", "storedGradient", "delta", "oldAngle", "newAngle", "rate"];
      for (const key of keys) result.dataset[key] = String(r[key]);
      result.dataset.vqeGradientResult = JSON.stringify(Object.fromEntries(keys.map(key => [key, r[key]])));
      result.dataset.parameter = String(j);
      const base = r.hasPrevious ? previous : row, central = r.method === "central";
      const baseProbe = {label:"Base", sub:"0", params:base.params, value:r.baseValue};
      const high = r.method === "backward" ? baseProbe : {label:"Plus", sub:"+", params:r.plusParams, value:r.plusEnergy};
      const low = r.method === "forward" ? baseProbe : {label:"Minus", sub:"-", params:r.minusParams, value:r.minusEnergy};
      result.append(node("h4", "1. Evaluate two nearby angle settings"), node("p", "Base iteration " + r.baseIteration + ": angle " + (j + 1) +
        " controls " + r.gates.map(g => g.g.toUpperCase() + " on q" + g.q.join(", q") + " (gate " + (g.index + 1) + ")").join("; ") +
        ". Change only this angle; keep every other angle fixed. Angles are in radians."));
      if (!central) result.append(node("p", "The " + (r.method === "backward" ? "plus" : "minus") +
        " probe would exceed the +/-1,000,000 radian limit. Use the base energy and the in-range probe for a one-sided " + r.method + " difference."));
      const definition = sub => "E_" + sub + " = E(\\boldsymbol\\theta_i" + (sub === "0" ? "" : sub + "\\delta\\mathbf e_j") + ")";
      result.append(math("\\delta = 10^{-5},\\qquad " + definition(high.sub) + ",\\quad " + definition(low.sub), "Two angle settings for the " + r.method + " difference"));
      result.append(node("p", "Here i labels the base iteration; j labels the selected angle. The vector e with index j changes only that angle. Delta is the small displacement in radians, not the optimizer's learning rate."));
      const table = node("table", null, "vqe-gradient-vectors"), head = node("thead"), header = node("tr"), body = node("tbody");
      table.append(node("caption", "Both full probe vectors (rounded to 10 decimal places)"));
      for (const title of ["Parameter", high.label + " vector (rad)", low.label + " vector (rad)"]) { const cell = node("th", title); cell.setAttribute("scope", "col"); header.append(cell); }
      head.append(header);
      spec.parameters.forEach((name, k) => {
        const tr = node("tr"), heading = node("th", "Angle " + (k + 1) + (k === j ? " (varied)" : " (fixed)"));
        heading.setAttribute("scope", "row"); tr.append(heading, node("td", rounded(high.params[k])), node("td", rounded(low.params[k]))); body.append(tr);
      });
      table.append(head, body); const scroll = node("div", null, "or-scroll"); scroll.append(table); result.append(scroll);
      result.append(node("p", "Actual circuit energies, exact expectations (no shot sampling), rounded to 10 decimal places: E" + high.sub + " = " + rounded(high.value) + "; E" + low.sub + " = " + rounded(low.value) + "."));
      const denominator = central ? "2\\delta" : "\\delta", numericDenominator = central ? "2\\times10^{-5}" : "10^{-5}";
      result.append(node("h4", "2. Subtract energies on the classical computer"), math(String.raw`g_{i,j}=\left.\frac{\partial E}{\partial\theta_j}\right|_{\boldsymbol\theta_i}\approx\frac{E_${high.sub}-E_${low.sub}}{${denominator}}\approx\frac{(${texNumber(high.value)})-(${texNumber(low.value)})}{${numericDenominator}}\approx ${texNumber(r.derivative)}`, "Substituting the actual energies into the " + r.method + " finite difference"));
      result.append(node("p", "Recomputed derivative = " + rounded(r.derivative) + "; stored gradient at iteration " + r.baseIteration + " = " + rounded(r.storedGradient) +
        ". Displayed numbers are rounded to 10 decimal places, using scientific notation for very small values; calculations use full precision."));
      result.append(node("p", "In this pseudocode, simulate runs the complete trial circuit and expectation calculates one Pauli average. On hardware, that average would instead be estimated from measurements."));
      result.append(node("pre", `def energy(theta):
    state = simulate(full_circuit(theta))
    return sum(c * expectation(state, P) for P, c in terms)

delta = 1e-5
base = energy(theta)
gradient = [0.0] * len(theta)
for j in range(len(theta)):
    plus, minus = theta.copy(), theta.copy()
    plus[j] += delta
    minus[j] -= delta
    if plus[j] > 1e6:
        gradient[j] = (base - energy(minus)) / delta
    elif minus[j] < -1e6:
        gradient[j] = (energy(plus) - base) / delta
    else:
        gradient[j] = (energy(plus) - energy(minus)) / (2 * delta)`));
      result.append(node("h4", "3. Apply the recorded classical update"));
      result.append(node("p", "A positive derivative means that increasing the angle raises the energy locally, so we move the angle down. A negative derivative means we move it up. The learning rate controls the size of that move; the optimizer checks whether the whole proposed step actually lowers the energy."));
      if (r.hasPrevious) {
        result.append(node("p", "For i = " + r.baseIteration + ", use that old stored gradient and the accepted rate eta = " + rounded(r.rate) +
          ". Armijo backtracking halves the proposed rate until sufficient energy decrease is found. The optimizer updates all angles together; this selector only inspects one."));
        const update = math(String.raw`\boldsymbol\theta_{i+1}=\boldsymbol\theta_i-\eta_i\mathbf g_i,\qquad \theta_{i+1,j}=${texNumber(r.oldAngle)}-(${texNumber(r.rate)})(${texNumber(r.storedGradient)})\approx ${texNumber(r.newAngle)}`, "Actual accepted angle update using the previous gradient");
        update.dataset.updateFormula = String(row.iteration); result.append(update);
        if (!r.rate) result.append(node("p", "No step was accepted: eta = 0 and the angles stay unchanged. " +
          (r.norm2 <= 1e-20 ? "The squared gradient norm is at most 1e-20, so the optimizer skips trial steps." :
            "No accepted backtracking trial was recorded.")));
      } else {
        result.append(node("p", row.iteration === 0 ? "Iteration 0 is the initial point: no accepted update yet. These probes explain its gradient only." : "No previous row supplied: inspect this row's gradient only; no accepted update is reconstructed."));
      }
      const shifted = parameterShift(spec, base.params, j, config);
      const trial = optimization.circuit("vqe", base.params, config);
      if (trial.n === 1 && trial.ops.length === 1 && trial.ops[0].g === "ry") {
        const coefficients = Object.fromEntries(spec.hamiltonian.terms), {Z = 0, X = 0, I = 0} = coefficients;
        const details = node("div", null, "vqe-energy-example");
        details.append(node("h4", "For this one-gate circuit, differentiate the ordinary function directly"), node("p", "The energy calculation above reduced this circuit to sines and cosines. Differentiate cosine to get minus sine, differentiate sine to get cosine, and differentiate the constant to get zero. This is an independent check; the optimizer still uses the two circuit evaluations above."));
        details.append(math(String.raw`E(\theta)=` + analyticSum([[Z,String.raw`\cos\theta`],[X,String.raw`\sin\theta`],[I,""]]), "Closed energy for the single RY circuit"),
          math(String.raw`\frac{dE}{d\theta}=` + analyticSum([[-Z,String.raw`\sin\theta`],[X,String.raw`\cos\theta`]]), "Analytic derivative for comparison, not the optimizer algorithm"),
          node("p", "At the base angle " + rounded(r.oldAngle) + " radians, this analytic derivative is " + rounded(-Z * Math.sin(r.oldAngle) + X * Math.cos(r.oldAngle)) + ". Compare it with the finite-difference result above."));
        result.append(details);
      }
      if (shifted !== null) {
        const details = node("details");
        details.append(node("summary", "Optional: why parameter-shift also works here"), node("p", "This parameter appears once in one unscaled RY or RZ gate, a Pauli rotation exp(-i theta P/2) with P squared equal to I. Only in this supported case, the two-shift identity below is exact. It is NOT what this page's optimizer uses: it uses central finite differences with delta = 1e-5."));
        details.append(math(String.raw`\frac{\partial E}{\partial\theta_j}=\frac12\left[E\!\left(\boldsymbol\theta_i+\frac\pi2\mathbf e_j\right)-E\!\left(\boldsymbol\theta_i-\frac\pi2\mathbf e_j\right)\right]`, "Optional parameter-shift identity for a unique unscaled Pauli rotation"), node("p", "Parameter-shift derivative at the same old point (rounded to 10 decimal places): " + rounded(shifted) + "."));
        result.append(details);
      }
      result.append(node("p", "Illustrative circuit evaluations only: these probes do not alter optimizer history, parameters, or recorded evaluation counts."));
      result.append(node("p", "This tiny finite-difference displacement is used with exact simulator averages. With noisy or finite-shot estimates, subtracting such close energies can amplify the uncertainty; do not assume the same displacement is suitable for hardware."));
      return r;
    }
    select.onchange = () => { if (selected) show(selected); };
    return {panel, show};
  }
  return {create, energy, inspect, parameterGates, supportsParameterShift, parameterShift, delta};
})();
if (typeof module !== "undefined" && module.exports) module.exports = VqeGradientGuide;
