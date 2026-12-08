"use strict";
const MLEncodingSphere = (() => {
  const mounts = new WeakMap(), figures = new WeakMap(), active = new WeakMap();
  let serial = 0;
  const validMass = mass => typeof mass === "number" && Number.isFinite(mass) && mass >= 0 && mass <= 10;
  const number = value => String(Number(value.toFixed(6)));
  const texNumber = value => String(value).replace(/e([+-]?\d+)$/i, (_, exponent) => String.raw`\times10^{${Number(exponent)}}`);
  function stateForMass(mass) {
    if (!validMass(mass)) throw new RangeError("Mass must be a finite number from 0 to 10 kg.");
    const u = mass / 10, theta = Math.PI * u;
    const amplitudes = mass === 0 ? [1, 0] : mass === 10 ? [0, 1] : [Math.cos(theta / 2), Math.sin(theta / 2)];
    const vector = mass === 0 ? [0, 0, 1] : mass === 5 ? [1, 0, 0] : mass === 10 ? [0, 0, -1] : [Math.sin(theta), 0, Math.cos(theta)];
    return {mass, u, theta, amplitudes, probabilities: amplitudes.map(a => a * a), vector};
  }
  function coefficient(value) {
    const engine = typeof module !== "undefined" && module.exports ? require("./engine.js") : Ket;
    const formatted = engine.format.real(value), approximate = formatted.startsWith("\u2248");
    const source = approximate ? texNumber(Number(formatted.replace(/^\u2248\s*/, "").replace("\u2212", "-")))
      : QuantumMath.toLatex(QuantumMath.scalar(formatted));
    return {source, approximate};
  }
  const path = Array.from({length: 65}, (_, i) => stateForMass(10 * i / 64).vector);

  // One angle-feature preview per document. Retain the actual plot host because
  // BlochPlot's private WeakMap stores the camera on that element, not its SVG.
  function mount(host, options) {
    stateForMass(options.mass);
    if (mounts.has(host)) return mounts.get(host).configure(options);
    const doc = host.ownerDocument;
    active.get(doc)?.destroy();
    const el = (tag, cls, text) => {
      const node = doc.createElement(tag);
      if (cls) node.className = cls;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const id = "ml-es-" + (++serial), root = el("div", "ml-es");
    const heading = el("h3", "", "Move the mass. Follow the state.");
    heading.id = id + "-title";
    root.setAttribute("aria-labelledby", heading.id);
    const header = el("header", "ml-es-heading");
    header.append(el("p", "ml-es-kicker", "Live encoding / before readout"), heading,
      el("p", "", "This preview shows the encoded state after RY, before measurement and before the optional X-readout H. No model weight is fitted here."));
    const layout = el("div", "ml-es-layout"), figure = el("figure", "ml-es-figure");
    let plot = figures.get(doc);
    if (!plot) { plot = el("div", "ml-es-plot"); figures.set(doc, plot); }
    const caption = el("figcaption", "ml-es-caption", "The dashed semicircle is the allowed encoding path: 0 kg at north, 5 kg at +X, 10 kg at south. Drag the sphere to rotate only the camera; arrow keys orbit and Home resets the view.");
    caption.id = id + "-camera";
    figure.append(plot, caption);
    const controls = el("div", "ml-es-controls"), label = el("label", "ml-es-label", "Parcel mass (kg)");
    const output = el("output", "ml-es-mass"), slider = el("input", "ml-es-slider");
    slider.type = "range"; slider.min = "0"; slider.max = "10"; slider.step = "any";
    slider.id = id + "-mass"; slider.dataset.mlEncodingMass = "";
    label.htmlFor = slider.id; output.setAttribute("for", slider.id);
    const labelRow = el("div", "ml-es-label-row"); labelRow.append(label, output);
    const endpoints = el("div", "ml-es-endpoints"); endpoints.setAttribute("aria-hidden", "true");
    endpoints.append(el("span", "", "0 kg / north"), el("span", "", "10 kg / south"));
    const presets = el("div", "ml-es-presets");
    presets.setAttribute("role", "group"); presets.setAttribute("aria-label", "Apply a mass preset");
    const buttons = [0, 2.5, 5, 7.5, 10].map(mass => {
      const button = el("button", "", mass + " kg");
      button.type = "button"; button.dataset.mlMassPreset = String(mass);
      button.onclick = () => { preview(mass); commit(mass); };
      presets.append(button); return button;
    });
    const status = el("p", "ml-es-status"); status.id = id + "-status";
    status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
    const hint = el("p", "ml-es-hint", "While you move the slider, this is a draft preview. Release it or choose a preset to build the circuit. Values typed in the designer stay draft until Build circuit.");
    hint.id = id + "-hint";
    slider.setAttribute("aria-describedby", status.id + " " + hint.id);
    const formulas = el("div", "ml-es-formulas");
    controls.append(labelRow, slider, endpoints, presets, status, hint, formulas);
    layout.append(figure, controls);
    const meaning = el("p", "ml-es-meaning", "The arrow is the three-component Bloch vector, not the two-entry amplitude column and not a measured single-shot result. Its length stays 1 because RY prepares a pure state. The probabilities below refer to Z readout; optional H changes the readout, not this pre-H encoding preview.");
    root.append(header, layout, meaning); host.replaceChildren(root);
    let current = stateForMass(options.mass), appliedMass = options.mass, draft = false, valid = true, circuitEdited = false, destroyed = false;
    const equation = (source, description) => {
      const line = el("div", "ml-es-equation");
      line.append(QuantumMath.tex(source, description, true)); return line;
    };
    function paint() {
      root.dataset.mass = String(current.mass); root.dataset.appliedMass = String(appliedMass);
      root.dataset.draft = String(draft); root.dataset.valid = String(valid);
      root.dataset.circuitEdited = String(circuitEdited);
      slider.value = String(current.mass);
      slider.setAttribute("aria-valuetext", current.mass + " kilograms" + (!valid ? ", last valid preview" : circuitEdited ? ", encoding preview only; circuit edited" : draft ? ", draft preview" : ", applied to circuit"));
      output.textContent = number(current.mass) + " kg";
      for (const button of buttons) button.setAttribute("aria-pressed", String(valid && Number(button.dataset.mlMassPreset) === current.mass));
      status.textContent = !valid
        ? "Invalid mass draft. Enter a number from 0 to 10 kg. Showing the last valid preview (" + number(current.mass) + " kg), not the invalid designer value."
        : circuitEdited ? "Circuit edited: this shows only the mass encoding, not your edited circuit's output. Choose a preset or Build circuit to restore the configured encoding circuit."
        : draft ? "Draft preview: " + number(current.mass) + " kg. The circuit is not yet updated."
        : "Applied to circuit: " + number(current.mass) + " kg. Preview is after RY, before readout.";
      const {u, theta, amplitudes: [a, b], probabilities: [p0, p1], vector: [x, , z]} = current;
      const amplitudes = [a, b].map(coefficient), coordinates = [x, 0, z].map(coefficient);
      const relation = values => values.some(value => value.approximate) ? String.raw`\approx` : "=";
      formulas.replaceChildren(
        el("h4", "", "From kg to a rotation"),
        equation(String.raw`u=\frac{z}{10}=\frac{${texNumber(current.mass)}}{10}\approx${number(u)}`, "Normalize " + current.mass + " kg by 10 kg: u is " + number(u) + "."),
        equation(String.raw`\theta=\pi u\approx${number(theta)}\,\mathrm{rad}`, "Theta is pi times u, approximately " + number(theta) + " radians."),
        el("h4", "", "State amplitudes after RY"),
        equation(String.raw`\begin{aligned}|\phi(z)\rangle&=R_Y(\theta)|0\rangle\\&=\cos(\theta/2)|0\rangle+\sin(\theta/2)|1\rangle\\&${relation(amplitudes)}${amplitudes[0].source}|0\rangle+${amplitudes[1].source}|1\rangle\end{aligned}`, "The encoded state has amplitude " + number(a) + " for zero and " + number(b) + " for one."),
        el("h4", "", "Bloch vector / unit length"),
        equation(String.raw`\begin{aligned}\mathbf r&=(\sin\theta,0,\cos\theta)\\&${relation(coordinates)}(${coordinates.map(value => value.source).join(",")})\end{aligned}`, "Bloch vector X " + number(x) + ", Y zero, Z " + number(z) + ". Its length is one."),
        el("h4", "", "Z-readout probabilities"),
        equation(String.raw`\begin{aligned}P_Z(0)&=\cos^2(\theta/2)\approx${number(p0)}\\P_Z(1)&=\sin^2(\theta/2)\approx${number(p1)}\end{aligned}`, "Z-readout probability of zero is " + number(p0) + "; probability of one is " + number(p1) + "."),
        el("p", "ml-es-hint", "Displayed numbers are rounded. Many freshly prepared shots estimate these probabilities; one shot returns only 0 or 1.")
      );
      BlochPlot.draw(plot, {vector: current.vector, trail: path, label: "Encoded state after RY, before optional H or measurement, mass " + current.mass + " kg"});
      plot.querySelector("svg")?.setAttribute("aria-describedby", caption.id);
    }
    function update(mass, {draft: isDraft = false, circuitEdited: isEdited = false} = {}) {
      if (destroyed) return;
      circuitEdited = isEdited;
      valid = validMass(mass); draft = isDraft || !valid;
      if (valid) { current = stateForMass(mass); if (!draft) appliedMass = mass; }
      paint();
    }
    function preview(mass) {
      if (destroyed) return;
      update(mass, {draft: true}); options.onInput?.(mass);
    }
    function commit(mass) {
      if (destroyed) return;
      if (!valid || !draft || current.mass !== mass) preview(mass);
      options.onCommit?.(mass);
    }
    slider.oninput = () => preview(Number(slider.value));
    slider.onchange = () => commit(Number(slider.value));
    const controller = {
      update,
      destroy() {
        if (destroyed) return;
        destroyed = true; slider.oninput = slider.onchange = null;
        for (const button of buttons) button.onclick = null;
        plot.remove(); root.remove(); mounts.delete(host);
        if (active.get(doc) === controller) active.delete(doc);
      }
    };
    mounts.set(host, {configure(next) { options = next; update(next.mass); return controller; }});
    active.set(doc, controller); paint(); return controller;
  }
  return {mount, stateForMass};
})();
if (typeof module !== "undefined" && module.exports) module.exports = MLEncodingSphere;
