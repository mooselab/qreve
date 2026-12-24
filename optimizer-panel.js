"use strict";
const OptimizationPanel = (() => {
  const limit = 40, mounted = new WeakMap();
  let noteCount = 0;
  const fmt = x => {
    if (!Number.isFinite(x)) return "n/a";
    if (x === 0) return "0";
    return Math.abs(x) < 0.0001 ? x.toExponential(3) : String(+x.toFixed(5));
  };
  const angleText = x => Math.abs(x) >= 1e5 ? String(x) : fmt(x);
  const count = (k, word) => k + " " + word + (k === 1 ? "" : "s");
  const labeledInputs=(points,mass)=>points.map(p=>(mass?p.z:p.x)+" "+p.label).join(", ");
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }
  function button(text, action) {
    const b = el("button", text);
    b.type = "button"; b.onclick = action;
    return b;
  }
  function field(parent, label, value, step) {
    const wrap = el("label", label), input = el("input");
    input.type = "number"; input.step = step; input.value = value; input.required = true;
    wrap.append(input); parent.append(wrap);
    return input;
  }
  function section(title) {
    const s = el("section"); s.append(el("h3", title)); return s;
  }
  function svg(tag, attrs, text) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function chart(rows, spec, selected, choose) {
    const graph = svg("svg", {viewBox:"0 0 500 170", role:"img",
      "aria-label":`${spec.objective} by iteration. Dashed line: ${spec.referenceLabel}, ${fmt(spec.reference)}. Exact values follow in the history table.`});
    const values = [spec.reference, ...rows.map(r => r.value)];
    const low = Math.min(...values), high = Math.max(...values);
    const pad = (high - low || Math.max(1, Math.abs(low))) * 0.12;
    const last = rows[rows.length - 1].iteration;
    const x = t => 78 + 402 * t / Math.max(last, 1);
    const y = v => 14 + 112 * (high + pad - v) / (high - low + 2 * pad);
    for (const tick of new Set([low, high])) {
      graph.append(svg("line", {x1:78,x2:480,y1:y(tick),y2:y(tick),class:"op-gridline"}),
        svg("text", {x:70,y:y(tick)+4,"text-anchor":"end"}, fmt(tick)));
    }
    graph.append(svg("line", {x1:78,x2:480,y1:130,y2:130,class:"op-axis"}),
      svg("line", {x1:78,x2:480,y1:y(spec.reference),y2:y(spec.reference),class:"op-reference"}));
    const points = rows.map(r => x(r.iteration) + "," + y(r.value));
    graph.append(svg("polyline", {points:points.join(" "),class:"op-line"}));
    graph.append(svg("line",{x1:x(selected),x2:x(selected),y1:14,y2:130,class:"hw-cursor"}));
    for (const r of rows) {
      const dot = svg("circle", {cx:x(r.iteration),cy:y(r.value),r:r.iteration===selected?5:3,class:r.iteration===selected?"op-point hw-selected":"op-point"});
      dot.append(svg("title", {}, `Iteration ${r.iteration}: ${fmt(r.value)}`)); graph.append(dot);
      const hit=svg("circle",{cx:x(r.iteration),cy:y(r.value),r:7,fill:"transparent",class:"hw-hit"}); hit.onclick=()=>choose(r.iteration);graph.append(hit);
    }
    for (const t of new Set([0, ...(last > 3 ? [Math.floor(last/2)] : []), last])) {
      graph.append(svg("text", {x:x(t),y:146,"text-anchor":"middle"}, t));
    }
    graph.append(svg("text", {x:278,y:165,"text-anchor":"middle"}, "Iteration"));
    return graph;
  }
  function cell(tr, type, content, scope) {
    const c = el(type);
    if (scope) c.scope = scope;
    c.append(content); tr.append(c); return c;
  }
function blockLab(host,c,row){
  const boundaries=[];
  c.annotations.forEach((a,i)=>{const prev=boundaries.at(-1);
    if(prev&&a.block===prev.name&&a.layer===prev.layer)prev.end=i+1;
    else boundaries.push({name:a.block,layer:a.layer,start:i,end:i+1});
  });
  const summary=el("summary","Follow the blocks: where does phase turn into probability?");
  const details=el("details",undefined,"hw-block-demo"),select=el("select"),label=el("label","Inspect a block "),body=el("div");
  for(const b of boundaries)select.add(new Option((b.layer?"Layer "+b.layer+" · ":"")+b.name+" · G"+String(b.start+1).padStart(2,"0")+"–G"+String(b.end).padStart(2,"0"),String(b.end)));
  select.selectedIndex=Math.min(1,boundaries.length-1);label.append(select);details.append(summary,label,body);host.replaceChildren(details);
  function compare(){
    const b=boundaries[select.selectedIndex],before=Ket.evolve(c.n,c.ops.slice(0,b.start)),after=Ket.evolve(c.n,c.ops.slice(0,b.end));
    // A complete cost block restores every basis label and changes only phases.
    // Use that invariant, not a tolerance that could erase a small mixer effect.
    const cost=b.name==="Cost",p=Ket.probabilities(before),q=cost?p:Ket.probabilities(after);
    const delta=p.reduce((s,x,i)=>s+Math.abs(q[i]-x)/2,0);
    const score=probs=>row.distribution.reduce((s,r)=>s+probs[parseInt(r.bits,2)]*r.score,0);
    const intro=el("p",cost?"The cost block writes relative phase. Its complete parity gadgets uncompute their work: the probabilities at its two boundaries agree.":
      b.name.toLowerCase().includes("mix")?"The mixer rotates every wire about X. Previously accumulated phases can now reinforce or cancel amplitudes.":"Hadamards prepare an equal superposition of the candidate assignments.");
    const count=1<<c.n,choices=Array.from({length:count},(_,i)=>i);
    const spin=(v,i)=>signedMath([[Number(fmt(v[2*i])),""],[Number(fmt(v[2*i+1])),"\\mathrm{i}"]]);
    const selectState=el("select");for(const j of choices)selectState.add(new Option(Ket.display.bits(j,c.n),j));
    const read=el("div"),pick=el("label","Basis state ");pick.append(selectState);
    function update(){const j=+selectState.value;read.replaceChildren(
      mathFormula(String.raw`a_{\mathrm{before}}\approx ${spin(before,j)}\;\longrightarrow\;a_{\mathrm{after}}\approx ${spin(after,j)}`,"Rounded amplitudes before and after the selected block."),
      mathFormula(String.raw`p_{\mathrm{before}}\approx ${mathNumber(Number(fmt(p[j])))}\;\longrightarrow\;p_{\mathrm{after}}\approx ${mathNumber(Number(fmt(q[j])))}`,"Rounded probabilities before and after the selected block."));}
    selectState.onchange=update;update();
    body.replaceChildren(intro,el("p","Expected score: "+fmt(score(p))+" → "+fmt(score(q))+" · Distribution change (total variation): "+fmt(delta)),pick,read,el("small","Premeasurement amplitudes, q0 first from the left. Amplitudes and probabilities are rounded for display. A common phase is not observable."));
  }
  select.onchange=compare;details.ontoggle=()=>{if(details.open)compare()};
}
function maxQaoaLayers(){return typeof QaoaModel!=="undefined"&&QaoaModel.maxLayers||4}
function labelSelect(label, items){
  const wrap=el("label",label), select=el("select");
  for(const item of items)select.add(new Option(item.title,item.id));
  wrap.append(select);return {wrap,select};
}
function tableInto(host,headers,values,attr){
  const t=el("table");if(attr)t.setAttribute(attr,"");const head=el("thead"),hr=el("tr");
  headers.forEach(v=>cell(hr,"th",v,"col"));head.append(hr);
  const body=el("tbody");values.forEach(row=>{const tr=el("tr");row.forEach((v,i)=>cell(tr,i?"td":"th",v instanceof Node?v:String(v),i?undefined:"row"));body.append(tr)});
  t.append(head,body);const wrap=el("div",undefined,"op-scroll");wrap.append(t);host.append(wrap);
}
const methods={
  qaoa:"QAOA searches for good bit strings by alternating a problem-specific phase (the problem Hamiltonian) with a mixer. You define the scoring rule, not the winning measurement. Its circuits are short, which is why it suits today's noisy (NISQ) devices.",
  vqe:"VQE looks for a quantum state with the lowest possible energy. The circuit prepares a state, we calculate its average energy, and a classical optimizer chooses new angles to try. We repeat this process to find a lower-energy state that the circuit can prepare.",
  classifier:"A variational classifier (a small quantum neural network) maps a feature to a quantum state by angle encoding and learns shared gate angles from labeled examples. Its output probability is a class score.",
  kernel:"A quantum kernel measures how similar two encoded inputs are. A classical learner fits weights on those overlaps; fitting weights never changes the feature circuit. Kernel methods often pass this matrix to a support vector machine, a standard classical classifier; a least-squares fit stands in for it here."
};
function mathFormula(source,label){
  const wrap=el("div",undefined,"qm-equation");wrap.append(QuantumMath.tex(source,label,true));return wrap;
}
const inlineMath=source=>QuantumMath.tex(source,source);
const mlParameter=(key,i)=>key==="kernel"?"\\alpha_{"+(i+1)+"}":i===0?"w_Y":"w_X";
function mlTeaching(key,spec,editor){
  const raw=spec.inputDomain==="parcel-mass-kg",kernel=key==="kernel";
  const problem=section(raw?"1. Problem: predict a parcel's class":"1. Problem: predict a saved input's class");problem.dataset.mlStage="problem";
  problem.append(el("p",raw?"A scale gives a parcel's mass. Can a model predict its known class: light (0) or heavy (1)?":"This saved dataset contains encoded angles in radians, not measured masses. Its supplied binary labels are preserved."),
    el("p",raw?"These are deliberately simple, known toy labels: below 5 kg is light; 5 kg or more is heavy. We could apply that rule directly. Here we hide the rule from the optimizer to see how learning from examples works.":"We train on the supplied labels and check different, held-out inputs. No mass conversion is applied to saved angle data."),
    el("p","The starting parameters are guesses. Training adjusts them to reduce errors on labeled examples, then we check whether the same learned parameters predict unseen examples. This tiny exercise demonstrates the workflow, not a quantum advantage."));
  const data=section("2. Data and fixed encoding");data.dataset.mlStage="data";
  data.append(el("p",raw?"Enter classical measurements in kilograms, never degrees. The fixed 0-10 kg range is chosen before training; it is not recomputed from either split.":"Compatibility mode: the engine receives the saved angles directly in radians. Restore the textbook instance to use raw parcel masses."));
  if(raw)data.append(mathFormula(String.raw`z\in[0,10]\ \mathrm{kg},\qquad x=\theta(z)=\pi\frac{z}{10}\ \mathrm{rad}`,"Encode mass once: theta(z) = pi times z divided by 10 radians."));
  data.append(editor);
  tableInto(data,[raw?"Split / parcel":"Split / input",...(raw?[inlineMath(String.raw`z\ (\mathrm{kg})`)]:[]),inlineMath(String.raw`x\ (\mathrm{rad})`),"Known label"],
    [["Training",spec.dataset],["Held-out",spec.validationDataset]].flatMap(([split,rows])=>rows.map((r,i)=>[split+" "+(i+1),...(raw?[String(r.z)]:[]),fmt(r.x),raw?r.label+" / "+(r.label?"heavy":"light"):"class "+r.label])) ,"data-ml-dataset");
  data.append(el("p","Labels are supplied answers, not generated by a quantum measurement. Only training labels enter the optimizer. Held-out labels are reserved for checking predictions."));
  const method=section("3. Method: "+(kernel?"fixed overlaps, classical weights":"fixed encoder, shared trainable gates"));method.dataset.mlStage="method";
  method.append(mathFormula(String.raw`|\phi(x)\rangle=R_Y(x)|0\rangle`,"The fixed encoder prepares a quantum state from the encoded angle."));
  if(kernel){
    method.append(mathFormula(String.raw`K(x,x_j)=|\langle\phi(x_j)|\phi(x)\rangle|^2`,"A fixed overlap circuit measures similarity to training input j."),
      mathFormula(String.raw`K(x,x_j)=\cos^2\!\left(\frac{x-x_j}{2}\right)`,"For this one-qubit encoder, similarity is cosine squared of half the encoded-angle difference."),
      mathFormula(String.raw`s(x)=\sum_{j=1}^{N}\alpha_j K(x,x_j)`,"The score is a weighted sum of similarities to training inputs."),
      el("p","The quantum circuit computes similarities. The classical learner changes one weight per training input, not any circuit angle. There is no fitted intercept. A score can fall below 0 or above 1: it is not a probability."));
  }else{
    const bridge=el("p","The previous prediction lesson used one shared Y-rotation weight. Here we add a shared X rotation and learn two weights; setting ");
    bridge.append(inlineMath("w_X=0")," recovers that earlier model.");if(raw)method.append(bridge);
    method.append(mathFormula(String.raw`U(\mathbf w)=R_X(w_X)R_Y(w_Y)`,"The trainable part applies the shared Y rotation, then the shared X rotation."),
      mathFormula(String.raw`\begin{aligned}|\psi(x;\mathbf w)\rangle&=U(\mathbf w)|\phi(x)\rangle\\p(x;\mathbf w)&=P(1\mid x,\mathbf w)\end{aligned}`,"Apply the trainable circuit to the encoded state. The probability of measuring 1 is the model's class-1 score."),
      mathFormula(String.raw`p(x;\mathbf w)=\frac{1-\cos(x+w_Y)\cos(w_X)}{2}`,"The exact probability for this two-rotation model."),
      el("p","Every input uses the same two trainable angles. The first rotation depends only on the input and never learns. The probability of measuring 1 is used as the "+(raw?"heavy-class":"class-1")+" score, not a guarantee of the true class; one sampled bit is not the whole prediction."));
  }
  method.append(mathFormula(kernel?String.raw`\widehat y(x)=\mathbf1[s(x)\ge 0.5]`:String.raw`\widehat y(x)=\mathbf1[p(x;\mathbf w)\ge 0.5]`,raw?"At least 0.5 predicts heavy (1); below 0.5 predicts light (0).":"At least 0.5 predicts class 1; below 0.5 predicts class 0."),
    mathFormula(String.raw`L=\frac1N\sum_{i=1}^{N}(f(x_i)-y_i)^2`,"Mean squared training error, using the score rather than the thresholded class."),
    el("p",kernel?"Here the model output is the weighted score. Only the classical weights update; all overlaps stay fixed.":"Here the model output is the probability of measuring 1, so the mean squared error L is the binary Brier loss. Only the two shared gate angles update; inputs, labels and encoding stay fixed."));
  const glossary=el("p");glossary.append(inlineMath("N")," is the number of training examples; ",inlineMath("y_i")," is a supplied label, and ",inlineMath(kernel?"f(x)=s(x)":String.raw`f(x)=p(x;\mathbf w)`)," is the continuous model output used in the loss.");method.append(glossary);
  return {problem,data,method};
}
function mathNumber(value){
  const [mantissa,exponent]=String(value).split("e");
  return exponent===undefined?mantissa:mantissa+"\\times 10^{"+Number(exponent)+"}";
}
function signedMath(terms){
  let source="";
  for(const [coefficient,operator] of terms){
    if(coefficient===0)continue;
    const magnitude=Math.abs(coefficient);
    source+=(source?(coefficient<0?" - ":" + "):(coefficient<0?"-":""))+
      (operator&&magnitude===1?"":mathNumber(magnitude)+(operator?"\\,":""))+operator;
  }
  return source||"0";
}
const indexed=(symbol,i)=>symbol+"_{"+i+"}";
function pauliMath(pauli){
  return [...pauli].flatMap((axis,i)=>axis==="I"?[]:[indexed(axis,pauli.length-1-i)]).join(" ")||"I";
}
function instanceMath(key,spec){
  if(key==="vqe")return {
    hamiltonian:"H = "+signedMath(spec.hamiltonian.terms.map(([pauli,c])=>[c,pauliMath(pauli)])),
    energy:String.raw`E(\boldsymbol\theta) = `+signedMath(spec.hamiltonian.terms.map(([pauli,c])=>[c,pauliMath(pauli)==="I"?"":String.raw`\langle `+pauliMath(pauli)+String.raw`\rangle_{\boldsymbol\theta}`]))
  };
  const p=spec.instance,x=i=>indexed("x",i),linear=Array(p.n).fill(0),pairs=[];
  let constant=0,objective,note;
  // Build display-only polynomials from the live problem inputs, never the prose equations.
  if(p.family==="maxcut"){
    objective=signedMath(p.edges.map(({u,v,weight})=>[weight,"\\mathbf{1}\\!\\left["+x(u)+"\\ne "+x(v)+"\\right]"]));
    for(const {u,v,weight} of p.edges){linear[u]+=weight;linear[v]+=weight;pairs.push([u,v,-2*weight]);}
    note="The indicator is 1 when the endpoint bits differ and 0 otherwise. Each crossing edge contributes its weight once.";
  }else if(p.family==="vertex-cover"){
    const costs=p.costs||Array(p.n).fill(1);
    objective=signedMath([...costs.map((c,i)=>[c,x(i)]),...p.edges.map(({u,v})=>[p.penalty,"(1-"+x(u)+")(1-"+x(v)+")"])]);
    costs.forEach((c,i)=>{linear[i]=c;});constant=p.penalty*p.edges.length;
    for(const {u,v} of p.edges){linear[u]-=p.penalty;linear[v]-=p.penalty;pairs.push([u,v,p.penalty]);}
    note="Each uncovered edge adds the stated penalty: its two factors are both 1 only when neither endpoint is selected. A feasible cover leaves no edge uncovered.";
  }else if(p.family==="partition"){
    const total=p.weights.reduce((sum,w)=>sum+w,0);
    objective="\\left("+signedMath(p.weights.map((w,i)=>[w,"(1-2"+x(i)+")"]))+"\\right)^2";
    constant=total**2;
    p.weights.forEach((w,i)=>{linear[i]=4*w*(w-total);for(let j=i+1;j<p.n;j++)pairs.push([i,j,8*w*p.weights[j]]);});
    note="A bit of 0 contributes its load to the left group; a bit of 1 contributes it to the right group. Square the difference of the two totals.";
  }else{
    const conflicts=p.sets.flatMap((set,i)=>p.sets.slice(i+1).flatMap((other,j)=>set.some(resource=>other.includes(resource))?[[i,i+1+j]]:[]));
    objective=signedMath([...p.weights.map((w,i)=>[w,x(i)]),...conflicts.map(([i,j])=>[-p.penalty,x(i)+x(j)])]);
    p.weights.forEach((w,i)=>{linear[i]=w;});conflicts.forEach(([i,j])=>pairs.push([i,j,-p.penalty]));
    note="Selecting a booking earns its reward. Each accepted conflicting pair incurs one penalty, even when it shares multiple resources. A feasible selection contains no conflicting pair.";
  }
  const qubo=signedMath([[constant,""],...linear.map((c,i)=>[c,x(i)]),...pairs.map(([i,j,c])=>[c,x(i)+x(j)])]);
  const fields=linear.map(c=>-c/2),couplings=[];
  let offset=constant+linear.reduce((sum,c)=>sum+c/2,0);
  for(const [i,j,c] of pairs){const coupling=c/4;offset+=coupling;fields[i]-=coupling;fields[j]-=coupling;couplings.push([coupling,indexed("Z",i)+" "+indexed("Z",j)]);}
  return {objective:"C(x) = "+objective,qubo:"C(x) = "+qubo,note,
    hamiltonian:"H_C = "+signedMath([[offset,"I"],...fields.map((c,i)=>[c,indexed("Z",i)]),...couplings])};
}
function currentFormula(formulas,kind){
  const wrap=mathFormula(formulas[kind],"Current instance "+kind+": "+formulas[kind]);wrap.dataset.currentFormula=kind;return wrap;
}
function ansatzIntroduction(){
  const card=section("First: what is an ansatz?");card.dataset.ansatzIntro="";
  card.append(el("p","An ansatz is a fixed circuit structure with adjustable angles. It defines a family of candidate states, not the answer."),
    mathFormula(String.raw`|\psi(\boldsymbol\theta)\rangle=U(\boldsymbol\theta)|0\cdots0\rangle`,"The candidate state is U(theta) applied to the all-zero state."));
  const steps=el("ol",undefined,"hw-chain");
  for(const [title,text] of [
    ["Choose the structure","Choose gates, wires and layers. Entangling gates such as CX allow correlations that separate one-qubit rotations cannot create."],
    ["Try an angle","The one-qubit example below always uses one RY gate. Moving theta changes its state, not its structure."],
    ["Optimize the angles","VQE evaluates energy and updates angles within this family. Choosing a different structure is a separate decision; the family may not contain the ground state."]
  ]){const li=el("li");li.append(el("span",title,"hw-chain-label"),el("p",text));steps.append(li);}
  const formula=mathFormula(String.raw`R_Y(\theta)|0\rangle=\cos(\theta/2)|0\rangle+\sin(\theta/2)|1\rangle`,"RY(theta)|0> = cos(theta/2)|0> + sin(theta/2)|1>");
  const label=el("label","Example angle theta (degrees) "),angle=el("input"),value=el("output"),diagram=el("div"),readout=el("p",undefined,"hw-intro");
  angle.type="range";angle.min="0";angle.max="360";angle.step="1";angle.value="60";angle.dataset.ansatzAngle="";
  diagram.dataset.ansatzCircuit="";diagram.style.backgroundColor="var(--qreve-board, var(--navy))";readout.dataset.ansatzReadout="";readout.setAttribute("aria-live","polite");label.append(angle,value);
  // This isolated example uses the real circuit engine, never the optimizer's mutable training state.
  function draw(step=1){
    const theta=Number(angle.value)*Math.PI/180,ops=[{g:"ry",q:[0],a:theta}],state=Ket.evolve(1,ops.slice(0,step)),probabilities=Ket.probabilities(state);
    value.textContent=angle.value+" degrees = "+fmt(theta)+" rad";
    CircuitEditor.mount({root:diagram,palette:null,n:1,ops,step,edit:false,onStep:draw});
    Object.assign(readout.dataset,{theta:String(theta),amplitude0:String(state[0]),amplitude1:String(state[2]),probability0:String(probabilities[0]),probability1:String(probabilities[1])});
    readout.textContent=(step?"After RY":"Before RY")+": amplitudes (|0⟩, |1⟩) = ("+fmt(state[0])+", "+fmt(state[2])+"); P(0) = "+fmt(probabilities[0])+", P(1) = "+fmt(probabilities[1])+". Exact ideal values, not shots.";
  }
  angle.oninput=()=>draw();draw();
  const figure=el("figure",undefined,"oc-view");figure.append(el("figcaption","One RY gate, adjustable angle","oc-head"),label,diagram,readout);
  card.append(steps,formula,figure,el("small","This example slider does not change the experiment or its iterations below."));return card;
}
const decisionMeaning={
  maxcut:"Each bit chooses a cut side: 0 or 1. An edge scores its weight when its endpoint bits differ.",
  "vertex-cover":"Each bit chooses a monitor: 1 selects that vertex, 0 leaves it unselected. Every edge needs at least one selected endpoint.",
  partition:"Each bit assigns a load: 0 to the left group, 1 to the right group. Compare the two groups' total weights.",
  "set-packing":"Each bit chooses a booking: 1 accepts it, 0 rejects it. Accepted bookings must not share a resource."
};
function problemIntroduction(key,spec,config){
  const n=spec.hamiltonian?.n;
  const title=key!=="vqe"?"What problem are we solving?":n===1?"Which spin state has the lowest energy?":
    n===2?"Which state gives the two spins the lowest energy?":"Which state gives these "+n+" spins the lowest energy?";
  const box=section(title);box.dataset.problemIntro=key;
  if(key==="vqe"){
    const model=config.modelSettings?.model,angles=spec.parameters.length===1?"one angle":spec.parameters.length===2?"two angles":spec.parameters.length+" angles";
    const context=model==="ising"?"In this Ising model, you set the magnetic field along X and Z."+(n>1?" You also choose how strongly neighboring spins interact along Z.":" With one spin, there is no interaction with a neighbor."):
      model==="heisenberg"?"In this Heisenberg model, you set the magnetic field along X and Z."+(n>1?" Neighboring spins can interact in all three directions: X, Y and Z. You choose the interaction strength.":" With one spin, there is no interaction with a neighbor."):
      config.hamiltonian?"Your Pauli terms define how we calculate the energy of "+(n===1?"the spin":"these "+n+" spins")+". Each coefficient sets how much its term contributes. Changing these coefficients changes the problem we are trying to solve.":
      config.example==="spin-pair"?"The two spins interact, and each feels a different magnetic field. In this example, their lowest-energy state is entangled. To prepare it, the circuit needs a gate that can entangle the spins; rotating each spin separately is not enough.":
      "We have one spin in a magnetic field with components along X and Z. The circuit lets us change the state of the spin.";
    const fixed=config.hamiltonian&&!model?"The energy formula and its coefficients stay fixed during the search.":
      n===1?"The magnetic field stays fixed during the search.":"The magnetic fields and the interaction stay fixed during the search.";
    box.append(el("p",context),
      el("p",fixed+" VQE adjusts "+angles+" in the circuit and compares the average energy at each setting. A single measured 0 or 1 is not enough to tell us that energy."),
      el("p","On quantum hardware, we prepare and measure the state many times to estimate its average energy. This page instead calculates that average directly from the ideal simulator, without sampling shots during optimization."),
      el("p","The state with the lowest possible energy is called the ground state. VQE searches for the lowest energy this circuit can reach. If the circuit cannot prepare the ground state, even the best choice of angles will give a higher energy."));
    if(n>1){
      const labels=el("p");labels.append(el("em","Reading the labels: "),"Read each Pauli label from left to right as ");
      for(let q=n-1;q>=0;q--)labels.append(q<n-1?", ":"",inlineMath("q_{"+q+"}"));
      labels.append(". For example, ",inlineMath("Z"+"I".repeat(n-1))," applies ",inlineMath("Z")," to ",inlineMath("q_{"+(n-1)+"}")," and leaves "+(n===2?"the other spin":"the other spins")+" unchanged.");box.append(labels);
    }
  }else{
    box.append(el("p",spec.problem));
    const family=spec.instance.family,solution={
      maxcut:"A solution assigns every vertex a side; the best solution maximizes the total weight of crossing edges.",
      "vertex-cover":"A valid solution covers every edge. We seek the smallest selected-node cost; training minimizes cost plus uncovered-edge penalties, so an inadequate penalty can favor an invalid assignment.",
      partition:"A solution assigns every load to a group. We minimize the squared difference of group totals; zero is a perfect balance, but may be impossible.",
      "set-packing":"A valid solution accepts only nonconflicting bookings. We maximize rewards minus conflict penalties; an inadequate penalty can favor an invalid assignment."
    }[family];
    box.append(el("p",decisionMeaning[family]),el("p",solution),
      el("p",count(spec.instance.n,"binary decision variable")+(spec.instance.n===1?" becomes ":" become ")+count(spec.instance.n,"qubit")+". Gamma and beta are trainable circuit angles, not those decisions: they change the probabilities of sampling assignments. Depth p counts cost + mixer pairs, not qubits."));
  }
  return box;
}
function objectiveOverview(key,spec,formulas){
  const box=section("General objective, then this instance");box.dataset.generalObjective=key;
  if(key==="vqe"){
    box.append(mathFormula(String.raw`H=\sum_j c_jP_j,\qquad E(\boldsymbol\theta)=\sum_j c_j\langle\psi(\boldsymbol\theta)|P_j|\psi(\boldsymbol\theta)\rangle`,"Energy is the sum of each Pauli expectation times its Hamiltonian coefficient."),
      mathFormula(String.raw`\min_{\boldsymbol\theta} E(\boldsymbol\theta)`,"Minimize this energy over the trainable circuit angles."),
      el("p","Each P is a Pauli term and c is its coefficient. Prepare the trial state again for the required measurement bases, weight the term means, then add."));
  }else{
    const family=spec.instance.family,formulas={
      maxcut:String.raw`C(x)=\sum_{(i,j)\in E}w_{ij}\frac{1-z_iz_j}{2},\qquad z_i=1-2x_i`,
      "vertex-cover":String.raw`C(x)=\sum_i c_ix_i+\lambda\sum_{(i,j)\in E}(1-x_i)(1-x_j)`,
      partition:String.raw`C(x)=\left[\sum_i w_i(1-2x_i)\right]^2`,
      "set-packing":String.raw`C(x)=\sum_i r_ix_i-\lambda\sum_{(i,j)\in\mathcal F}x_ix_j`
    };
    box.dataset.problemFamily=family;
    box.append(mathFormula(formulas[family],"General "+family+" objective."),
      mathFormula((spec.direction==="min"?"\\min":"\\max")+String.raw`_{x\in\{0,1\}^n} C(x)`,(spec.direction==="min"?"Minimize":"Maximize")+" this objective over all binary assignments."),
      el("p",family==="maxcut"?"E is the edge set, w is an edge weight, and z is the +1/-1 value corresponding to bit x.":
      family==="vertex-cover"?"c is a monitor cost and lambda is the penalty for each uncovered edge.":family==="partition"?"w is a load weight; 1 - 2x chooses its positive or negative contribution to the balance.":"r is a booking reward, F contains conflicting pairs (each counted once), and lambda penalizes each accepted conflicting pair."));
    if(family==="maxcut")box.append(mathFormula(String.raw`H_C=\sum_{(i,j)\in E}w_{ij}\frac{I-Z_iZ_j}{2}`,"MaxCut Hamiltonian: each weighted edge contributes (I - ZiZj)/2."));
    else box.append(el("h4","General QUBO mapping"),mathFormula(String.raw`C(x)=c_0+\sum_i a_ix_i+\sum_{i<j}b_{ij}x_ix_j,\qquad x_i\mapsto\frac{I-Z_i}{2}`,"General QUBO: constant plus linear terms plus pairs counted once; map xi to (I - Zi)/2."),
      mathFormula(String.raw`H_C=c_I I+\sum_i h_iZ_i+\sum_{i<j}J_{ij}Z_iZ_j,\quad J_{ij}=b_{ij}/4`,"The mapped Hamiltonian has an identity offset, local Z fields and ZZ couplings; J equals b/4."),
      mathFormula(String.raw`h_i=-\frac{a_i}{2}-\frac14\left(\sum_{j<i}b_{ji}+\sum_{j>i}b_{ij}\right),\qquad c_I=c_0+\frac12\sum_i a_i+\frac14\sum_{i<j}b_{ij}`,"Local fields include every pair incident on the site; the identity offset includes the constant, linear and pair contributions."));
    box.append(mathFormula(String.raw`\langle C\rangle_{\boldsymbol\theta}=\sum_x p_{\boldsymbol\theta}(x)C(x),\qquad p_{\boldsymbol\theta}(x)=|\langle x|\psi(\boldsymbol\theta)\rangle|^2`,"Expected objective is the sum of each assignment's Born probability times its score."),
      el("p","The optimizer "+(spec.direction==="min"?"minimizes":"maximizes")+" this mean. A probability is the Born chance of sampling an assignment, not its score, quality, or probability of being correct."));
  }
  box.append(el("h4","Substitute the current problem inputs"));
  if(key==="qaoa"){
    box.append(currentFormula(formulas,"objective"),el("p",formulas.note));
    if(spec.instance.family!=="maxcut")box.append(el("h4","Expanded binary objective"),currentFormula(formulas,"qubo"),el("p","Each pair is counted once. Replace each binary variable by half the identity minus half its Z operator to obtain the cost Hamiltonian below."));
    box.append(currentFormula(formulas,"hamiltonian"));
  }else box.append(currentFormula(formulas,"hamiltonian"),el("p","Operator subscripts identify the circuit wires; identity factors on other wires are omitted. In the input Pauli strings, the rightmost letter acts on q0. Displayed measurement bitstrings read q0, q1, ... from left to right."));
  return box;
}
function vqeStructureSummary(spec,config){
  const box=el("section");box.dataset.vqeStructureSummary="";
  box.append(el("h3","How the trial state is prepared"));
  const layered=config.ansatz==="layered"||!!config.hamiltonian,n=spec.hamiltonian.n;
  const cards=el("div",undefined,"vqe-circuit-summary");
  for(const [title,value,explanation] of [
    ["Problem size",count(n,"qubit"),"One qubit represents each spin. This is not the number of layers."],
    ["Circuit structure",layered?count(config.layers,"total layer"):"Basic example circuit",layered?"Every evaluation runs all these layers in order.":"Use the example's gate sequence, without repeating a layer pattern."],
    ["Adjustable parameters",count(spec.parameters.length,"angle"),"The optimizer changes these numbers, not the number of gates."]
  ]){const card=el("div",undefined,"vqe-summary-card");card.append(el("h4",title),el("strong",value),el("p",explanation));cards.append(card);}
  box.append(cards,el("p",layered?(n===1?"Here one layer is one rotation on the same qubit: layer 1 is RY, layer 2 is RZ, layer 3 is RY, and layer 4 is RZ. Each has its own angle.":"Here one layer applies an RY rotation to every qubit, followed by CX gates between neighboring qubits. Repeating this pattern adds a new set of angles; the CX gates have no adjustable angle."):
    n===1?"The basic circuit contains one RY gate with one adjustable angle. It is already the complete state-preparation circuit.":"The basic circuit applies RY on q0, then CX from q0 to q1, then RY on q1. Its two rotation angles are adjustable; it is one complete example circuit, not two repeated layers."));
  return box;
}
function layerDerivation(key,spec,onAssembled){
  const panel=section(key==="qaoa"?"Why these gates? Build one cost and mixer layer":"Inspect the state-preparation layers");panel.dataset.layerDerivation=key;
  const explanation=key==="qaoa"?QaoaLayerExplanation.create({spec}):null;
  if(explanation)panel.append(explanation.panel);
  else panel.append(el("p","The state-preparation circuit is shown above. Here you can look at one part of it in detail. Selecting a layer changes only this preview: it does not add gates, change the total number of layers, or run an optimization step. Basis changes and measurement belong to the complete measurement circuits, not to these ansatz layers."));
  const picker=labelSelect(key==="vqe"?"Preview a layer (view only)":"Inspect the current layer",[]),status=el("p",undefined,"hw-intro"),table=el("div"),diagram=el("div"),gateDetail=el("p",undefined,"hw-intro"),assembly=el("p",undefined,"hw-worked");
  picker.select.dataset.derivedLayer="";diagram.dataset.derivedCircuit="";diagram.style.backgroundColor="var(--qreve-board, var(--navy))";status.dataset.derivedContext="";assembly.dataset.layerAssembly="";
  const layerMap=el("div",undefined,"vqe-layer-map");layerMap.dataset.vqeLayerMap="";
  const figure=el("figure",undefined,"oc-view");figure.append(el("figcaption",key==="qaoa"?"Current layer: Cost first, then Mixer":"Detail view; not a separate circuit","oc-head"),picker.wrap,status,diagram,gateDetail);
  const assembled=button("View the assembled full circuit",onAssembled);assembled.dataset.showAssembledCircuit="";
  if(key==="vqe")panel.append(layerMap);
  panel.append(table,figure,assembly,assembled);
  let current;
  function show(program,row){
    current={program,row};
    const layers=[...new Set(program.annotations.map(a=>a.layer).filter(l=>l>0))],old=picker.select.value;
    const basic=key==="vqe"&&spec.config.ansatz!=="layered";
    picker.select.replaceChildren(...layers.map(l=>new Option(basic?"Basic circuit (all gates)":"Layer "+l,l)));picker.select.value=layers.includes(+old)?old:String(layers[0]);
    picker.select.disabled=key==="vqe"&&layers.length===1;
    const layer=+picker.select.value,entries=program.ops.flatMap((op,i)=>program.annotations[i].layer===layer?[{op,a:program.annotations[i],i}]:[]);
    explanation?.show({program,row,layer});
    status.replaceChildren(key==="vqe"?"Iteration "+row.iteration+". "+(basic?"Previewing the whole basic circuit":"Previewing layer "+layer+" of "+layers.length+" total layers")+" on "+count(program.n,"qubit")+". ":"Iteration "+row.iteration+", layer "+layer+" of "+layers.length+" on "+count(program.n,"qubit")+". ");
    const angleMath=x=>mathNumber(Number(angleText(x)));
    const showAngle=x=>(Number(angleText(x))===x?"=":"\\approx ")+angleMath(x);
    if(key==="qaoa")status.append(inlineMath("\\gamma_{"+layer+"}"+showAngle(row.params[2*(layer-1)])+",\\quad\\beta_{"+layer+"}"+showAngle(row.params[2*(layer-1)+1])+String.raw`\ \mathrm{rad}`),". ");
    status.append(key==="vqe"?(basic?"No repeated layers have been selected.":"In the full circuit, this layer receives the state produced by the preceding layers; it does not start again from zero."):"This is a slice of the full circuit, not a fresh zero-state preparation.");
    if(key==="vqe"){
      layerMap.replaceChildren(...layers.map(l=>{
        const part=program.ops.flatMap((op,i)=>program.annotations[i].layer===l?[{op,a:program.annotations[i]}]:[]);
        const tile=button("",()=>{picker.select.value=String(l);show(program,row)});
        tile.setAttribute("aria-current",String(l===layer));tile.append(el("strong",basic?"Complete basic circuit":"Layer "+l));
        const gates=el("span",undefined,"vqe-layer-gates");
        part.forEach(({op,a},i)=>{
          if(i)gates.append(" ",inlineMath(String.raw`\rightarrow`)," ");
          gates.append(inlineMath(op.a===undefined?String.raw`\mathrm{CX}_{`+op.q.join(",")+"}":"R_{"+op.g.slice(1).toUpperCase()+","+op.q[0]+"}(\\theta_{"+(a.parameter+1)+"})"));
        });
        tile.append(gates);return tile;
      }));
    }
    const values=[],rotations=[];
    for(const {op,a,i} of entries){
      if(key==="qaoa"&&op.g==="cx")continue;
      let term=a.block,substitution=a.detail,gates=op.g.toUpperCase()+"("+op.q.map(q=>"q"+q).join(", ")+")",label="G"+(i+1)+" / "+term;
      if(op.a!==undefined){
        const parameter=row.params[a.parameter],factor=a.factor;
        if(key==="qaoa"){
          const num=mathNumber,angle=angleMath(op.a),parameterValue=angleMath(parameter);
          const cost=a.block==="Cost",pair=cost&&program.ops[i-1]?.g==="cx",wires=pair?program.ops[i-1].q:op.q;
          label=el("span",pair?"G"+i+"–G"+(i+2)+": ":"G"+(i+1)+": ");
          if(cost){
            const coefficient=(pair?"J":"h")+"_{"+wires.join(",")+"}";
            label.append(inlineMath(wires.map(q=>"Z_{"+q+"}").join(" "))," cost term, ",inlineMath(coefficient+"="+num(factor/2)));
            substitution=inlineMath("\\alpha=2\\gamma_{"+layer+"}"+coefficient+"\\approx 2("+parameterValue+")("+num(factor/2)+")\\approx "+angle);
            const rotate="R_{Z,"+op.q[0]+"}("+angle+")";
            const cx=String.raw`\mathrm{CX}_{`+wires[0]+String.raw`\to `+wires[1]+"}";
            gates=inlineMath(pair?cx+String.raw`\;\to\;`+rotate+String.raw`\;\to\;`+cx:rotate);
          }else{
            label.append("Mixer on ",inlineMath("q_{"+op.q[0]+"}"));
            substitution=inlineMath("\\alpha=2\\beta_{"+layer+"}\\approx 2("+parameterValue+")\\approx "+angle);
            gates=inlineMath("R_{X,"+op.q[0]+"}("+angle+")");
          }
        }else if(key==="vqe"){
          substitution=inlineMath("\\theta_{"+(a.parameter+1)+"}\\approx "+angleMath(op.a)+String.raw`\,\mathrm{rad}`);
          gates=inlineMath("R_{"+op.g.slice(1).toUpperCase()+","+op.q[0]+"}("+angleMath(op.a)+")");
        }else{
          substitution=(key==="qaoa"?"2 * beta = ":a.expression+" = ")+fmt(factor)+" * ("+fmt(parameter)+") = "+fmt(op.a);
          gates=op.g.toUpperCase()+"("+fmt(op.a)+") on q"+op.q[0];
        }
      }
      values.push([label,substitution,gates]);rotations.push({op,a,i});
    }
    table.replaceChildren();tableInto(table,["Term / source gates","Rotation angle (rad)","Apply left to right"],values,"data-layer-substitutions");
    table.querySelectorAll("tbody tr").forEach((tr,j)=>{const {op,a,i}=rotations[j];tr.dataset.sourceGate=i; if(op.a!==undefined)Object.assign(tr.dataset,{angle:String(op.a),parameter:String(row.params[a.parameter]),factor:String(a.factor)});});
    const bands=[];
    entries.forEach(({a},i)=>{const previous=bands.at(-1);if(previous?.label===a.block)previous.to=i+1;else bands.push({from:i,to:i+1,kind:a.block.toLowerCase(),label:a.block});});
    function inspect(step){
      CircuitEditor.mount({root:diagram,palette:null,n:program.n,ops:entries.map(e=>e.op),bands,step,edit:false,onStep:inspect});
      if(key==="qaoa")for(const column of diagram.querySelectorAll("[data-band]")){
        column.style.backgroundColor=column.dataset.band==="mixer"?"rgb(222 0 0 / 22%)":"rgb(255 255 255 / 8%)";
        column.querySelector(".ke-band-label").style.fontSize="10px";
      }
      const entry=entries[step-1];gateDetail.textContent=entry?"Full-circuit G"+(entry.i+1)+": "+entry.op.g.toUpperCase()+" on "+entry.op.q.map(q=>"q"+q).join(", ")+". "+entry.a.detail:"Input from the preceding part of the full circuit.";
    }
    inspect(entries.length);diagram.dataset.sourceGates=JSON.stringify(entries.map(e=>e.i));
    assembly.textContent=key==="qaoa"?"Build my instance assembles these blocks automatically: H on each of the "+program.n+" qubits, then p = "+layers.length+" cost + mixer pairs in order, with "+row.params.length+" angles. p is depth, not the qubit count. The full circuit below uses exactly these blocks, updated at this iteration.":
      "Complete circuit: "+count(program.n,"qubit")+", "+(basic?"the basic gate sequence":count(layers.length,"layer"))+", "+count(row.params.length,"adjustable angle")+". Every energy evaluation uses this entire circuit. One optimization iteration may change these angles; it never adds a layer.";
  }
  picker.select.onchange=()=>show(current.program,current.row);
  return {panel,show};
}
function vqeOutcome(){
  const introduction=section("What does a VQE bitstring mean?");introduction.dataset.vqeReadoutIntro="";
  introduction.append(el("p","Read displayed bits as q0, q1, ... from left to right. They are outcomes in the selected measurement basis, not an energy or a classical solution. Their Born probabilities are sampling chances, not quality or correctness."),
    el("p","These full-register words use the listed basis changes followed by Z readout. Wires marked I do not enter the term's parity; an all-I term needs no measurement and always has mean 1."));
  const panel=section("Calculate a bitstring's contribution");panel.dataset.vqeOutcome="";
  panel.append(el("p","Choose a measurement term and a bitstring to calculate its contribution to the current energy estimate."));
  const term=labelSelect("Measurement term / basis",[]),word=labelSelect("Inspect a measurement bitstring",[]),result=el("p",undefined,"hw-worked");
  term.select.dataset.vqeTerm="";word.select.dataset.vqeWord="";result.dataset.vqeOutcomeResult="";panel.append(term.wrap,word.wrap,result);
  let current;
  function inspect(){
    const {program,row}=current,t=row.terms[+term.select.value],axes=[...t.pauli].reverse(),basis=axes.flatMap((axis,q)=>axis==="X"?[{g:"h",q:[q]}]:axis==="Y"?[{g:"rx",q:[q],a:Math.PI/2}]:[]);
    const probs=Ket.probabilities(Ket.evolve(program.n,program.ops.concat(basis))),bits=+word.select.value,probability=probs[bits],sign=axes.reduce((s,a,q)=>a!=="I"&&((bits>>q)&1)?-s:s,1),contribution=t.coefficient*probability*sign;
    Object.assign(result.dataset,{probability:String(probability),coefficient:String(t.coefficient),sign:String(sign),contribution:String(contribution),energy:String(row.value)});
    result.textContent="Iteration "+row.iteration+"; term "+t.pauli+". "+t.basis+" Bits "+Ket.display.bits(bits,program.n)+": p = "+fmt(probability)+", term eigenvalue = "+sign+"; weighted contribution c * p * eigenvalue = "+fmt(t.coefficient)+" * "+fmt(probability)+" * ("+sign+") = "+fmt(contribution)+". Sum all words for this term, then all terms: E = "+fmt(row.value)+". Different terms can require different bases; one word is not the energy.";
  }
  function show(program,row){
    current={program,row};const selectedTerm=term.select.value,selectedWord=word.select.value;
    term.select.replaceChildren(...row.terms.map((t,i)=>new Option(t.pauli+" / "+t.basis,i)));term.select.value=selectedTerm||"0";
    word.select.replaceChildren(...Array.from({length:2**program.n},(_,i)=>new Option(Ket.display.bits(i,program.n),i)));word.select.value=selectedWord||"0";inspect();
  }
  term.select.onchange=word.select.onchange=inspect;return {introduction,panel,show};
}
function problemPicture(key,spec){
  const panel=el("section",undefined,"hw-problem-picture");panel.dataset.problemPicture=key;
  panel.append(el("p","Problem → variables → qubits","op-kicker"),el("h3",key==="qaoa"?"See the problem you built":"See the Hamiltonian you built"));
  const canvas=el("div",undefined,"hw-problem-canvas"),readout=el("p",undefined,"hw-picture-result"),note=el("p",undefined,"hw-intro");
  let latest,choice;
  if(key==="qaoa"){
    const options=[{id:"likely",title:"Most likely at this iteration"},{id:"optimal",title:"One exact optimal assignment"},
      ...Array.from({length:2**spec.instance.n},(_,i)=>({id:i.toString(2).padStart(spec.instance.n,"0"),title:"Inspect bits "+Ket.display.bits(i,spec.instance.n)}))];
    const picker=labelSelect("Color the variables by an assignment",options);choice=picker.select;choice.dataset.problemAssignment="";choice.onchange=()=>show(latest);panel.append(picker.wrap);
  }
  panel.append(canvas,readout,note);
  const line=(g,x1,y1,x2,y2,active=false)=>g.append(svg("line",{x1,y1,x2,y2,stroke:active?"#ae2944":"#9badc8","stroke-width":active?4:2}));
  function label(g,x,y,text,attrs={}){g.append(svg("text",{x,y,"text-anchor":"middle",fill:"#142c50","font-size":14,...attrs},text));}
  function node(g,x,y,text,bit){
    g.append(svg("circle",{cx:x,cy:y,r:25,fill:bit===1?"#ae2944":"#1e4f9c",stroke:"white","stroke-width":3}));
    label(g,x,y+5,text,{fill:"white","font-weight":"bold"});
  }
  function show(row){
    if(row)latest=row;
    if(key==="vqe"){
      const h=spec.hamiltonian,terms=h.terms.filter(([,c])=>c),height=Math.max(250,terms.length*51+50),g=svg("svg",{viewBox:`0 0 320 ${height}`,role:"img","aria-label":"Spin and Hamiltonian term graph. Each term lists the Pauli operator on its connected spins."});
      const spinY=q=>50+(height-100)*(q+0.5)/h.n;
      terms.forEach(([pauli,c],i)=>{
        const y=32+i*51,active=[...pauli].flatMap((p,j)=>p==="I"?[]:[[h.n-1-j,p]]);
        for(const [q] of active)line(g,56,spinY(q),118,y);
        g.append(svg("rect",{x:118,y:y-21,width:198,height:42,rx:5,fill:c<0?"#fcecf0":"#e9f1ff",stroke:c<0?"#ae2944":"#1e4f9c"}));
        label(g,217,y-2,fmt(c)+" × "+pauli);
        label(g,217,y+14,active.length?active.map(([q,p])=>"q"+q+":"+p).join(" · "):"constant energy offset");
      });
      for(let q=0;q<h.n;q++)node(g,32,spinY(q),"q"+q,0);
      canvas.replaceChildren(g);readout.textContent=count(h.n,"spin")+" · "+count(terms.length,"nonzero term")+" · exact ground energy "+fmt(spec.reference);
      note.textContent="Circles are spins, not classical bit choices. A box is one weighted Pauli term: links show which spins it acts on. A one-spin term is a local field; a multi-spin term is an interaction. I leaves a spin untouched. The state may be entangled, so these circles do not claim a definite 0 or 1.";
      return;
    }
    if(!latest)return;
    const p=spec.instance,n=p.n,distribution=latest.distribution;
    const likely=distribution.reduce((a,b)=>b.probability>a.probability?b:a),bits=choice.value==="likely"?likely.bits:choice.value==="optimal"?spec.optima[0]:choice.value;
    const selected=distribution.find(r=>r.bits===bits),x=Array.from({length:n},(_,q)=>Number(bits[n-1-q]));
    const displayedBits=bits.split("").reverse().join("");
    const g=svg("svg",{viewBox:"0 0 360 360",role:"img","aria-label":p.family+" problem, assignment "+displayedBits+", objective "+selected.score});
    if(p.family==="maxcut"||p.family==="vertex-cover"){
      const points=Array.from({length:n},(_,q)=>[180+138*Math.cos(-Math.PI/2+2*Math.PI*q/n),175+128*Math.sin(-Math.PI/2+2*Math.PI*q/n)]),cover=p.family==="vertex-cover";
      p.edges.forEach(({u,v,weight})=>{
        const [a,b]=[points[u],points[v]],active=cover?!(x[u]||x[v]):x[u]!==x[v];
        const edge=svg("line",{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:active?"#ae2944":"#9badc8","stroke-width":active?4:2});
        edge.append(svg("title",{},"q"+u+"–q"+v+(cover?"":" · weight "+weight)+(active?(cover?" · uncovered":" · crossing"):"")));g.append(edge);
      });
      if(!cover){
        const positions=new Map(points.entries());
        for(const link of p.edges){
          const [cx,cy]=OptimizerReadout.weightPosition(link,p.edges,positions,true);
          g.append(svg("rect",{x:cx-12,y:cy-12,width:24,height:22,rx:4,fill:"white"}));
          label(g,cx,cy+4,link.weight,{"data-cut-weight":link.u+"-"+link.v});
        }
      }
      points.forEach(([cx,cy],q)=>{node(g,cx,cy,"q"+q,x[q]);label(g,cx,cy+(cy<175?-33:44),cover?"cost "+(p.costs?.[q]??1):"bit "+x[q]);});
      note.textContent=cover?"Blue = no monitor (0); red = selected monitor (1). Red edges are uncovered and incur a penalty. Score includes monitor costs plus penalties.":"Blue = group 0; red = group 1. Red links cross the cut and add their weights. Grey links stay inside a group and score zero. Node indices match circuit wires.";
    }else if(p.family==="partition"){
      for(let group=0;group<2;group++){
        const left=4+group*180,items=p.weights.map((w,q)=>({w,q})).filter(({q})=>x[q]===group),total=items.reduce((s,{w})=>s+w,0);
        g.append(svg("rect",{x:left,y:7,width:172,height:346,rx:12,fill:group?"#fff0f3":"#eef4ff",stroke:group?"#ae2944":"#1e4f9c"}));
        label(g,left+86,32,(group?"Right":"Left")+" · bit "+group,{"font-weight":"bold"});
        items.forEach(({w,q},j)=>{const cx=left+46+(j%2)*80,cy=75+Math.floor(j/2)*90;node(g,cx,cy,String(w),group);label(g,cx,cy+42,"q"+q);});
        label(g,left+86,334,"Total weight = "+total,{"font-weight":"bold"});
      }
      note.textContent="Each numbered disk is one load; its q label identifies the decision variable. Minimize (left total − right total)². Inspect a different bit string to move the loads between trays.";
    }else{
      const resources=[...new Set(p.sets.flat())],height=Math.max(360,50+Math.max(n,resources.length)*48);g.setAttribute("viewBox",`0 0 360 ${height}`);
      const qY=q=>40+q*(height-70)/Math.max(1,n-1),rY=j=>40+j*(height-70)/Math.max(1,resources.length-1);
      resources.forEach((resource,j)=>{
        const users=p.sets.flatMap((s,q)=>s.includes(resource)&&x[q]?[q]:[]),y=rY(j);
        p.sets.forEach((s,q)=>{if(s.includes(resource))line(g,90,qY(q),190,y,!!x[q]);});
        const conflict=users.length>1;
        g.append(svg("rect",{x:190,y:y-19,width:166,height:38,rx:5,fill:conflict?"#fce5eb":"#f0f4fa",stroke:conflict?"#ae2944":"#9badc8"}));
        label(g,273,y+(conflict?-2:5),resource);
        if(conflict)label(g,273,y+13,"conflict",{fill:"#ae2944"});
      });
      p.sets.forEach((_,q)=>{node(g,65,qY(q),"q"+q,x[q]);label(g,18,qY(q)+5,"+"+p.weights[q]);});
      note.textContent="Left: bookings and rewards. Right: resources they need. Red bookings are accepted; a red resource box is shared by accepted bookings. Each conflicting pair incurs one penalty, even if it shares multiple resources.";
    }
    canvas.replaceChildren(g);panel.dataset.assignment=bits;panel.dataset.problemFamily=p.family;
    readout.textContent="Iteration "+latest.iteration+" · bits "+displayedBits+" (q0 first from the left) · assignment score "+selected.score+" · probability "+fmt(selected.probability*100)+"%"+(p.family==="vertex-cover"||p.family==="set-packing"?" · "+(selected.feasible?"Feasible":"Infeasible"):"");
    Object.assign(readout.dataset,{assignmentProbability:String(selected.probability),assignmentScore:String(selected.score),assignmentContribution:String(selected.probability*selected.score),expectedObjective:String(latest.value)});
    readout.append(el("small","Probability × score ≈ "+fmt(selected.probability)+" × "+selected.score+" ≈ "+fmt(selected.probability*selected.score)+". Sum all assignments' contributions for the expected objective: "+fmt(latest.value)+". Probability is the Born chance of sampling this assignment, not its score, quality, or probability of being correct. Exact optimum: "+spec.reference+"."),el("small","Displayed bits read q0, q1, ... from left to right. "+decisionMeaning[p.family]));
  }
  if(key==="vqe")show();
  return {panel,show};
}
function qaoaProblemKey(problem){
  if(!problem.edges)return JSON.stringify(problem);
  // Only normalize the comparison copy. The built edge order and CX directions define the replay.
  const edges=problem.edges.map(([u,v,w])=>[Math.min(u,v),Math.max(u,v),w])
    .sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);
  return JSON.stringify({...problem,edges});
}
function instanceEditor(key,config,spec,{apply,onDraft,rebuild}){
  const box=el("details",undefined,"hw-model instance-editor");box.open=key==="qaoa"||key==="vqe";
  box.append(el("summary","Define your "+({qaoa:"problem variables",vqe:"spins and Hamiltonian",classifier:"labeled dataset",kernel:"labeled dataset"})[key]));
  const form=el("form"),wrap=el("div",undefined,"instance-fields");let read,onEdit=()=>{};
  const input=(name,label,value)=>{
    const lab=el("label",label),multiline=["terms","edges","sets"].includes(name),i=el(multiline?"textarea":"input");
    if(multiline)i.rows=3;
    i.name=name;i.value=value;i.required=true;i.maxLength=1000;lab.append(i);wrap.append(lab);return i;
  };
  const list=(s,w)=>{
    const rows=s.split(",").map(r=>r.trim().split(/\s+/));
    if(rows.some(r=>r.length!==w||r.some(x=>x===""||!Number.isFinite(Number(x)))))throw Error("Separate records with commas. Each record needs "+w+" numbers.");
    return rows.map(r=>r.map(Number));
  };
  if(key==="qaoa"){
    const p=spec.instance, family=p.family,values=s=>s.trim().split(/[,\s]+/).map(Number);
    const build=problem=>({example:config.example,layers:config.layers||1,problem:{family,...problem}});
    form.append(el("p","One binary variable becomes one qubit. Depth p sets the number of cost and mixer pairs, not the problem size. Build to apply edits and restart at iteration 0.","hw-intro"));
    if(family==="maxcut"||family==="vertex-cover"){
      const n=input("vertices","Nodes / qubits (2–6)",p.n),cover=family==="vertex-cover";
      n.type="number";n.min="2";n.max="6";n.step="1";
      const edges=input("edges",cover?"Edges: node node, separated by commas":"Edges: node node weight, separated by commas",p.edges.map(e=>[e.u,e.v,...(cover?[]:[e.weight])].join(" ")).join(", "));
      edges.parentNode.classList.add("instance-wide");
      form.append(el("p",cover?"Number nodes from 0 to n−1. Each monitor cost is an integer from 1 to 20. A penalty above every monitor cost guarantees that a penalized optimum covers all edges.":"Number nodes from 0 to n−1. Edge weights are integers from 1 to 20. Example: 0 1 3 means an edge of weight 3 between q0 and q1.","hw-intro"));
      const templates=el("div",undefined,"hw-graph-presets");
      for(const shape of ["Chain","Ring","Complete"]){templates.append(button(shape+" edges",()=>{
        const size=Number(n.value);if(!Number.isInteger(size)||size<2||size>6){status.textContent="Choose 2 to 6 nodes first.";return;}
        const pairs=[];for(let i=0;i<size;i++)for(let j=i+1;j<size;j++)if(shape==="Complete"||j===i+1||(shape==="Ring"&&i===0&&j===size-1))pairs.push([i,j,...(cover?[]:[1])].join(" "));
        edges.value=pairs.join(", ");validate();
      }));}wrap.append(templates);
      const costs=cover?input("costs","Monitor cost per node",(p.costs||Array(p.n).fill(1)).join(", ")):null;
      const penalty=cover?input("penalty","Penalty per uncovered edge",p.penalty):null;
      read=()=>build({n:Number(n.value),edges:list(edges.value,cover?2:3).map(e=>cover?[...e,1]:e),...(cover?{costs:values(costs.value),penalty:Number(penalty.value)}:{})});
    }else if(family==="partition"){
      const weights=input("weights","Load weights (2–6 loads, one qubit per load)",p.weights.join(", "));
      weights.parentNode.classList.add("instance-wide");
      form.append(el("p","Add or remove weights to change the number of variables. Each integer weight is 1–20; the objective is (left total − right total)².","hw-intro"));
      read=()=>build({weights:values(weights.value)});
    }else{
      const sets=input("sets","Bookings: resources separated by spaces; bookings separated by commas",p.sets.map(s=>s.join(" ")).join(", "));
      sets.parentNode.classList.add("instance-wide");
      const weights=input("weights","Reward per booking (2–6 bookings)",p.weights.join(", ")),penalty=input("penalty","Penalty per conflicting pair",p.penalty);
      form.append(el("p","Example: A B, A, B defines three bookings. Bookings 0 and 1 conflict because both need A. Add one reward for every booking; accepting a booking means bit 1.","hw-intro"));
      read=()=>build({sets:sets.value.split(",").map(s=>s.trim().split(/\s+/)),weights:values(weights.value),penalty:Number(penalty.value)});
    }
  }else if(key==="vqe"){
    const h=spec.hamiltonian,spins=input("spins","Spins (1–3)",h.n);spins.type="number";spins.min="1";spins.max="3";spins.step="1";spins.dataset.hamiltonianSpins="";
    const buildLayers=labelSelect("Total layers for the circuit you are building",Array.from({length:4},(_,i)=>({id:String(i+1),title:count(i+1,"layer")})));
    buildLayers.select.name="ansatz-layers";buildLayers.select.value=String(config.ansatz==="layered"?config.layers:1);buildLayers.wrap.classList.add("instance-wide");wrap.append(buildLayers.wrap);
    const buildPlan=el("p",undefined,"hw-intro");buildPlan.dataset.vqeBuildPlan="";form.append(buildPlan);
    const generator=labelSelect("Problem model",[{id:"custom",title:"Custom Pauli Hamiltonian"},{id:"ising",title:"Ising chain: J ZZ + hx X + hz Z"},{id:"heisenberg",title:"Heisenberg chain: J (XX + YY + ZZ) + hx X + hz Z"}]);
    generator.wrap.classList.add("instance-wide");
    generator.select.name="spin-model";generator.select.value=config.modelSettings?.model||"custom";wrap.prepend(generator.wrap);
    const coupling=input("coupling","Interaction J",config.modelSettings?.coupling??-1),xf=input("x-field","Transverse field hx",config.modelSettings?.xField??0.5),zf=input("z-field","Longitudinal field hz",config.modelSettings?.zField??0);
    for(const f of [coupling,xf,zf]){f.type="number";f.min="-100";f.max="100";f.step="any";}
    const boundary=labelSelect("Interaction boundary",[{id:"open",title:"Open chain"},{id:"ring",title:"Periodic ring"}]);boundary.select.name="boundary";boundary.select.value=config.modelSettings?.periodic?"ring":"open";wrap.append(boundary.wrap);
    // With one or two spins the last spin's neighbour around a ring is already linked, so a ring adds nothing.
    // The note sits after the label, not inside it, so it describes the select instead of joining its name.
    const ringNote=el("small","A periodic ring links the last spin back to the first, so it needs at least 3 spins.","hw-field-note");
    ringNote.id="hw-ring-note-"+(++noteCount);boundary.select.setAttribute("aria-describedby",ringNote.id);boundary.wrap.after(ringNote);
    const serialize=hamiltonian=>Optimization.formatHamiltonian(hamiltonian,{explicitUnit:true});
    const terms=input("terms","Pauli terms with coefficients",serialize(h));terms.dataset.hamiltonianTerms="";terms.spellcheck=false;terms.autocapitalize="characters";
    terms.parentNode.classList.add("instance-wide");
    const coefficientBox=el("div",undefined,"instance-wide vqe-coefficient-editor"),coefficientFormula=el("div"),coefficientGrid=el("div",undefined,"instance-fields");
    coefficientBox.dataset.vqeCoefficients="";
    coefficientBox.append(el("h4","Set the Hamiltonian coefficients"),coefficientFormula,coefficientGrid,el("p","These numbers define the problem, not the circuit angles. Change them here or edit the Pauli sum above, then choose Build my instance to update the diagram and calculations.","hw-intro"));wrap.append(coefficientBox);
    let coefficientFields=[],coefficientShape="",editingCoefficients=false;
    onEdit=e=>{
      if(e.target.matches("[data-vqe-coefficient-index]"))editingCoefficients=true;
      else if([terms,spins,generator.select].includes(e.target))editingCoefficients=false;
    };
    function syncCoefficients(hamiltonian,custom){
      coefficientBox.hidden=!custom;
      if(!custom){for(const {field} of coefficientFields)field.disabled=true;return;}
      const shape=hamiltonian.n+":"+hamiltonian.terms.map(([p])=>p).join(",");
      if(shape!==coefficientShape){
        coefficientShape=shape;coefficientFields=[];coefficientGrid.replaceChildren();
        const symbols=hamiltonian.terms.map(([pauli],i)=>hamiltonian.n===1?({X:"h_x",Y:"h_y",Z:"h_z",I:"c_0"})[pauli]:"c_{"+(i+1)+"}");
        coefficientFormula.replaceChildren(mathFormula("H="+hamiltonian.terms.map(([pauli],i)=>symbols[i]+"\\,"+pauliMath(pauli)).join(" + "),"Symbolic Hamiltonian; set its coefficients below."));
        hamiltonian.terms.forEach(([pauli,c],i)=>{
          const label=el("label"),caption=el("span"),field=el("input");caption.append(inlineMath(symbols[i])," for ",inlineMath(pauliMath(pauli)));
          field.type="number";field.min="-100";field.max="100";field.step="any";field.required=true;field.value=String(c);field.dataset.vqeCoefficientIndex=String(i);field.setAttribute("aria-label","Coefficient "+(i+1)+" ("+pauli+")");
          label.append(caption,field);coefficientGrid.append(label);coefficientFields.push({pauli,field});
        });
      }
      coefficientFields.forEach(({field},i)=>{field.disabled=false;if(document.activeElement!==field)field.value=String(hamiltonian.terms[i][1]);});
    }
    form.append(el("p","Choose a spin model to generate its terms from J, hx and hz, or write a custom Pauli sum. The spin count defines the physical problem; the total layer count defines the trial-circuit depth. This exact-eigensolver demonstration supports 1–3 spins.","hw-intro"),el("p","Write one letter per spin, highest wire first: in ZI the Z acts on q1 and the I on q0. Join terms with + or -. The same Hamiltonian defines the energy, term measurements and exact ground-energy reference.","hw-intro"));
    function spinModel(){
      const custom=generator.select.value==="custom",ringable=Number(spins.value)>=3;
      for(const f of [coupling,xf,zf,boundary.select]){f.disabled=custom;f.parentNode.hidden=custom;}
      boundary.select.options[1].disabled=!ringable;ringNote.hidden=ringable||custom;
      if(!ringable)boundary.select.value="open";
      terms.readOnly=!custom;
      const modelSettings={n:Number(spins.value),model:generator.select.value,coupling:Number(coupling.value),xField:Number(xf.value),zField:Number(zf.value),periodic:boundary.select.value==="ring"};
      let hamiltonian;
      coefficientBox.hidden=!custom;
      try{
        if(custom&&editingCoefficients){
          const values=coefficientFields.map(({pauli,field})=>{
            if(field.value===""||!Number.isFinite(field.valueAsNumber))throw Error("Enter a finite number for every Hamiltonian coefficient.");
            return [pauli,field.valueAsNumber];
          });
          terms.value=serialize({terms:values});
        }
        hamiltonian=custom?Optimization.parseHamiltonian(terms.value,spins.value):Optimization.spinHamiltonian(modelSettings);
      }catch(err){for(const {field} of coefficientFields)field.disabled=!custom||!editingCoefficients;throw err;}
      if(!custom)terms.value=serialize(hamiltonian);
      syncCoefficients(hamiltonian,custom);
      const layers=Number(buildLayers.select.value);
      buildPlan.textContent="After Build: "+count(hamiltonian.n,"qubit")+", "+count(layers,"total layer")+", "+count(hamiltonian.n*layers,"adjustable angle")+". This builder uses the repeated-layer structure. Building sets up the circuit and restarts at iteration 0; it does not optimize the angles.";
      return {example:"custom",hamiltonian,ansatz:"layered",layers,...(!custom?{modelSettings}:{})};
    }
    read=spinModel;spinModel();
  }else{
    box.open=true;
    const raw=spec.inputDomain==="parcel-mass-kg",rows=a=>labeledInputs(a,raw);
    const train=input("train",raw?"Training: mass in kg, then known label 0 or 1":"Training: saved angle in radians, then label 0 or 1",rows(spec.dataset));
    const held=input("held",raw?"Held-out: mass in kg, then known label 0 or 1":"Held-out: saved angle in radians, then label 0 or 1",rows(spec.validationDataset));
    train.parentNode.classList.add("instance-wide");held.parentNode.classList.add("instance-wide");
    const decode=s=>list(s,2).map(([value,label])=>raw?{z:value,label}:{x:value,label});
    read=()=>{const data={train:decode(train.value),held:decode(held.value)};return {example:config.example,data:raw?Optimization.parcelData(data):data};};
    form.append(el("p",raw?"Separate parcels with commas, for example: 1 0, 8 1. Use 0-10 kg, both training classes, and no repeated masses across or within the splits. Known toy labels: below 5 kg is 0; otherwise 1.":"Legacy radians are preserved exactly; this editor does not infer masses from angles.","hw-intro"));
  }
  // Compare parsed values, not the raw text: retyping a weight or adding spaces
  // must not turn a textbook graph into a custom one with different defaults.
  const builtProblem=key==="qaoa"?qaoaProblemKey(read().problem):null;
  const go=el("button","Build my instance");go.type="submit";
  const status=el("output");status.setAttribute("role","status");
  const textbook=Optimization.examples(key).some(e=>e.id===config.example)?config.example:Optimization.examples(key)[0].id;
  form.prepend(wrap);form.append(go,button("Restore textbook instance",()=>apply({example:textbook,layers:config.layers||1,...(config.ansatz?{ansatz:config.ansatz}:{})})),status);
  function validate(){
    onDraft();box.dataset.draft="true";
    try{Optimization.spec(key,read());go.disabled=false;status.textContent="Unbuilt edits. Choose Build my instance to apply these changes and restart at iteration 0.";status.dataset.invalid="false";}
    catch(err){go.disabled=true;status.textContent=err.message;status.dataset.invalid="true";}
  }
  form.oninput=form.onchange=e=>{onEdit(e);validate()};
  form.onsubmit=e=>{
    e.preventDefault();
    try{
      const next=read();
      if(key==="qaoa"&&qaoaProblemKey(next.problem)===builtProblem){
        delete box.dataset.draft;
        status.textContent="Same problem. Kept the starting angles and learning rate.";
        rebuild();
        return;
      }
      Optimization.spec(key,next);
      apply(next);
    }catch(err){status.textContent=err.message;}
  };
  box.append(form);return box;
}
function render(root,key,onInspect,onContext){
  const existing=mounted.get(root);
  if(existing&&existing.key===key&&root.contains(existing.panel)){
    existing.inspect=onInspect;existing.context=onContext;onContext?.(existing.spec,existing.config);return;
  }
  const engine=Optimization,examples=engine.examples(key);
  const binding={key,inspect:onInspect,context:onContext,config:{example:examples[0].id,layers:1}};
  mounted.set(root,binding);
  function mountExperiment(){
    const config={...binding.config},spec=engine.spec(key,config);binding.spec=spec;binding.context?.(spec,config);
    const formulas=key==="qaoa"||key==="vqe"?instanceMath(key,spec):null;
    const measurements=key==="vqe"?VqeMeasurementCircuits.create({spec,config}):key==="qaoa"?QaoaMeasurementGuide.create({spec,config}):null;
    const energyGuide=key==="vqe"?VqeEnergyGuide.create({spec,config,formulas,onMeasure:pauli=>{
      measurements.selectTerm(pauli);measurements.panel.scrollIntoView({block:"start",behavior:"smooth"});
    }}):null;
    const gradientGuide=key==="vqe"?VqeGradientGuide.create({spec,config}):key==="qaoa"?QaoaGradientGuide.create({spec,config}):null;
    const isML=key==="classifier"||key==="kernel";
    const minimizing=spec.direction==="min";
    // Use the problem's own scale, never an absolute floor that hides small scores.
    const hamiltonianScale=key==="vqe"?spec.hamiltonian.terms.reduce((s,[,c])=>s+Math.abs(c),0):0;
    function gapText(value){
      const gap=minimizing?value-spec.reference:spec.reference-value;
      const scale=key==="qaoa"?Math.max(Math.abs(spec.reference),Math.abs(value)):hamiltonianScale;
      return (key==="vqe" || gap<0) && Math.abs(gap)<=16*Number.EPSILON*scale ? "\u2248 0" : fmt(gap);
    }
    const panel=el("article",undefined,"opt-panel hw-panel");binding.panel=panel;
    const header=el("header",undefined,"hw-head"),pickers=el("div",undefined,"hw-pickers");
    if(key==="qaoa"){
      const families=[{id:"maxcut",title:"MaxCut",example:"edge"},{id:"vertex-cover",title:"Minimum vertex cover",example:"cover"},
        {id:"partition",title:"Number partitioning",example:"partition"},{id:"set-packing",title:"Weighted set packing",example:"packing"}];
      const family=labelSelect("Problem type",families);family.select.dataset.problemFamily="";family.select.value=spec.instance.family;pickers.append(family.wrap);
      family.select.onchange=()=>{binding.config={layers:config.layers||1,example:families.find(item=>item.id===family.select.value).example};mountExperiment()};
    }
    if(key!=="qaoa"||spec.instance.family==="maxcut"){
      const choices=key==="qaoa"?examples.filter(item=>engine.spec(key,{example:item.id}).instance.family==="maxcut"):examples;
      const choose=labelSelect(key==="qaoa"?"Example configuration":"Start from an example / problem family",choices);choose.select.dataset.hybridExample="";choose.select.value=config.example;
      choose.select.disabled=choices.length===1;pickers.append(choose.wrap);
      if(config.problem||config.graph||config.field||config.data||config.hamiltonian){choose.select.add(new Option("Your designed instance","designed"));choose.select.value="designed";choose.select.disabled=false;}
      choose.select.onchange=()=>{binding.config={layers:config.layers||1,example:choose.select.value,...(config.ansatz?{ansatz:config.ansatz}:{})};mountExperiment()};
      if(key==="qaoa")pickers.append(el("p","One edge, triangle, square and weighted network are example graphs for the same MaxCut problem, not different algorithms. Customize any graph below."));
    }
    // Changing the structure (depth or trial circuit) remounts the experiment, which discards every old iteration.
    if(key==="qaoa"){
      const depth=labelSelect("Circuit depth p (cost + mixer pairs)",Array.from({length:maxQaoaLayers()},(_,i)=>({id:String(i+1),title:"p = "+(i+1)})));
      depth.select.dataset.hybridLayers="";depth.select.value=String(config.layers);pickers.append(depth.wrap);
      depth.select.onchange=()=>{binding.config={...config,layers:+depth.select.value};mountExperiment()};
    }
    if(key==="vqe"){
      const options=(config.hamiltonian?[]:[{id:"textbook",title:"Basic example circuit"}]).concat(Array.from({length:4},(_,i)=>({id:String(i+1),title:"Repeated layers: "+(i+1)+" total"})));
      const ansatz=labelSelect("Complete circuit: structure / total layers",options);
      ansatz.select.dataset.hybridAnsatz="";ansatz.select.value=config.ansatz==="layered"?String(config.layers):"textbook";pickers.append(ansatz.wrap);
      ansatz.select.onchange=()=>{const v=ansatz.select.value;
        binding.config=v==="textbook"?{...config,ansatz:"textbook",layers:1}:{...config,ansatz:"layered",layers:+v};mountExperiment()};
    }
    if(spec.parameterSummary){const count=el("p",spec.parameterSummary,"hw-count");count.dataset.hybridCount="";count.setAttribute("aria-live","polite");pickers.append(count);}
    const brief=el("div",undefined,"hw-brief");
    brief.append(el("p",isML?"Learn from labeled examples":"Experiment setup","op-kicker"),el("h2",spec.title));
    if(!isML)brief.append(el("p",methods[key]));
    if(!spec.chain&&!isML)brief.append(el("p",spec.problem||spec.description));
    header.append(brief,pickers);
    const eq=el("div",undefined,formulas?"qm-worked-equation":"hw-equation");
    eq.append(el("b",key==="vqe"?"Minimize the average energy":minimizing?"Minimize":"Maximize"),formulas?currentFormula(formulas,key==="vqe"?"energy":"objective"):el("span",spec.equation||spec.objective));
    let setup=eq;
    if(spec.chain){
      // Problem -> objective function -> circuit, generated from the current instance and depth.
      setup=el("div",undefined,"hw-setup");const chain=el("ol",undefined,"hw-chain");chain.dataset.hybridChain="";
      const chainRows=key==="vqe"?[["Problem","The Hamiltonian above defines a fixed energy rule. Find a state with the lowest energy under that rule."],["Objective function","This is the number to make smaller. Calculate each term's average, multiply by its fixed coefficient, then add. The exact ground energy is a reference answer, not a result already found by VQE.",eq],["Circuit","Use the complete circuit shown below. Its structure stays fixed during optimization; only the rotation angles change."]]:[["Problem",spec.chain.problem],["Objective function",spec.chain.objective,eq],["Circuit",spec.chain.circuit]];
      for(const [name,text,extra] of chainRows){
        const li=el("li");li.dataset.chainStep=name.toLowerCase().split(" ")[0];li.append(el("span",name,"hw-chain-label"));if(extra)li.append(extra);li.append(el("p",text));chain.append(li);
      }
      setup.append(chain);
      if(spec.limit)setup.append(el("p",spec.limit,"hw-limit"));
    }
    const model=el("details",undefined,"hw-model");model.append(el("summary",key==="qaoa"?"How to build the cost and mixer":"Model and measurement recipe"));
    if(key==="qaoa"){
      model.append(el("p","Each layer applies cost evolution first, then the transverse mixer. The identity offset changes the score but adds only a global phase, so it needs no gate. Changing depth builds a new circuit with its own pair of angles per layer and restarts the optimizer."),currentFormula(formulas,"hamiltonian"));
      const steps=el("ol");
      for(const [text,source] of [
        ["Apply a Hadamard gate to every qubit to prepare equal amplitudes.",String.raw`|\psi_0\rangle=|+\rangle^{\otimes n}`],
        ["Write the binary score with each pair counted once, then substitute the Z operators.",formulas.qubo],
        ["Evolve under the cost Hamiltonian, then mix with X rotations.",String.raw`U_C(\gamma_\ell)=e^{-i\gamma_\ell H_C},\qquad U_B(\beta_\ell)=e^{-i\beta_\ell\sum_i X_i}`],
        ["A field gives one Z rotation. A pair gives a Z rotation between two controlled-X gates. Finish with an X rotation on every wire.",String.raw`R_{Z_j}(2\gamma_\ell h_j),\qquad \mathrm{CX}_{i,j}\,R_{Z_j}(2\gamma_\ell J_{ij})\,\mathrm{CX}_{i,j},\qquad R_{X_i}(2\beta_\ell)`]
      ]){const step=el("li",text);step.append(mathFormula(source,text));steps.append(step);}
      steps.append(el("li",(minimizing?"Minimize":"Maximize")+" the probability-weighted mean score. Compare with exhaustive search, not the most likely outcome alone."));model.append(steps);
    }else if(key==="vqe"){
      const steps=el("ol"),prepare=el("li","Prepare the trial state using the chosen ansatz and its current angles. Repeat preparation for each measurement setting."),measure=el("li","Read Z directly. For X, apply a Hadamard before Z readout; for Y, apply a quarter-turn X rotation before Z readout. Identity factors need no measurement."),energy=el("li","Multiply each Pauli expectation by its coefficient, then add the contributions and the identity offset."),minimize=el("li","Descend the energy gradient and compare with the exact ground-energy reference. The variational bound applies to every trial state.");
      prepare.append(mathFormula(String.raw`|\psi(\boldsymbol\theta)\rangle=U(\boldsymbol\theta)|0\cdots0\rangle`,"Prepare the current ansatz state."));
      measure.append(mathFormula(String.raw`H_j^\dagger Z_jH_j=X_j,\qquad R_{X_j}(\pi/2)^\dagger Z_jR_{X_j}(\pi/2)=Y_j`,"Measurement-basis changes for X and Y; H here is a Hadamard gate."));
      energy.append(currentFormula(formulas,"energy"));
      minimize.append(mathFormula(String.raw`E(\boldsymbol\theta)\ge E_0,\qquad E_0\approx `+mathNumber(Number(fmt(spec.reference))),"Every trial energy is at or above the ground energy, approximately "+fmt(spec.reference)+"."));
      steps.append(prepare,measure,energy,minimize);model.append(steps);
    }else{const steps=el("ol");for(const line of spec.procedure)steps.append(el("li",line));model.append(steps);}
    const toolbar=el("div",undefined,"hw-toolbar"),actions=el("div",undefined,"op-actions");
    const next=button("Next iteration",()=>advance(1));next.dataset.optNext="";
    const batch=field(actions,key==="vqe"?"Iterations per batch":"Batch size",5,"1");batch.min="1";batch.max=String(limit);
    const run=button("Run batch",()=>advance(batch.valueAsNumber));run.dataset.optRun="";
    const reset=button("Restart",()=>execute(restart));actions.prepend(next);actions.append(run,reset);
    const round=el("input");round.type="range";round.min="0";round.max="0";round.value="0";round.dataset.round="";
    const browse=el("label","Review iteration","hw-browse"),marker=el("output","0 / 0");browse.append(round,marker);
    // The cap is a page limit, not a stopping rule: the optimizer may still be improving.
    const cap=el("small","A run stops after "+limit+" iterations, a fixed limit of this page. Stopping there does not mean the "+(minimizing?"lowest":"highest")+" value was reached.","hw-cap");cap.dataset.iterationCap="";
    toolbar.append(actions,browse,cap);
    if(key==="vqe"){
      const guide=el("p","Iteration 0 evaluates the starting angles. Next iteration tries an angle update using energies from the entire circuit. Run batch repeats this optimizer step the chosen number of times; it does not add layers or set the number of measurement shots. Changing the circuit structure starts a new run.","vqe-run-guide");guide.dataset.vqeRunGuide="";toolbar.prepend(guide);
    }
    // Kernel alphas are plain weights; every other trained parameter is a gate angle.
    const angles=key!=="kernel",unit=angles?" (rad)":"";
    const settingsBox=el("details",undefined,"hw-settings"),fields=el("div",undefined,"op-fields");
    settingsBox.append(el("summary","Starting parameters and learning rate"),el("p",(angles?"Gate angles are in radians. ":"The alpha coefficients are plain numbers, not angles. ")+"Changing a starting value, the rate"+(isML?" or the problem":", the problem or the depth")+" starts a new trace."),fields);
    const starts=spec.parameters.map((name,i)=>{
      const input=field(fields,isML||key==="vqe"?"Start ":"Start "+name+unit,spec.initial[i],"any");
      if(isML||key==="vqe")input.before(inlineMath(key==="vqe"?"\\theta_{"+(i+1)+"}":mlParameter(key,i)),unit+" ");return input;
    });
    const rate=field(fields,"Learning rate",spec.rate??0.2,"any");
    const error=el("p",undefined,"op-error");error.setAttribute("role","alert");
    const derivation=key==="qaoa"||key==="vqe"?layerDerivation(key,spec,()=>{
      const diagram=key==="qaoa"?measurements.panel.querySelector("[data-qaoa-measurement-circuit]"):inline;
      diagram.querySelector(".oc-viewport").focus({preventScroll:true});diagram.scrollIntoView({block:"start",behavior:"smooth"});
    }):null;
    const outcome=key==="vqe"?vqeOutcome():null;
    const first=el("section",undefined,"hw-instrument");
    const inline=el("div");inline.dataset.inlineCircuit="";const block=el("div");
    const circuitInfo=el("p",undefined,"hw-intro");
    if(key==="vqe"){first.dataset.vqeFullCircuit="";first.append(vqeStructureSummary(spec,config));}
    first.append(inline,circuitInfo,block);
    const measure=section(isML?"Forward pass and training loss":"Turn the readout into a score");
    if(!isML)measure.prepend(el("p","02 / Observable","op-kicker"));
    const readout=el("div");readout.dataset.readout="";measure.append(readout);
    const feedback=section(gradientGuide?"Calculate the derivative, then update the angles":"The classical update");if(!isML)feedback.prepend(el("p","03 / Feedback","op-kicker"));
    const update=el("div");feedback.append(gradientGuide?gradientGuide.panel:update);
    const trace=section("Objective by iteration");if(!isML)trace.prepend(el("p","04 / Convergence","op-kicker"));
    const status=el("p",undefined,"op-status");status.dataset.itContext="";status.setAttribute("role","status");
    const plot=el("div",undefined,"op-plot");plot.dataset.scoreChart="";
    const legend=el("div",undefined,"op-legend");legend.append(el("span",spec.objective,"op-key"),el("span",spec.referenceLabel+": "+(key==="qaoa"?spec.reference:fmt(spec.reference)),"op-refkey"));
    trace.append(status,plot,legend);
    const history=section("Iteration history"),scroll=el("div",undefined,"op-scroll op-history-scroll"),hist=el("table");hist.dataset.optHistory="";
    scroll.tabIndex=0;scroll.setAttribute("role","region");scroll.setAttribute("aria-label","Iteration history");
    const head=el("thead"),hr=el("tr");["Round","Parameters","Objective","Gap","Gradient here","Accepted rate","Replay"].forEach(x=>cell(hr,"th",x,"col"));
    head.append(hr);const body=el("tbody");hist.append(head,body);scroll.append(hist);
    history.append(el("p","Select a round to restore its diagram, measurement and update. Open the circuit studio to inspect any gate or amplitude."+(angles?" Parameters are gate angles in radians.":" Parameters are the alpha coefficients.")),scroll);
    const references=el("p",undefined,"op-source");
    const urls=key==="qaoa"?[["QAOA paper","https://arxiv.org/abs/1411.4028"],["QUBO tutorial","https://arxiv.org/abs/1811.11538"]]:key==="vqe"?[["VQE paper","https://arxiv.org/abs/1304.3061"]]:[];
    urls.forEach(([name,url],i)=>{const a=el("a",name);a.href=url;a.target="_blank";a.rel="noopener noreferrer";references.append(i?" · ":"Method: ",a)});
    references.hidden=!urls.length;
    const picture=key==="qaoa"||key==="vqe"?problemPicture(key,spec):null;
    const design=el("div",undefined,"hw-problem-design"),pending=el("p",undefined,"hw-draft-warning");pending.hidden=true;pending.setAttribute("role","status");
    let rows=[],selected=0,draftPending=false,initialRate,startError=null;
    function syncRunControls(){
      next.disabled=run.disabled=draftPending||!!startError||rows.length-1>=limit;
    }
    function setDraft(dirty){
      draftPending=dirty;reset.disabled=round.disabled=dirty;syncRunControls();
      for(const f of [...starts,rate,...pickers.querySelectorAll("[data-hybrid-layers], [data-hybrid-ansatz]")])f.disabled=dirty;
      pending.hidden=!dirty;
    }
    pending.textContent="You have unbuilt problem edits. "+(key==="vqe"?"The diagram and calculations":"The diagram and results below")+" still describe the last built instance. Build my instance to synchronize everything and restart the optimizer.";
    const editor=instanceEditor(key,config,spec,{
      apply(next){binding.config=next;mountExperiment()},
      onDraft(){setDraft(true)},
      rebuild(){setDraft(false);execute(restart)}
    });
    if(picture)design.append(editor);
    if(key==="vqe")design.append(picture.panel);
    const help=el("div",undefined,"hw-help");if(!picture&&!isML)help.append(editor);help.append(model,settingsBox);
    const heldout=section("5. Held-out prediction");heldout.dataset.mlStage="heldout";
    const heldoutReadout=el("div");heldoutReadout.dataset.heldoutReadout="";
    heldout.append(el("p","Freeze the selected iteration's learned parameters. Encode a held-out input with the same fixed rule, predict its class, and only then compare with its known label. These losses never enter the gradient."),heldoutReadout);
    if(key==="vqe")panel.append(ansatzIntroduction());
    panel.append(header);
    if(outcome)panel.append(outcome.introduction);
    if(picture)panel.append(problemIntroduction(key,spec,config),energyGuide?energyGuide.panel:objectiveOverview(key,spec,formulas));
    if(isML){
      panel.classList.add("ml-training-panel");
      const teaching=mlTeaching(key,spec,editor),training=section("4. Training: compare, update, repeat");training.dataset.mlStage="training";
      training.append(el("p",key==="kernel"?
        "Iteration 0 shows your starting weights. Run one iteration to see how the training errors change the weights. The similarities stay fixed.":
        "At iteration 0 nothing has been learned yet. Run one iteration to evaluate all training examples, compute the numerical gradient, and accept an improving step. Review any earlier iteration to inspect its actual values."),
        pending,settingsBox,toolbar,error,first,measure,feedback,trace,history);
      panel.append(teaching.problem,teaching.data,teaching.method,training,heldout);
    }else{
      panel.append(design,pending,setup,toolbar,help,error);
      if(energyGuide)panel.append(energyGuide.calculation);
      if(key==="qaoa")panel.append(picture.panel);
      if(derivation&&key!=="vqe")panel.append(derivation.panel);
      if(key!=="qaoa")panel.append(first);
      if(measurements)panel.append(measurements.panel);
      if(key==="qaoa")panel.append(block);
      if(derivation&&key==="vqe")panel.append(derivation.panel);
      if(outcome)panel.append(outcome.panel);
      panel.append(measure,feedback,trace,history,references);
    }
    root.replaceChildren(panel);
    function inputs(){return {initial:starts.map(x=>x.valueAsNumber),rate:rate.valueAsNumber,config}}
    function execute(fn){try{fn();error.textContent=""}catch(e){error.textContent=e.message}}
    function restart(){
      try {
        const settings=inputs();
        rows=engine.run(key,{...settings,iterations:0});
        initialRate=settings.rate;
        startError=null;
      }
      // Replay may redraw the last valid trace, but cannot validate a failed restart.
      catch(e){ startError=e;syncRunControls();throw e; }
      selected=0;draw();
    }
    function advance(count){
      execute(()=>{
        if(startError)throw startError;
        if(draftPending)throw Error("Build your edited problem before running another iteration.");
        if(!Number.isInteger(count)||count<1||count>limit)throw Error("Choose a batch of 1 to 40 iterations.");
        const last=rows.at(-1),n=Math.min(limit-last.iteration,count);if(!n)return;
        if(key==="kernel"){
          // Display weights are rounded. Replaying at most 40 classical steps
          // from the original inputs keeps batch boundaries out of the model.
          rows=engine.run(key,{config,initial:rows[0].params,rate:initialRate,iterations:last.iteration+n});
        }else{
          const updated=engine.run(key,{...inputs(),initial:last.params.slice(),iterations:n}).slice(1);
          rows.push(...updated.map((r,i)=>({...r,iteration:last.iteration+i+1})));
        }
        selected=rows.length-1;draw();
      });
    }
    function chooseRound(i){selected=i;draw()}
    function draw(){
      const r=rows[selected],prev=rows[selected-1],last=rows.length-1,program=engine.circuit(key,r.params,config);
      const previous=prev?engine.circuit(key,prev.params,config):null;
      binding.program={title:spec.title+" · iteration "+selected+(key==="vqe"?" · trial state in Z":key==="kernel"?" · example overlap":key==="classifier"?" · first training input":""),n:program.n,ops:program.ops,readout:Array.from({length:program.n},(_,q)=>q)};
      round.max=String(last);round.value=String(selected);round.disabled=draftPending||last===0;marker.textContent=selected+" / "+last;
      syncRunControls();run.textContent="Run batch";
      circuitInfo.textContent=(key==="qaoa"?"p = "+config.layers+" · ":"")+(spec.parameterSummary?spec.parameterSummary+" · ":"")+count(program.n,"qubit")+" · "+count(program.ops.length,"elementary gate")+" · iteration "+selected+". "+
        (key==="kernel"?"This overlap circuit is fixed; only the classical kernel coefficients are trained.":key==="classifier"?"The drawn circuit uses training example Ex1; the trainable weights are shared across examples.":"Gate labels show the angles currently sent to the circuit.");
      if(key==="vqe")circuitInfo.textContent="State preparation at iteration "+selected+": "+count(program.n,"qubit")+", "+(config.ansatz==="layered"||config.hamiltonian?count(spec.config.layers,"total layer"):"the basic gate sequence")+", "+count(program.ops.length,"gate")+", "+count(r.params.length,"adjustable angle")+". This prepares the trial state; it does not yet measure it. The complete measurement circuits below include these same gates, the selected basis changes, and final meters.";
      if(key!=="qaoa")OptimizerCircuit.render(inline,{circuit:program,previous,spec,iteration:selected,key});
      const displayRow=key==="vqe"?{...r,terms:r.terms.map(t=>VqeMeasurementCircuits.displayTerm(program,t))}:r;
      derivation?.show(program,r);outcome?.show(program,r);energyGuide?.show(program,displayRow);measurements?.show(program,r,previous);gradientGuide?.show({row:r,previous:prev});
      if(key==="qaoa")blockLab(block,program,r);
      OptimizerReadout.render(readout,{key,spec,row:displayRow,config,...(isML?{heldoutRoot:heldoutReadout}:{})});
      picture?.show(r);
      const gain=prev?r.value-prev.value:0;
      update.replaceChildren(el("p",prev?"Update "+(selected-1)+" → "+selected+": use the gradient at the old point, not the new one. The objective changed by "+fmt(gain)+".":
        key==="kernel"?"No update yet. The slopes below use the training scores at your starting weights.":
        "Round 0 is an evaluation, not an update. The gradient below is the local slope computed from exact circuit evaluations. Choose Next iteration to see which step was accepted."));
      if(key==="kernel"){
        const guide=el("p","For weight ");
        guide.append(inlineMath("\\alpha_j"),", multiply each training error (score minus label) by that input's similarity to training example ",
          inlineMath("j"),". Twice the average of those products gives the slope. A positive slope means we should reduce the weight.");
        update.append(guide,mathFormula(String.raw`\frac{\partial L}{\partial \alpha_j}=\frac{2}{N}\sum_{i=1}^{N}\big(s(x_i)-y_i\big)K(x_i,x_j)`,
          "Analytic gradient of mean squared error with respect to a kernel weight."));
      }
      const parameterSymbol=key==="kernel"?"\\alpha":key==="classifier"?"w":"\\theta",objectiveSymbol=key==="qaoa"?"\\langle C\\rangle":key==="vqe"?"E":"L",mathSign=minimizing?"-":"+";
      update.append(mathFormula(parameterSymbol+String.raw`_j^{(t+1)}=`+parameterSymbol+String.raw`_j^{(t)}`+mathSign+String.raw`\eta_t\,\partial_j `+objectiveSymbol+"("+parameterSymbol+String.raw`^{(t)})`,"New parameter equals old parameter "+(minimizing?"minus":"plus")+" the accepted learning rate times the old gradient."));
      tableInto(update,["Parameter",prev?"Old value":"Start","Slope used","Accepted rate","Change","Current value"],spec.parameters.map((name,i)=>[isML?inlineMath(mlParameter(key,i)):name,fmt(prev?prev.params[i]:r.params[i]),fmt((prev||r).gradient[i]),prev?fmt(r.stepSize):"Not taken",prev?fmt(r.params[i]-prev.params[i]):"—",fmt(r.params[i])]),"data-update-table");
      if(isML)update.append(el("p",key==="kernel"?"Only the classical similarity weights change. The encoder and every quantum overlap stay fixed.":"Only the two shared gate angles change. The encoder, input masses and known labels stay fixed."));
      if(prev){
        const i=spec.parameters.findIndex((_,i)=>Math.abs(prev.gradient[i])>1e-9),j=i<0?0:i;
        const worked=mathFormula((isML?mlParameter(key,j):parameterSymbol+"_{"+j+"}")+"^{("+selected+")}\\approx "+mathNumber(Number(fmt(prev.params[j])))+mathSign+"\\left("+mathNumber(Number(fmt(r.stepSize)))+"\\times ("+mathNumber(Number(fmt(prev.gradient[j])))+")\\right)\\approx "+mathNumber(Number(fmt(r.params[j]))),"Rounded update for "+spec.parameters[j]+" at iteration "+selected+".");
        worked.dataset.updateFormula=String(selected);const label=el("p","Worked update for ");label.append(isML?inlineMath(mlParameter(key,j)):spec.parameters[j]," (rounded):");update.append(label,worked);
        if(r.trials?.length){const log=el("details");log.append(el("summary","Line search · "+r.trials.length+" candidate step"+(r.trials.length===1?"":"s")));
          tableInto(log,["Trial rate","Candidate objective","Decision"],r.trials.map(t=>[fmt(t.stepSize),fmt(t.value),t.accepted?"Accept":"Reduce rate"]));update.append(log)}
      }
      update.append(el("small",key==="kernel"?
        "This analytic gradient uses only the training set. If a step does not reduce the loss enough, the optimizer halves the learning rate and tries again.":
        "Central finite differences use objective evaluations at parameter ± 0.00001. At a parameter limit, the slope uses the current value and the one allowed side. Backtracking halves the proposed learning rate until the improvement criterion holds. Objectives here use exact noiseless circuit probabilities, not sampled shots. Angles are in radians."));
      status.textContent="Iteration "+selected+" of "+last+" · "+spec.objective+": "+fmt(r.value)+(last?"":" · Only the starting point has been evaluated.")+
        (last>=limit?" · This run has reached its "+limit+"-iteration limit, not necessarily the "+(minimizing?"lowest":"highest")+" value; press Restart to begin a new one.":"");
      plot.replaceChildren(chart(rows,spec,selected,chooseRound));
      body.replaceChildren(...rows.map(s=>{
        const tr=el("tr");tr.setAttribute("aria-current",s.iteration===selected?"step":"false");
        const selector=button(String(s.iteration),()=>chooseRound(s.iteration));selector.setAttribute("aria-label","View iteration "+s.iteration);
        cell(tr,"th",selector,"row");
        // A list may wrap between two numbers, never inside one such as -1.260e-5.
        const list=values=>{const box=el("span");values.forEach((v,i)=>{if(i)box.append(", ");box.append(el("span",fmt(v),"op-number"));});return box;};
        cell(tr,"td",list(s.params)).dataset.params=JSON.stringify(s.params);
        for(const v of [fmt(s.value),gapText(s.value),list(s.gradient),s.iteration?fmt(s.stepSize):"—"])cell(tr,"td",v);
        const inspect=button("Inspect circuit",()=>{chooseRound(s.iteration);binding.inspect?.(s.params.slice(),s.iteration,{...config})});
        inspect.setAttribute("aria-label","Inspect circuit at iteration "+s.iteration);cell(tr,"td",inspect);return tr;
      }));
      binding.evidence={context:spec.title+" · iteration "+selected,observation:"Parameters: "+spec.parameters.map((p,i)=>p+"="+(key==="vqe"?angleText(r.params[i]):r.params[i])).join(", ")+
        "; "+spec.objective+" = "+r.value+"; gap to reference: "+gapText(r.value)+". "+(key==="qaoa"?"Depth p="+config.layers+". ":"")+(key==="vqe"?"Trial circuit: "+spec.parameterSummary+". "+(config.hamiltonian?"Hamiltonian: "+spec.equation+". ":""):"")+"Gradient: "+r.gradient.map(fmt).join(", ")+". Accepted rate: "+(prev?r.stepSize:"not yet updated")+"."};
      const customProblem=key==="qaoa"&&(config.problem||(config.graph&&{family:"maxcut",...config.graph}));
      const instance=(config.data?"":examples.find(e=>e.id===config.example)?.title)||"Your designed instance";
      binding.evidence.observation+=(customProblem?" Base example: ":" Instance: ")+instance+".";
      if(isML){
        const mass=spec.inputDomain==="parcel-mass-kg",fields=mass?"kg, label":"radians, label";
        const correct=r.validationPredictions.filter(p=>p.predicted===p.label).length;
        binding.evidence.observation+="\nTraining ("+fields+"): "+labeledInputs(r.predictions,mass)+
          "\nHeld-out ("+fields+"): "+labeledInputs(r.validationPredictions,mass)+
          "\nHeld-out loss (MSE): "+r.validationLoss+
          "\nHeld-out accuracy: "+correct+"/"+r.validationPredictions.length+" ("+fmt(100*r.validationAccuracy)+"%).";
      }
      if(key==="qaoa"||key==="vqe"){
        binding.evidence.observation+="\nInitial angles (rad): "+JSON.stringify(rows[0].params)+". Learning rate: "+initialRate+".";
        if(customProblem)binding.evidence.observation+="\nBuilt problem: "+JSON.stringify(customProblem);
      }
    }
    round.oninput=()=>chooseRound(round.valueAsNumber);
    for(const f of [...starts,rate])f.onchange=()=>execute(restart);
    execute(restart);
  }
  mountExperiment();
}
  return {render,formatParameter:fmt,snapshot:root=>mounted.get(root)?.evidence,program:root=>mounted.get(root)?.program};
})();
if (typeof module !== "undefined") module.exports = OptimizationPanel;
