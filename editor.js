/* Classic script, no framework required. All operation indices and insertion gaps
   are zero-based. A move's gap is measured BEFORE removing its source. */
(() => {
  "use strict";
  const instances = new WeakMap();
  const names = {
    h: "Hadamard", x: "Pauli X", y: "Pauli Y", z: "Pauli Z", s: "Phase S",
    t: "Phase T", rx: "X rotation", ry: "Y rotation", rz: "Z rotation",
    p: "Phase rotation", cx: "Controlled X", cz: "Controlled Z", cp: "Controlled phase",
    crx: "Controlled X rotation", cry: "Controlled Y rotation", crz: "Controlled Z rotation",
    swap: "Swap", ccx: "Double-controlled X"
  };
  function node(tag, cls, text) {
    const el = document.createElement(tag);
    el.className = cls;
    if (text !== undefined) {if(typeof QuantumMath!=="undefined")QuantumMath.setText(el,text);else el.textContent=text;}
    return el;
  }
  function button(cls, label) {
    const el = node("button", cls);
    el.type = "button";
    el.setAttribute("aria-label", label);
    el.title = label;
    return el;
  }
  function atRow(el, row) {
    el.style.setProperty("--ke-row", row);
    return el;
  }
  const minus = text => text.replace(/-/g, "\u2212");
  // Fractions of pi that are written as fractions: every 7.5 degrees (pi/24) and the halvings
  // pi/16, pi/32, ..., pi/512 of the Fourier transform on up to 10 qubits. Tried smallest first,
  // so the first match is already in lowest terms.
  const denominators = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 64, 128, 256, 512];
  // An angle within 1e-9 of such a fraction is written as it (pi/2, pi/3, -pi/4); any other angle
  // in radians, to `digits` significant digits.
  function angleText(a, digits = 3) {
    if (!Number.isFinite(a)) return minus(String(a)) + " rad";
    for (const d of denominators) {
      const k = Math.round(a * d / Math.PI);
      if (Math.abs(a - k * Math.PI / d) > 1e-9) continue;
      if (!k) {
        if (a === 0) return "0";
        break; // A tiny nonzero rotation isn't an identity gate.
      }
      return (k < 0 ? "\u2212" : "") + (Math.abs(k) === 1 ? "" : Math.abs(k)) + "\u03c0" + (d === 1 ? "" : "/" + d);
    }
    return minus(String(Number(a.toPrecision(digits)))) + " rad";
  }
  // Screen readers get the same angle and its value in radians, with the same minus sign.
  function angleWords(a) {
    const text = angleText(a, 6);
    if (text === "0") return "0 radians";
    if (!text.endsWith(" rad")) return text + " (" + minus(String(Number(a.toFixed(4)))) + " radians)";
    const value = text.slice(0, -4);
    return value + (/^\u2212?1$/.test(value) ? " radian" : " radians");
  }
  // Dropping a gate's target on one of its control wires exchanges that control and the target.
  const retarget = (q, wire) => [...q.slice(0, -1).map(c => c === wire ? q[q.length - 1] : c), wire];
  // Dragging an endpoint rewires just that operand. The connector moves both
  // wires together; dropping the target onto the control still reverses CX.
  function moveWires(q, wire, part, n, distance) {
    if(q.length!==2 || !part || part==="target")return retarget(q,wire);
    const [a,b]=q;
    if(part==="first")return wire===b?[b,a]:[wire,b];
    const low=Math.min(a,b),high=Math.max(a,b);
    const shift=Math.max(-low,Math.min(n-1-high,Math.round(distance)));
    // A short drag from the link to the control is the original flip gesture.
    if(wire===a&&(!shift||Math.abs(distance)<0.75))return [b,a];
    return [a+shift,b+shift];
  }
  // CZ and CP act alike on both wires (only |11⟩ gets a phase): no direction arrow, and putting the
  // box on the other wire gives the same gate. CZ is drawn as two joined dots; CP keeps its box,
  // which carries the angle.
  const symmetric = g => g === "cz" || g === "cp";
  const span = op => [Math.min(...op.q), Math.max(...op.q)];
  // Reserve a connector's full vertical span as well as its operands. This keeps
  // a control line from passing through an unrelated gate in the same column.
  const overlaps = (a, b) => {
    const [lo, hi] = span(a), [otherLo, otherHi] = span(b);
    return lo <= otherHi && otherLo <= hi;
  };
  function columns(ops) {
    const result = [];
    ops.forEach((op, i) => {
      const last = result.at(-1), previous = ops[i - 1];
      const same = last && Number.isInteger(op.column) && op.column >= 0 &&
        previous.column === op.column && last.every(j => !overlaps(ops[j], op));
      if (same) last.push(i); else result.push([i]);
    });
    return result;
  }
  function packColumns(ops) {
    const packed = ops.map(op => ({...op, q:[...op.q]}));
    // Explicit editor columns are intentional. Only lay out an unpositioned sequence.
    if (ops.some(op => Number.isInteger(op.column) && op.column >= 0)) return packed;
    const previous = new Map(), dependencies = [], followers = ops.map(() => []);
    ops.forEach((op,i) => {
      const parents = new Set(op.q.map(q => previous.get(q)).filter(j => j !== undefined));
      dependencies[i] = parents.size;
      for (const j of parents) followers[j].push(i);
      for (const q of op.q) previous.set(q,i);
    });
    let ready = dependencies.flatMap((count,i) => count ? [] : [i]), column = 0;
    const result = [];
    while (ready.length) {
      // A connector gets its full span before unrelated ready gates fill the gaps.
      // Only independent gates can exchange positions in the resulting sequence.
      ready.sort((a,b) => ops[b].q.length - ops[a].q.length || a-b);
      const group = [], later = [];
      for (const i of ready) {
        if (group.some(j => overlaps(ops[j],ops[i]))) later.push(i);
        else group.push(i);
      }
      group.sort((a,b) => a-b);
      for (const i of group) {
        packed[i].column = column;
        result.push(packed[i]);
        for (const j of followers[i]) if (--dependencies[j] === 0) later.push(j);
      }
      ready = later;
      column++;
    }
    return result;
  }
  function arrange(ops, op, {slot, column, from} = {}) {
    if (!Number.isInteger(slot) || slot < 0 || slot > ops.length) throw Error("Choose a position on the circuit.");
    if (from !== undefined && (!Number.isInteger(from) || from < 0 || from >= ops.length)) throw Error("Choose a gate to move.");
    const groups = columns(ops), placed = {...op, q:[...op.q]};
    let buckets;
    if (column !== undefined) {
      if (!Number.isInteger(column) || !groups[column]) throw Error("Choose an existing circuit column.");
      const collision = groups[column].find(i => i !== from && overlaps(ops[i], op));
      if (collision !== undefined) {
        const shared = op.q.find(q => ops[collision].q.includes(q));
        throw Error(shared === undefined
          ? "Cannot share this column: a multi-qubit connector would cross another gate. Drop between columns instead."
          : "Cannot share this column: q" + shared + " is already used by gate " + (collision + 1) + ". Drop between columns instead.");
      }
      buckets = groups.map((group, c) => {
        const kept = group.filter(i => i !== from).map(i => ops[i]);
        if (c === column) {
          const position = group.includes(from) ? group.indexOf(from) : kept.length;
          kept.splice(position, 0, placed);
        }
        return kept;
      });
    } else {
      // A gap always creates a new column; it never silently merges with neighbours.
      const before = ops.slice(0, slot).filter((_, i) => i !== from);
      const after = ops.slice(slot).filter((_, i) => i + slot !== from);
      buckets = [...columns(before).map(g => g.map(i => before[i])), [placed],
        ...columns(after).map(g => g.map(i => after[i]))];
    }
    let index = -1;
    const result = [];
    buckets.filter(g => g.length).forEach((group, c) => group.forEach(g => {
      if (g === placed) index = result.length;
      result.push({...g, q:[...g.q], column:c});
    }));
    return {ops:result, index};
  }
  function columnNumbers(group) {
    const labels = [];
    for (let i = 0; i < group.length; i++) {
      const start = group[i];
      while (group[i + 1] === group[i] + 1) i++;
      const end = group[i];
      if (end - start >= 2) labels.push((start + 1) + "–" + (end + 1));
      else if (end !== start) labels.push(start + 1, end + 1);
      else labels.push(start + 1);
    }
    return labels.join(", ");
  }
  function stage(op, i, edit) {
    const target = op.q[op.q.length - 1], controls = op.q.slice(0, -1);
    const swap = op.g === "swap", even = symmetric(op.g), dots = op.g === "cz";
    const operands = swap ? "swap " + op.q.map(q => "q" + q).join(" and ")
      : even ? op.q.map(q => "q" + q).join(" and ") + ", symmetric"
      : [...controls.map(q => "control q" + q), "target q" + target].join(", ");
    const angle = op.a === undefined ? "" : ", angle " + angleWords(op.a);
    const el = button("ke-stage", "Step " + (i + 1) + ": " + op.g.toUpperCase() +
      ", " + operands + angle + (edit ? ". Select to move." : ""));
    el.dataset.from = i;
    el.draggable = edit;
    el.append(node("span", "ke-number", i + 1));
    if (controls.length) {
      const low = Math.min(...op.q), high = Math.max(...op.q);
      const link = atRow(node("span", "ke-link"), low);
      link.style.setProperty("--ke-span", high - low);
      el.append(link);
      if (!swap && !even && low < target) el.append(atRow(node("span", "ke-arrow ke-down"), target));
      if (!swap && !even && high > target) el.append(atRow(node("span", "ke-arrow ke-up"), target));
    }
    for (const q of op.q) {
      const cls = swap ? "swap" : dots || q !== target ? "control" : "target";
      const glyph = swap ? "\u00d7" : cls === "control" ? "" :
        ({cx: "\u2295", ccx: "\u2295", cp: "P", crx:"RX", cry:"RY", crz:"RZ"})[op.g] || op.g.toUpperCase();
      const mark = atRow(node("span", "ke-mark ke-" + cls, glyph), q);
      // CNOT and Toffoli targets are drawn as the standard circled plus, not as a small glyph in a box.
      if (cls === "target" && (op.g === "cx" || op.g === "ccx")) mark.classList.add("ke-xor");
      if (cls === "target" && op.a !== undefined) {
        mark.classList.add("ke-parameterized");
        mark.append(node("small", "ke-angle", angleText(op.a)));
      }
      el.append(mark);
    }
    return el;
  }

  function create(root) {
    const viewport = node("div", "ke-viewport"), track = node("div", "ke-track");
    const hint = node("div", "ke-hint");
    hint.setAttribute("role", "status");
    viewport.append(track);
    root.classList.add("ke-editor");
    root.replaceChildren(viewport, hint);
    let model, signature, palette, paletteSignature, tray, drag, hot, armed = null, lastStep;
    let preview, pointer = null, mouseStart, suppressClick = 0, feedback = "";
    let cursor, row = 0;
    const pick = e => e.target.closest("button");
    const cells = () => [...track.children].filter(el => !el.classList.contains("ke-preview"));
    const stageAt = step => track.querySelector(step ? '[data-from="' + (step - 1) + '"]' : ".ke-initial");

    function setCursor(el, focus = false) {
      if (!el) return;
      if (cursor) cursor.tabIndex = -1;
      cursor = el;
      cursor.tabIndex = 0;
      if (el.dataset.q !== undefined) row = +el.dataset.q;
      else if (el.dataset.from !== undefined) {
        const qs = model.ops[+el.dataset.from].q;
        row = qs[qs.length - 1];
      }
      if (focus) el.focus({preventScroll: true});
    }
    // Scroll only the diagram, not the page. The wire labels stay pinned.
    function reveal(el) {
      if (!el || !viewport.clientWidth) return;
      if (el.classList.contains("ke-initial")) { viewport.scrollLeft = 0; return; }
      const box = el.getBoundingClientRect(), view = viewport.getBoundingClientRect();
      const left = view.left + track.firstElementChild.offsetWidth + 2;
      if (box.left < left) viewport.scrollLeft += box.left - left;
      else if (box.right > view.right) viewport.scrollLeft += box.right - view.right + 2;
    }
    function describe() {
      const msg = !model.edit ? "Select a numbered gate to inspect. Shared columns contain independent gates; the timeline applies one numbered gate at a time."
        : armed === null ? (model.onReplace?"Drop a palette gate on an occupied gate to replace it in place with the same number of wires. Or select a palette gate, then click a gate or press Enter. ":"")+"Drop on an empty wire in a column to run gates in parallel. Drop between columns to add a new column. Drag placed gates to move; arrow keys and Enter also work."
        : "Gate " + (armed + 1) + " selected. Drag to move it, or select a wire position with the keyboard. Escape cancels.";
      const tip=model.edit&&model.rewire&&model.ops.some(op=>op.q.length===2)
        ?" Drag either end to rewire, the link to move both wires, or one end onto the other to reverse.":"";
      if (hint.textContent !== (feedback || msg+tip)) hint.textContent = feedback || msg+tip;
      for (const el of track.querySelectorAll("[data-from]")) {
        el.classList.toggle("ke-armed", +el.dataset.from === armed);
        if (model.edit) el.setAttribute("aria-pressed", +el.dataset.from === armed);
      }
    }
    function drawLegacy() {
      const {n, ops, edit} = model;
      const initial = button("ke-initial", "Step 0: initial state");
      initial.tabIndex = -1;
      initial.append(node("span", "ke-number", "0"));
      for (let q = 0; q < n; q++) initial.append(atRow(node("span", "ke-wire-label", "q" + q), q));
      const columns = [initial];
      for (let i = 0; i <= ops.length; i++) {
        if(!edit&&model.faultRegion&&i===model.faultRegion.start){
          const banks=new Map();
          if(model.faultRegion.grouped)for(const g of new Set(model.faultRegion.items.map(s=>s.g))){
            const bank=node("div","ke-fault-bank");bank.setAttribute("role","group");bank.setAttribute("aria-label",g.toUpperCase()+" error slots");
            bank.append(node("span","ke-band-label",g.toUpperCase()+" FAULT"),node("span","ke-number","toggle"));banks.set(g,bank);columns.push(bank);
          }
          for(const item of model.faultRegion.items){
            const active=item.at!==null,bank=banks.get(item.g),b=button((bank?"":"ke-stage ")+"ke-fault",(active?"Remove ":"Add ")+item.g.toUpperCase()+" error on q"+item.q);
            b.dataset.faultQ=item.q;b.dataset.faultGate=item.g;b.setAttribute("aria-pressed",String(active));b.tabIndex=0;
            if(active)b.dataset.from=item.at;
            if(bank){
              b.dataset.q=item.q;atRow(b,item.q);b.append(node("span","ke-mark ke-target",item.g.toUpperCase()),node("span","ke-fault-index",active?String(item.at+1):"off"));bank.append(b);
            }else{
              b.append(node("span","ke-number",active?String(item.at+1):"off"),atRow(node("span","ke-mark ke-target",item.g.toUpperCase()),item.q),node("span","ke-band-label",item.g.toUpperCase()+" FAULT"));columns.push(b);
            }
          }
        }
        if (edit) {
          const col = node("div", "ke-gap");
          for (let q = 0; q < n; q++) {
            const dest = atRow(button("ke-slot", "Place on q" + q + (i ? " after stage " + i : " before all gates")), q);
            dest.dataset.slot = i;
            dest.dataset.q = q;
            dest.tabIndex = -1;
            col.append(dest);
          }
          columns.push(col);
        }
        if (i < ops.length) {
          if(!edit&&model.faultRegion&&i>=model.faultRegion.start&&i<model.faultRegion.end)continue;
          const el = stage(ops[i], i, edit);
          const band=model.bands?.find(b=>i>=b.from&&i<b.to);
          if(band){el.dataset.band=band.kind;el.append(node("span","ke-band-label",band.label));}
          el.tabIndex = -1;
          columns.push(el);
        }
      }
      track.style.setProperty("--ke-rows", n);
      root.classList.toggle("ke-annotated",!!model.bands?.length);
      track.replaceChildren(...columns);
    }
    function draw() {
      // Guided fault banks have their own labelled click-to-toggle layout.
      const guided = !model.edit && model.faultRegion;
      root.classList.toggle("ke-layered", !guided);
      if (guided) { drawLegacy(); return; }
      const {n, ops, edit} = model, groups = !edit && model.columnGroups ? model.columnGroups : columns(ops);
      const initial = button("ke-initial", "Step 0: initial state");
      initial.tabIndex = -1; initial.append(node("span", "ke-number", "0"));
      for (let q = 0; q < n; q++) initial.append(atRow(node("span", "ke-wire-label", "q" + q), q));
      const contents = [initial];
      function gap(slot) {
        if (!edit) return;
        const col = node("div", "ke-gap"); col.dataset.slot = slot;
        for (let q = 0; q < n; q++) {
          const cell = atRow(button("ke-slot", "Place on q" + q + (slot ? " after stage " + slot : " before all gates") + " in a new column"), q);
          cell.dataset.slot = slot; cell.dataset.q = q; cell.tabIndex = -1; col.append(cell);
        }
        contents.push(col);
      }
      groups.forEach((group, c) => {
        gap(group[0]);
        const col = node("div", "ke-column"); col.dataset.column = c;
        col.append(node("span", "ke-number", columnNumbers(group)));
        col.setAttribute("role", "group");
        col.setAttribute("aria-label", "Column " + (c + 1) + ": gate" + (group.length > 1 ? "s " : " ") + group.map(i => i + 1).join(", "));
        const band = model.bands?.find(b => group[0] >= b.from && group[0] < b.to);
        if (band) { col.dataset.band = band.kind; col.append(node("span", "ke-band-label", band.label)); }
        if (edit) for (let q = 0; q < n; q++) {
          if (group.some(i => { const [lo, hi] = span(ops[i]); return q >= lo && q <= hi; })) continue;
          const cell = atRow(button("ke-slot ke-parallel-slot", "Place on q" + q + " in column " + (c + 1) + ", alongside gate" + (group.length > 1 ? "s " : " ") + group.map(i => i + 1).join(", ")), q);
          cell.dataset.column = c; cell.dataset.q = q; cell.tabIndex = -1; col.append(cell);
        }
        for (const i of group) {
          const op = ops[i], el = stage(op, i, edit), [lo, hi] = span(op);
          el.querySelector(".ke-number").remove(); el.tabIndex = -1;
          el.style.setProperty("--ke-low", lo); el.style.setProperty("--ke-height", hi - lo + 1);
          for (const mark of el.querySelectorAll("[style]")) {
            const row = mark.style.getPropertyValue("--ke-row");
            if (row !== "") mark.style.setProperty("--ke-row", Number(row) - lo);
          }
          if (group.length > 1) {
            const label = atRow(node("span", "ke-gate-index", "G" + (i + 1)), op.q.at(-1) - lo);
            if (i + 1 >= 10) label.classList.add("ke-long-index");
            label.setAttribute("aria-hidden", "true"); el.append(label);
          }
          col.append(el);
        }
        contents.push(col);
      });
      gap(ops.length);
      track.style.setProperty("--ke-rows", n);
      root.classList.toggle("ke-annotated", !!model.bands?.length);
      track.replaceChildren(...contents);
    }
    function setupPalette(host) {
      const gates = model.gateOptions || Object.keys(typeof Ket === "undefined" ? names : Ket.arity);
      const key = JSON.stringify(gates);
      if (palette === host && paletteSignature === key) return;
      if (tray) tray.remove();
      palette = host;
      paletteSignature = key;
      tray = node("div", "ke-palette");
      tray.setAttribute("role", "group");
      tray.setAttribute("aria-label", "Gate palette");
      for (const g of gates) {
        const el = button("ke-token", (names[g] || g) + ": select or drag to a wire");
        if(typeof QuantumMath!=="undefined")QuantumMath.setText(el,g.toUpperCase());else el.textContent=g.toUpperCase();
        el.dataset.gate = g;
        el.draggable = true;
        tray.append(el);
      }
      tray.addEventListener("click", e => {
        const el = pick(e);
        if (!drag && Date.now() > suppressClick && model.edit && el && !el.disabled) {
          feedback = "";
          armed = null;
          describe();
          model.onGate(el.dataset.gate);
        }
      });
      tray.addEventListener("dragstart", start);
      tray.addEventListener("dragend", finish);
      tray.addEventListener("pointerdown", touchStart);
      if (host) host.replaceChildren(tray);
    }
    function render(next) {
      const previous = model;
      model = next;
      // A host repaint may be synchronous. Keep native drag source and drop
      // targets attached until the gesture ends; never select a gate on dragstart.
      if (drag) return;
      setupPalette(next.palette);
      const key = JSON.stringify([next.edit, next.n, next.ops,next.faultRegion,next.bands,next.columnGroups]);
      const changed = key !== signature, focused = track.contains(document.activeElement);
      const old = cursor && cursor.dataset;
      if (changed) {
        signature = key;
        armed = null; feedback = "";
        draw();
      } else if (previous && previous.gate !== next.gate) armed = null;
      tray.hidden = !next.edit;
      for (const el of tray.children) el.setAttribute("aria-pressed", el.dataset.gate === next.gate);
      const selected = stageAt(next.step);
      const prev = track.querySelector('[aria-current="step"]');
      if (prev !== selected) {
        if (prev) prev.removeAttribute("aria-current");
        if (selected) selected.setAttribute("aria-current", "step");
      }
      if (changed || (!focused && next.step !== lastStep)) {
        let restore = null;
        if (changed && focused && old && old.slot !== undefined)
          restore = track.querySelector('[data-slot="' + old.slot + '"][data-q="' + old.q + '"]');
        setCursor(restore || selected || track.firstElementChild, focused);
      }
      if (lastStep !== next.step || changed) reveal(focused ? cursor : selected);
      lastStep = next.step;
      describe();
    }
    // Optional host contract: previewReplacement(index, gate) validates without editing;
    // onReplace commits. Only palette sources qualify, never a placed-gate move.
    function placement(destination, source) {
      if(source.from===undefined && model.onReplace && model.previewReplacement && destination.column!==undefined) {
        const index=columns(model.ops)[destination.column].find(i=>{
          const [lo,hi]=span(model.ops[i]);return destination.q>=lo && destination.q<=hi;
        });
        if(index!==undefined)return {op:model.previewReplacement(index,source.gate),replacement:index};
      }
      const op=proposal(source,destination.q);
      return {op};
    }
    function place(destination, source) {
      const {slot, q} = destination;
      armed = null;
      describe();
      try {
        const checked=placement(destination,source);
        if (checked.replacement !== undefined) model.onReplace(checked.replacement,source.gate);
        else {
          arrange(model.ops,checked.op,{...destination,from:source.from});
          if (source.from !== undefined) model.onMove(source.from, slot, checked.op.q.at(-1), {...destination,wires:checked.op.q});
          else model.onInsert(slot, q, source.gate, destination);
        }
      } catch (err) { feedback = err.message; describe(); }
    }
    const destinationFor = el => el.dataset.column === undefined ? {slot:+el.dataset.slot,q:+el.dataset.q} :
      {column:+el.dataset.column,slot:columns(model.ops)[+el.dataset.column].at(-1)+1,q:+el.dataset.q};
    track.addEventListener("click", e => {
      const el = pick(e);
      if (!el || drag || Date.now() <= suppressClick) return;
      feedback = "";
      if(el.dataset.faultQ!==undefined){model.onFault?.(el.dataset.faultGate,Number(el.dataset.faultQ));return;}
      setCursor(el);
      if (el.dataset.slot !== undefined || el.dataset.column !== undefined) {
        if (model.edit) place(destinationFor(el), armed === null ? {gate: model.gate} : {from: armed});
      } else {
        const i = el.dataset.from === undefined ? -1 : +el.dataset.from;
        if(model.edit && i>=0 && armed===null && model.replacementGate && model.onReplace) {
          const column=+el.closest(".ke-column").dataset.column;
          place({column,slot:columns(model.ops)[column].at(-1)+1,q:model.ops[i].q.at(-1)},{gate:model.replacementGate});
          return;
        }
        armed = model.edit && i >= 0 && armed !== i ? i : null;
        describe();
        model.onStep(i + 1);
      }
    });
    track.addEventListener("keydown", e => {
      const el = pick(e);
      if (!el) return;
      if (e.key === "Enter" || e.key === " ") {
        e.stopPropagation(); // Let the native button activate, not legacy wireClick.
        return;
      }
      if (e.key === "Escape") { feedback = ""; finish(); armed = null; describe(); return; }
      if ((e.key === "Delete" || e.key === "Backspace") && model.edit && el.dataset.from !== undefined && model.onDelete) {
        e.preventDefault(); model.onDelete(+el.dataset.from); return;
      }
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      const cols = cells(), col = el.closest(".ke-gap, .ke-fault-bank, .ke-column") || el;
      let x = cols.indexOf(col), y = row;
      if (e.key === "Home") x = 0;
      if (e.key === "End") x = cols.length - 1;
      if (e.key === "ArrowLeft") x--;
      if (e.key === "ArrowRight") x++;
      if (e.key === "ArrowUp") y--;
      if (e.key === "ArrowDown") y++;
      const dest = cols[Math.max(0, Math.min(cols.length - 1, x))];
      y = Math.max(0, Math.min(model.n - 1, y)); row = y;
      const candidates=[...dest.querySelectorAll("button")];
      const cell = dest.matches("button") ? dest : candidates.find(b => b.dataset.q !== undefined ? +b.dataset.q === y :
        b.dataset.from !== undefined && model.ops[+b.dataset.from].q.includes(y)) || candidates[0];
      setCursor(cell, true);
      reveal(cell);
    });
    function locate(x,y) {
      const bounds=track.getBoundingClientRect(), view=viewport.getBoundingClientRect();
      const style=getComputedStyle(track), head=parseFloat(style.getPropertyValue("--ke-head")), height=parseFloat(style.getPropertyValue("--ke-row-h"));
      const scale=bounds.height/track.offsetHeight;
      const q=Math.floor(((y-bounds.top)/scale-head)/height);
      if (q<0 || q>=model.n || x<view.left+track.firstElementChild.offsetWidth || x>view.right || y<view.top || y>view.bottom) return null;
      for (const col of cells()) {
        const b=col.getBoundingClientRect();
        if (x < b.left || x > b.right) continue;
        if (col.classList.contains("ke-column")) {
          const column=+col.dataset.column;
          return {column,slot:columns(model.ops)[column].at(-1)+1,q};
        }
        if (col.classList.contains("ke-gap")) return {slot:+col.dataset.slot,q};
      }
      return {slot:model.ops.length,q};
    }
    function dragSource(el,y) {
      if(el.dataset.gate!==undefined)return {gate:el.dataset.gate};
      const from=+el.dataset.from;
      if(!model.rewire || model.ops[from].q.length!==2)return {from};
      const centers=Array.from(el.querySelectorAll(".ke-mark"),mark=>{
        const r=mark.getBoundingClientRect();return (r.top+r.bottom)/2;
      });
      if(Math.abs(centers[0]-y)<=16)return {from,part:"first"};
      if(Math.abs(centers[1]-y)<=16)return {from,part:"target"};
      const [a,b]=model.ops[from].q;
      return {from,part:"link",y,pitch:Math.abs((centers[1]-centers[0])/(b-a))};
    }
    function proposal(source,q) {
      const placed=source.from===undefined ? null : model.ops[source.from];
      const op=!placed ? (model.previewGate?.(source.gate,q) || {g:source.gate,q:[q]}) :
        {...placed,q:model.exchange ? moveWires(placed.q,q,source.part,model.n,source.distance) : [...placed.q.slice(0,-1),q]};
      if (new Set(op.q).size!==op.q.length || op.q.some(w=>w<0||w>=model.n)) throw Error("Control and target wires must be different.");
      return op;
    }
    function highlight(destination) {
      hot=destination;
      preview?.remove(); preview=null;
      track.querySelectorAll(".ke-over").forEach(el=>el.classList.remove("ke-over"));
      if (!destination) { describe(); return; }
      const {slot,q,column}=destination;
      const container=track.querySelector(column===undefined?'.ke-gap[data-slot="'+slot+'"]':'.ke-column[data-column="'+column+'"]');
      if (!container) return;
      const cell=container.querySelector('[data-q="'+q+'"]');
      cell?.classList.add("ke-over");
      let op,replacement,invalid="";
      try {
        ({op,replacement}=placement(destination,drag));
        if(replacement===undefined)arrange(model.ops,op,{...destination,from:drag.from});
      }
      catch(e) { op=op||{g:drag.gate||model.ops[drag.from].g,q:[q]};invalid=e.message; }
      feedback=invalid;
      preview=stage(op,slot,false);delete preview.dataset.from;
      preview.className="ke-preview"+(invalid?" ke-invalid":"");
      preview.tabIndex=-1;preview.setAttribute("aria-hidden","true");
      preview.querySelector(".ke-number").textContent=invalid?"Cannot drop":replacement!==undefined?"Replace":column===undefined?"Insert":"Same column";
      preview.style.left=(container.offsetLeft+Math.min(container.offsetWidth/2,32))+"px";
      track.append(preview);
      // A directed gate dropped on its own control wire: say that the two roles exchange.
      const exchanged=!invalid && model.exchange && drag.from!==undefined && op.g!=="swap" && !symmetric(op.g) &&
        model.ops[drag.from].q.slice(0,-1).includes(op.q.at(-1)) && op.q.includes(model.ops[drag.from].q.at(-1));
      const wires=exchanged?"q"+op.q.at(-1)+", control and target exchanged":op.q.map(w=>"q"+w).join(", ");
      hint.textContent=invalid || (replacement!==undefined?"Replace gate "+(replacement+1)+" with "+op.g.toUpperCase()+" in place; keep operand wires and column. Release to replace; Escape cancels.":op.g.toUpperCase()+" on "+wires+" · "+
        (column!==undefined?"place in column "+(column+1):slot===model.ops.length?"append a new column":"insert a new column before gate "+(slot+1))+". Release to place; Escape cancels.");
      hot.valid=!invalid;
      hot.reason=invalid;
    }
    function hover(x,y) {
      if(drag.part==="link")drag.distance=(y-drag.y)/drag.pitch;
      const view=viewport.getBoundingClientRect();
      // A vertical rewire in the first or last visible column must not scroll
      // the drop target out from under the pointer.
      if (y>=view.top && y<=view.bottom && (drag.from===undefined||Math.abs(x-drag.x)>14)) {
        if (x>view.right-34 && x<=view.right) viewport.scrollLeft+=16;
        if (x<view.left+65 && x>=view.left) viewport.scrollLeft-=16;
      }
      highlight(locate(x,y));
    }
    function begin(source) {
      drag={...source,signature};armed=null;feedback="";
      track.classList.add("ke-dragging");describe();
    }
    function start(e) {
      const el = pick(e);
      if (!model.edit || !el || el.disabled || !el.draggable || !e.dataTransfer) { e.preventDefault(); return; }
      const origin=mouseStart?.el===el?mouseStart:{x:e.clientX,y:e.clientY};
      const source = {...dragSource(el,origin.y),x:origin.x};
      mouseStart=null;
      begin(source);
      e.dataTransfer.effectAllowed = source.gate ? "copy" : "move";
      e.dataTransfer.setData("text/plain", source.gate || model.ops[source.from].g);
    }
    function finish() {
      const touchDrag=drag?.touch;
      drag = null;
      highlight(null);
      track.classList.remove("ke-dragging");
      if(touchDrag)suppressClick=Date.now()+250;
      render(model);
    }
    function release() {
      const destination=hot,source=drag;
      const valid=source && destination?.valid && model.edit && source.signature===signature;
      finish();
      if(valid)place(destination,source);
      else if(destination?.reason)hint.textContent=destination.reason;
    }
    function touchStart(e) {
      const el=pick(e);
      if(!model.edit || !el?.draggable || el.disabled || pointer) return;
      if(e.pointerType==="mouse"){mouseStart={el,x:e.clientX,y:e.clientY};return;}
      pointer={id:e.pointerId,x:e.clientX,y:e.clientY,el,source:{...dragSource(el,e.clientY),x:e.clientX}};
      el.setPointerCapture?.(e.pointerId);
      el.addEventListener("pointermove",touchMove);
      el.addEventListener("pointerup",touchEnd);
      el.addEventListener("pointercancel",touchEnd);
      el.addEventListener("lostpointercapture",touchEnd);
    }
    function touchMove(e) {
      if(!pointer || e.pointerId!==pointer.id)return;
      if(!drag && Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)<7)return;
      if(!drag)begin({...pointer.source,touch:true});
      e.preventDefault();hover(e.clientX,e.clientY);
    }
    function touchEnd(e) {
      if(!pointer || e.pointerId!==pointer.id)return;
      const {el,id}=pointer;pointer=null;
      el.removeEventListener("pointermove",touchMove);el.removeEventListener("pointerup",touchEnd);
      el.removeEventListener("pointercancel",touchEnd);el.removeEventListener("lostpointercapture",touchEnd);
      if(el.hasPointerCapture?.(id))el.releasePointerCapture(id);
      if(drag){e.preventDefault();if(e.type==="pointerup")release();else finish();}
    }
    track.addEventListener("dragstart", start);
    track.addEventListener("dragend", finish);
    track.addEventListener("pointerdown",touchStart);
    track.addEventListener("dragover", e => {
      if (!drag || !model.edit) return;
      hover(e.clientX,e.clientY);
      if (!hot) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = !hot.valid?"none":drag.gate ? "copy" : "move";
    });
    track.addEventListener("dragleave", e => {
      if (!track.contains(e.relatedTarget)) highlight(null);
    });
    track.addEventListener("drop", e => {
      if (!drag) return;
      e.preventDefault();
      hover(e.clientX,e.clientY);release();
    });
    return render;
  }
  const api = {
    mount(options) {
      let render = instances.get(options.root);
      if (!render) instances.set(options.root, render = create(options.root));
      render(options);
    },
    // Shared with hosts so that their own move and label code agrees with the drawing.
    angleText, retarget, moveWires, symmetric, columns, packColumns, arrange, overlaps
  };
  if (typeof window !== "undefined") window.CircuitEditor = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
