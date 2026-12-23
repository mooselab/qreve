"use strict";

const OptimizerReadout = (() => {
  const times = " \u00d7 ", approx = " \u2248 ", square = "\u00b2";
  const sum = xs => xs.reduce((a,b) => a+b, 0);
  const displayBits = bits => bits.split("").reverse().join("");
  const fmt = x => Number.isFinite(x) ? String(Number(x.toPrecision(5))) : "n/a";
  const tie = Number.EPSILON * 2;
  const predictedClass = r => r.predicted ?? Number(r.score >= 0.5 - tie);
  function scoreText(r) {
    const {score} = r;
    if (score < 0.5 && predictedClass(r) && 0.5 - score <= tie) return "0.5";
    const text = fmt(score);
    return text === "0.5" ? String(score) : text;
  }
  // Only suppress squared round-off at orthogonal kernel inputs, not physical probabilities.
  const similarity = value => value < Number.EPSILON ** 2 ? 0 : value;
  const count = (k, word) => k + " " + word + (k === 1 ? "" : "s");
  const asSum = xs => xs.map((x,i) => (i ? (x < 0 ? " - " : " + ") : (x < 0 ? "-" : "")) + fmt(Math.abs(x))).join("");

  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function svg(tag, attrs, text) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    if (text != null) node.textContent = text;
    return node;
  }
  function ledger(title, headings, rows, cls = "") {
    const wrap = el("div", null, "or-scroll"), table = el("table", null, cls);
    wrap.tabIndex = 0;
    wrap.setAttribute("role", "region");
    wrap.setAttribute("aria-label", title);
    const head = el("thead"), line = el("tr"), body = el("tbody");
    for (const h of headings) {
      const c = el("th"); c.append(h); c.scope = "col"; line.append(c);
    }
    for (const row of rows) {
      const tr = el("tr");
      row.forEach((v,i) => {
        const c = el(i === 0 ? "th" : "td"); c.append(v);
        if (i === 0) c.scope = "row";
        tr.append(c);
      });
      body.append(tr);
    }
    head.append(line); table.append(el("caption",title),head,body); wrap.append(table);
    return wrap;
  }
  function result(parent, label, calculation) {
    const line = el("p", null, "or-result");
    line.append(el("strong",label),el("span",calculation));
    parent.append(line);
  }
  function note(parent, text) { parent.append(el("p",text,"or-note")); }
  const math=source=>QuantumMath.tex(source,source);
  const tex=text=>{
    const [mantissa,power]=text.split("e");
    return power===undefined?mantissa:mantissa+"\\times10^{"+Number(power)+"}";
  };
  const num=value=>tex(fmt(value));
  const exact=value=>tex(String(value));
  function equation(parent,source,label){
    const wrap=el("div",null,"qm-equation");wrap.append(QuantumMath.tex(source,label,true));parent.append(wrap);return wrap;
  }

  function weightPosition(edge, edges, positions, main = false) {
    const a = positions.get(Math.min(edge.u,edge.v)), b = positions.get(Math.max(edge.u,edge.v));
    // Use canonical endpoints so reordering or reversing edges does not move labels.
    const at = t => [a[0]*(1-t)+b[0]*t, a[1]*(1-t)+b[1]*t];
    const clearance = main ? 19 : 16;
    for (const t of main ? [0.5,0.36,0.64,0.22,0.78] : [0.5,1/3,2/9]) {
      const [x,y] = at(t);
      // The main graph places bit captions outside the ring of vertices.
      if (main && [...positions.values()].some(([cx,cy]) => Math.abs(x-cx)<30 && (Math.abs(y-cy-39)<20 || (cy<175 && Math.abs(y-cy+38)<20)))) continue;
      const crowded = edges.some(other => {
        if (other === edge) return false;
        const [x1,y1] = positions.get(other.u), [x2,y2] = positions.get(other.v);
        const dx = x2-x1, dy = y2-y1;
        // Perpendicular clearance for two digits, their outline and the other stroke.
        return Math.abs((x-x1)*dy-(y-y1)*dx) < clearance*Math.hypot(dx,dy);
      });
      if (!crowded) return [x,y];
    }
    return at(2/9);
  }

  // Bit positions are read from the model, not from the vertex layout or the example name.
  function drawing(instance, outcome) {
    const {family, bitOrder, vertices, weights, sets, penalty} = instance;
    const {bits} = outcome;
    if (!Array.isArray(bitOrder) || bitOrder.length !== bits.length || !/^[01]+$/.test(bits) ||
        new Set(bitOrder).size !== bits.length || !bitOrder.every(i => Number.isInteger(i) && i >= 0 && i < bits.length)) return;
    const bit = i => Number(bits[bitOrder.indexOf(i)]);
    const n = bits.length, ids = Array.from({length:n},(_,i) => i);
    const height = family === "maxcut" && n >= 5 ? 246 : 170;
    const diagram = svg("svg",{viewBox:`0 0 320 ${height}`,role:"img",class:"or-diagram"});
    const text = (x,y,t,cls) => diagram.append(svg("text",{x,y,class:cls,"text-anchor":"middle"},t));
    const node = (i,x,y) => {
      diagram.append(svg("circle",{cx:x,cy:y,r:19,class:bit(i) ? "or-one" : "or-zero"}));
      text(x,y+4,`q${i}:${bit(i)}`,bit(i) ? "or-onetext" : "or-zerotext");
    };
    let explanation;
    if (family === "partition") {
      if (weights?.length !== n || !weights.every(Number.isFinite)) return;
      const totals = [0,0];
      const headingY = 34, totalY = 146;
      for (const side of [0,1]) {
        const x = 8 + side*156, group = ids.filter(i => bit(i) === side);
        const rowStep = Math.min(18,(totalY-headingY)/(group.length+1));
        diagram.append(svg("rect",{x,y:10,width:148,height:150,rx:8,class:"or-tray"}));
        text(x+74,headingY,side ? "Right tray (1)" : "Left tray (0)","or-legend");
        totals[side] = sum(group.map(i => weights[i]));
        group.forEach((i,j) => text(x+74,headingY+rowStep*(j+1),`q${i}: ${fmt(weights[i])}`,"or-legend"));
        text(x+74,totalY,"Total: "+fmt(totals[side]),"or-legend");
      }
      explanation = `Squared load difference: (${fmt(totals[0])} - ${fmt(totals[1])})${square} = ${outcome.score}.`;
    } else {
      let edges, lit, graphIds, edgeList;
      if (family === "maxcut" || family === "vertex-cover") {
        if (!Array.isArray(vertices) || vertices.length !== n || !ids.every(i => vertices.includes(i)) ||
            !Array.isArray(instance.edges) || !instance.edges.every(e => e && ids.includes(e.u) &&
              ids.includes(e.v) && e.u !== e.v && Number.isFinite(e.weight))) return;
        graphIds = vertices; edges = instance.edges;
        lit = family === "maxcut" ? e => bit(e.u) !== bit(e.v) : e => !bit(e.u) && !bit(e.v);
        const marked = edges.filter(lit);
        if (family === "maxcut") {
          explanation = marked.length ? `Crossing weights: ${marked.map(e => fmt(e.weight)).join(" + ")} = ${outcome.score}.` :
            "No link crosses between 0 and 1. The cut has weight 0.";
        } else {
          // Each selected node adds its own monitor cost; a missing cost list means cost 1 per node.
          const costs = instance.costs ?? ids.map(() => 1);
          if (!Number.isFinite(penalty) || costs.length !== n || !costs.every(Number.isFinite)) return;
          const chosen = ids.filter(i => bit(i));
          explanation = `Monitor costs ${chosen.length ? chosen.map(i => fmt(costs[i])).join(" + ") : "0"}, plus penalty ${penalty}${times}${count(marked.length,"uncovered link")} = ${outcome.score}.`;
        }
        edgeList = edges.map(e => `q${e.u} to q${e.v} (weight ${fmt(e.weight)})`).join(", ");
      } else if (family === "set-packing") {
        if (sets?.length !== n || !sets.every(Array.isArray) || weights?.length !== n ||
            !weights.every(Number.isFinite) || !Number.isFinite(penalty)) return;
        graphIds = ids;
        edges = ids.flatMap(u => ids.slice(u+1).filter(v => sets[u].some(item => sets[v].includes(item))).map(v => ({u,v})));
        lit = e => bit(e.u) && bit(e.v);
        explanation = `Selected rewards ${fmt(sum(ids.map(i => bit(i)*weights[i])))} - ${penalty}${times}${count(edges.filter(lit).length,"conflict")} = ${outcome.score}. ` +
          ids.map(i => `q${i}: ${sets[i].join("+")} (${count(Number(fmt(weights[i])),"point")})`).join("; ") + ".";
        edgeList = edges.map(e => `q${e.u} conflicts with q${e.v}`).join(", ");
      } else return;
      const positions = new Map(graphIds.map((v,j) => {
        const a = 2*Math.PI*j/n - (n === 2 ? Math.PI : Math.PI/2);
        return [v,[160+117*Math.cos(a),height/2+(height/2-23)*Math.sin(a)]];
      }));
      for (const e of edges) {
        const [x1,y1] = positions.get(e.u), [x2,y2] = positions.get(e.v);
        diagram.append(svg("line",{x1,y1,x2,y2,class:lit(e) ? "or-marked" : "or-link"}));
      }
      if (family === "maxcut") {
        for (const edge of edges) {
          const [x,y] = weightPosition(edge,edges,positions);
          text(x,y+4,fmt(edge.weight),"or-weight");
        }
      }
      for (const v of graphIds) node(v,...positions.get(v));
      const meaning = {maxcut:"crossing links", "vertex-cover":"uncovered links", "set-packing":"conflicts between selected bookings"};
      explanation += " Solid lines mark "+meaning[family]+".";
      diagram.append(svg("desc",{},edgeList));
    }
    diagram.setAttribute("aria-label",`Assignment ${displayBits(bits)}. ${ids.map(i => `q${i} = ${bit(i)}`).join(", ")}. ${explanation}`);
    return [diagram,el("figcaption",explanation)];
  }

  function qaoa(parent,spec,row) {
    const bins = row.distribution;
    parent.append(el("p","Read each bit string left to right as q0, q1, and so on. One measurement gives one bit string and its score. The optimizer compares averages over the whole distribution. A better average does not guarantee a better score on the next shot."));
    if (!bins?.length) { note(parent,"No per-outcome probabilities were supplied for this iteration."); return; }
    const example = el("div",null,"or-work"), label = el("label","Inspect a bit string "), select = el("select");
    const figure = el("figure"), calc = el("p",null,"or-equation");
    for (const {bits} of bins) { const option=el("option",displayBits(bits));option.value=bits;select.append(option); }
    select.value = bins.reduce((a,b) => b.probability > a.probability ? b : a).bits;
    function inspect() {
      const b = bins.find(r => r.bits === select.value);
      const art = spec.instance && drawing(spec.instance,b);
      figure.replaceChildren(...(art || [])); figure.hidden = !art;
      calc.textContent = `P(${displayBits(b.bits)}) \u00d7 score(${displayBits(b.bits)}) = ${fmt(b.probability)}${times}${String(b.score)}${approx}${fmt(b.probability*b.score)}`;
    }
    select.addEventListener("change",inspect); label.append(select);
    example.append(label,figure,calc); parent.append(example); inspect();
    const feasibility = bins.some(b => b.feasible === false);
    // Decimal penalties can distinguish outcomes even when their Number scores coincide.
    const winners = feasibility && Array.isArray(spec.optima) ? new Set(spec.optima) : null;
    const values = bins.map(b => b.probability*b.score);
    parent.append(ledger("All measurement outcomes",
      ["Bits","Probability","Score","P \u00d7 score",...(feasibility ? ["Feasible?"] : []),...(winners ? ["Optimal?"] : [])],
      bins.map((b,i) => [displayBits(b.bits),fmt(b.probability),String(b.score),fmt(values[i]),
        ...(feasibility ? [b.feasible === true ? "Yes" : b.feasible === false ? "No" : "n/a"] : []),
        ...(winners ? [winners.has(b.bits) ? "Yes" : "No"] : [])])));
    const expression = values.length <= 8 ? asSum(values) : `sum of all ${values.length} contributions`;
    result(parent,"Expected score",`\u03a3 P(bits) \u00d7 score(bits) = ${expression}${approx}${fmt(sum(values))}`);
    if (feasibility) note(parent,"Infeasible outcomes still count, with their penalized score.");
    if (Array.isArray(spec.optima) && spec.optima.length) {
      const chance = sum(bins.filter(b => spec.optima.includes(b.bits)).map(b => b.probability));
      const percent = Number((100*chance).toPrecision(6));
      note(parent,`Chance of an optimal bit string on one shot: ${percent}%. This is the total probability of ${count(spec.optima.length,"optimal assignment")}, not the expected score.`);
    }
  }

  function vqe(parent,row) {
    parent.append(el("p","Prepare the trial state again for each measurement basis. After the basis change, read the qubits in Z. Count the 1 bits only on qubits in the term: even parity gives +1, odd parity gives -1."));
    const terms = row.terms;
    if (!terms?.length) { note(parent,"No term measurements were supplied for this iteration."); return; }
    parent.append(ledger("Term-by-term energy",["Term","Basis change before readout","Coefficient","Mean","Contribution"],
      terms.map(t => [t.pauli,t.basis,fmt(t.coefficient),fmt(t.expectation),fmt(t.contribution)]),"or-terms"));
    const t = terms[0];
    if (Math.abs(t.expectation) <= 1+1e-12) {
      const even = Math.min(1,Math.max(0,(1+t.expectation)/2));
      note(parent,`For ${t.pauli}, the mean is P(even) - P(odd)${approx}${fmt(even)} - ${fmt(1-even)}${approx}${fmt(t.expectation)}. Its energy contribution is ${fmt(t.coefficient)}${times}${fmt(t.expectation)}${approx}${fmt(t.contribution)}.`);
    }
    const values = terms.map(t => t.contribution);
    result(parent,"Energy",asSum(values)+approx+fmt(sum(values)));
  }

  function learning(parent,spec,row,isKernel,held=false) {
    const rows=held?row.validationPredictions:row.predictions,name=held?"Held-out":"Training";
    if(!rows?.length){note(parent,"No "+name.toLowerCase()+" examples were supplied.");return;}
    const raw=spec.inputDomain==="parcel-mass-kg",gram=held?spec.validationGram:spec.gram;
    const className=label=>raw?(label?"heavy (1)":"light (0)"):"class "+label;
    parent.dataset.mlReadout=held?"heldout":"training";parent.dataset.iteration=String(row.iteration);
    const work=el("div",null,"or-work"),pick=el("label",held?"Inspect a held-out forward pass ":"Inspect a training forward pass "),select=el("select"),calculation=el("div");
    select.dataset.mlExample=held?"heldout":"training";
    rows.forEach((r,i)=>{const option=el("option",(held?"H":"Ex")+(i+1)+": "+(raw?r.z:fmt(r.x))+(raw?" kg":" rad"));option.value=String(i);select.append(option);});
    pick.append(select);work.append(pick,calculation);parent.append(work);
    function forward(){
      const i=Number(select.value),r=rows[i],symbol=isKernel?"s":"p",id=(held?"H":"Ex")+(i+1);
      calculation.replaceChildren(el("h4",(isKernel?"Score":"Probability")+" for "+id));
      Object.assign(calculation.dataset,{forwardScore:String(r.score),forwardLoss:String((r.score-r.label)**2),encodedAngle:String(r.x),knownLabel:String(r.label)});
      if(raw)equation(calculation,String.raw`z=`+exact(r.z)+String.raw`\ \mathrm{kg}\;\longrightarrow\; x=\pi\frac{`+exact(r.z)+String.raw`}{10}\approx `+num(r.x)+String.raw`\ \mathrm{rad}`,"Measured mass encoded once with the fixed rule; numbers rounded for display.");
      if(isKernel){
        if(!gram?.[i]){note(calculation,"No overlap values were supplied.");return;}
        const ref=spec.dataset[0],overlap=gram[i][0];
        equation(calculation,String.raw`K(x,x_1)=\cos^2\!\left(\frac{`+num(r.x)+"-("+num(ref.x)+String.raw`)}{2}\right)\approx `+num(similarity(overlap)),"One fixed similarity to the first training input.");
        const products=gram[i].map((k,j)=>"("+num(row.params[j])+"\\times "+num(similarity(k))+")");
        const lines=[];
        for(let j=0;j<products.length;j+=2)lines.push((j?"&+":"&\\approx ")+products.slice(j,j+2).join("+"));
        equation(calculation,"\\begin{aligned}s(x)&=\\sum_{j=1}^{"+row.params.length+"}\\alpha_j K(x,x_j)\\\\"+
          lines.join("\\\\")+"\\\\&\\approx "+tex(scoreText(r))+"\\end{aligned}","Current classical weights times fixed similarities, rounded for display and added to give the score.");
        note(calculation,"The comparison references are training inputs, even for a held-out input. Only the classical weights learn. This score is not a probability.");
      }else{
        equation(calculation,String.raw`w_Y\approx `+num(row.params[0])+String.raw`,\quad w_X\approx `+num(row.params[1])+String.raw`\ \mathrm{rad}`,"The same two learned angles are used for every input.");
        equation(calculation,String.raw`p(x)=\frac{1-\cos(x+w_Y)\cos(w_X)}2\approx\frac{1-\cos(`+num(r.x)+"+("+num(row.params[0])+String.raw`))\cos(`+num(row.params[1])+String.raw`)}2\approx `+tex(scoreText(r)),"Numerical forward pass from the current circuit parameters, using exact noiseless probabilities.");
      }
      const predicted=predictedClass(r);
      note(calculation,"Prediction: "+className(predicted)+". Known label: "+className(r.label)+". "+(predicted===r.label?"Correct class at this iteration.":"Incorrect class at this iteration."));
      equation(calculation,"("+symbol+String.raw`(x)-y)^2\approx (`+tex(scoreText(r))+"-"+r.label+String.raw`)^2\approx `+num((r.score-r.label)**2),"Squared error for this example; use the continuous score, not the thresholded prediction.");
    }
    select.onchange=forward;forward();
    if(isKernel&&!held&&spec.gram){
      const details=el("details"),labels=spec.gram.map((_,i)=>"Ex"+(i+1));
      details.append(el("summary","Inspect all fixed training similarities"),ledger("Training Gram matrix: fixed overlaps",["Input",...labels],spec.gram.map((r,i)=>[labels[i],...r.map(k=>fmt(similarity(k)))])));
      parent.append(details);
    }
    const losses=rows.map(r=>(r.score-r.label)**2),table=ledger(name+" examples",[raw?"Parcel":"Input",...(raw?[math(String.raw`z\ (\mathrm{kg})`)]:[]),math(String.raw`x\ (\mathrm{rad})`),"Known label",math(isKernel?"s(x)":"p(x)"),"Predicted class",math(isKernel?"(s-y)^2":"(p-y)^2")],
      rows.map((r,i)=>[(held?"H":"Ex")+(i+1),...(raw?[String(r.z)]:[]),fmt(r.x),className(r.label),scoreText(r),className(predictedClass(r)),fmt(losses[i])]));
    table.querySelectorAll("tbody tr").forEach((tr,i)=>Object.assign(tr.dataset,{score:String(rows[i].score),loss:String(losses[i]),angle:String(rows[i].x),...(raw?{mass:String(rows[i].z)}:{})}));
    parent.append(table,el("h4",name+" mean loss"));
    equation(parent,"L_{\\mathrm{"+(held?"held":"train")+String.raw`}}\approx\frac{`+losses.map(num).join("+")+"}{"+rows.length+String.raw`}\approx `+num(sum(losses)/rows.length),"Mean of the squared errors, rounded for display.");
    result(parent,name+" accuracy",rows.filter(r=>predictedClass(r)===r.label).length+" / "+rows.length+" correct");
    note(parent,held?"Held-out labels only evaluate predictions. They cannot affect the trained parameters. Repeatedly tuning settings to this split would make it validation data, not an untouched final test.":"Only this training mean drives the gradient. A score at least 0.5 predicts "+className(1)+", including exact ties. Loss uses the score before thresholding; lower loss and higher accuracy are different checks.");
  }

  function render(root,{key,spec = {},row,heldoutRoot}) {
    const panel = el("section",null,"optimizer-readout"), titles = {
      qaoa:"From bit strings to expected score",vqe:"From measurements to energy",
      classifier:spec.inputDomain==="parcel-mass-kg"?"One parcel, then the whole training set":"One input, then the whole training set",kernel:"From fixed similarities to training loss"
    };
    panel.append(el("p","Measurement readout"+(Number.isInteger(row?.iteration) ? " / iteration "+row.iteration : ""),"or-kicker"),
      el("h3",titles[key] || "Measurement readout"));
    if (!row) note(panel,"No iteration is selected.");
    else if (key === "qaoa") qaoa(panel,spec,row);
    else if (key === "vqe") vqe(panel,row);
    else if (key === "classifier" || key === "kernel") {
      learning(panel,spec,row,key === "kernel");
      const held=el("section",null,"optimizer-readout");learning(held,spec,row,key==="kernel",true);
      if(heldoutRoot)heldoutRoot.replaceChildren(held);else panel.append(held);
    }
    root.replaceChildren(panel);
  }
  return {render, weightPosition};
})();
if (typeof module !== "undefined" && module.exports) module.exports = OptimizerReadout;
