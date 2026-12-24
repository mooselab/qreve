"use strict";

const Foundation = (() => {
  const K = typeof module !== "undefined" && module.exports ? require("./engine.js") : Ket;
  const entries = [
    {key:"qubit",title:"Qubit states and phase",question:"What can change while both Z probabilities stay the same?",
      intro:"A qubit is the unit of quantum information. Reading it in the computational (Z) basis gives one bit: 0 or 1. Before that reading, a pure qubit is described by two amplitudes. The arrow below shows what its state predicts, not a spinning object.",
      challenge:"Start at the equator. Turn the relative phase from 0° to 180° and watch P(+ in X). Now multiply both amplitudes by i. Which change can a measurement detect?",
      source:"LOG 8490 Lectures 1 and 6. de Wolf, Quantum Computing: Lecture Notes, §1.2."},
    {key:"gates",title:"Gates and circuits",question:"Can you send a state back along its path?",
      intro:"A one-qubit gate is a two-by-two matrix. Each new amplitude is a row of that matrix times the old column of amplitudes. A circuit repeats this rule in time order. With two qubits the column has four amplitudes and a gate is a four-by-four matrix.",
      challenge:"The example applies H then S. Press Play to run it and take shots. Append the inverse of S to undo just the last turn. Then set Qubits to 2 and drop a CX on q1 after the H (q0 controls, q1 is the target): what happens to both arrows?",
      source:"LOG 8490 Lecture 2. de Wolf, Quantum Computing: Lecture Notes, §1.2.3 and Appendix A."},
    {key:"measurement",title:"Measurement and collapse",question:"Is a second reading a second experiment?",
      intro:"A measurement asks a question in a chosen basis. A fresh qubit gives a random answer when it is not a basis state. The qubit left behind is in the state corresponding to the answer.",
      challenge:"Read a fresh |+⟩ in Z. Read that same qubit twice more, then switch to X without preparing another. Compare those odds with measuring X on a fresh |+⟩.",
      source:"LOG 8490 Lectures 1, 2 and 6. de Wolf, Quantum Computing: Lecture Notes, §1.2.2."},
    {key:"entanglement",title:"Entanglement",question:"Can this joint state factor across the selected split?",
      intro:"Build any supported pure-state circuit and inspect a selected wire against the rest. Entanglement depends on both the preparation and the interactions, not on a required target state.",
      challenge:"Compare independent rotations, unequal entanglement and a three-wire circuit. Step before and after a controlled gate, then measure one part and inspect the conditional state.",
      source:"LOG 8490 Lectures 1, 2 and 6. de Wolf, Quantum Computing: Lecture Notes, §1.2."}
  ];
  const gate = (g,q=0) => ({g,q:[q]});
  const zturn = (q,a) => ({g:"rz",q:[q],a});
  const radians = d => d*Math.PI/180;
  const clamp = p => Math.min(1,Math.max(0,p));
  const bases = ["Z","X","Y"];
  const outcomes = {Z:["0","1"], X:["+","−"], Y:["+i","−i"]};
  // Capitalized names act on one wire; lowercase names need two.
  const palette = ["H","X","Y","Z","S","S†","T","T†","RX","RY","RZ","P","cx","cz","cp","crx","cry","crz","swap"];
  const parameterized=name=>["RX","RY","RZ","P","cp","crx","cry","crz"].includes(name);
  const twoWire = name => ["cx","cz","cp","crx","cry","crz","swap"].includes(name);
  function qubit(theta,phi,global=0) {
    const a = Math.cos(radians(theta)/2), b = Math.sin(radians(theta)/2);
    return Float64Array.of(a*Math.cos(radians(global)),a*Math.sin(radians(global)),
      b*Math.cos(radians(global+phi)),b*Math.sin(radians(global+phi)));
  }
  function normalization(divisor) {
    if (!Number.isFinite(divisor) || divisor<=0) throw Error("Choose a positive, finite divisor.");
    const candidate=Float64Array.of(1/divisor,0,0,1/divisor), norm2=K.probabilities(candidate).reduce((s,x)=>s+x,0);
    return {candidate,norm2,valid:Math.abs(norm2-1)<1e-12};
  }
  function blochAngles(r){
    if(r.length!==3||r.some(x=>!Number.isFinite(x))||Math.abs(Math.hypot(...r)-1)>1e-8)throw Error("A pure preparation needs a unit Bloch vector.");
    const radius=Math.hypot(r[0],r[1]),azimuth=Math.atan2(r[1],r[0])*180/Math.PI;
    return {theta:Math.atan2(radius,r[2])*180/Math.PI,
      phi:radius<=Number.EPSILON?null:azimuth<0?azimuth+360:azimuth};
  }
  function stateFromBloch(r){
    const {theta,phi}=blochAngles(r);
    return qubit(theta,phi??0);
  }
  function bell() { return K.evolve(2,[gate("h"),{g:"cx",q:[0,1]}]); }
  function density([x,y,z]) {
    return [[(1+z)/2,0],[x/2,-y/2],[x/2,y/2],[(1-z)/2,0]];
  }
  const purity = r => (1+r.reduce((s,v)=>s+v*v,0))/2;
  function basisOps(q,basis,undo=false) {
    if (basis==="Z") return [];
    if (basis==="X") return [gate("h",q)];
    if (basis!=="Y") throw Error("Unknown measurement basis.");
    return undo ? [gate("h",q),zturn(q,Math.PI/2)] : [zturn(q,-Math.PI/2),gate("h",q)];
  }
  const width = v => Math.log2(v.length/2);
  function binsIn(v,basis,qs) {
    return K.probabilities(K.evolve(width(v),qs.flatMap(q=>basisOps(q,basis)),v));
  }
  function marginal(bins,q) {
    const p = [0,0];
    bins.forEach((v,i)=>{ p[(i>>q)&1]+=v; });
    return p;
  }
  // No measurement can see a global phase. Remove it so that the first amplitude above
  // floating-point residue is real and positive: |+⟩ read as +i in Y is shown as |+i⟩.
  function canonical(v) {
    let j=0;
    while (2*j<v.length && Math.hypot(v[2*j],v[2*j+1])<=1e-12) j++;
    if (2*j>=v.length) return v;
    const m=Math.hypot(v[2*j],v[2*j+1]), c=v[2*j]/m, s=v[2*j+1]/m;
    for (let k=0; k<v.length/2; k++) {
      const re=v[2*k], im=v[2*k+1];
      v[2*k]=re*c+im*s; v[2*k+1]=im*c-re*s;
    }
    v[2*j]=m; v[2*j+1]=0;
    return v;
  }
  // A branch weight is a squared amplitude. Keep the same numerical floor for
  // conditioning, sampling and discarding, including weak entanglement.
  const branchFloor=1e-28;
  function conditional(v,q,basis,bit) {
    // Rotate to the requested basis, project one wire, then return to lab coordinates.
    if (bit!==0 && bit!==1) throw Error("A measurement branch is 0 or 1.");
    const n = width(v), rotated = K.evolve(n,basisOps(q,basis),v);
    const p = marginal(K.probabilities(rotated),q)[bit];
    if (p<branchFloor) throw Error("This outcome has zero probability.");
    for (let i=0; i<rotated.length/2; i++) {
      const k = ((i>>q)&1)===bit ? 1/Math.sqrt(p) : 0;
      rotated[2*i]*=k; rotated[2*i+1]*=k;
    }
    return {state:canonical(K.evolve(n,basisOps(q,basis,true),rotated)),probability:p,bit};
  }
  function measure(v,q,basis,rng=Math.random) {
    const [p0,p1] = marginal(binsIn(v,basis,[q]),q);
    const bit = p1<branchFloor ? 0 : p0<branchFloor ? 1 : Number(rng()>=p0/(p0+p1));
    return conditional(v,q,basis,bit);
  }
  function conditionEnsemble(ens,q,basis,bit){
    const parts=[];let probability=0;
    for(const {w,v} of ens){
      const p=marginal(binsIn(v,basis,[q]),q)[bit];if(p<branchFloor)continue;
      const state=conditional(v,q,basis,bit).state,weight=w*p;probability+=weight;
      const same=parts.find(x=>x.v.every((a,i)=>Math.abs(a-state[i])<1e-12));
      if(same)same.w+=weight;else parts.push({w:weight,v:state});
    }
    if(probability<branchFloor)throw Error("This outcome has zero probability.");
    return {ens:parts.map(x=>({w:x.w/probability,v:x.v})),probability,bit};
  }
  function measureEnsemble(ens,q,basis,rng=Math.random){
    const [p0,p1]=ens.reduce(([a,b],{w,v})=>{
      const [x,y]=marginal(binsIn(v,basis,[q]),q);
      return [a+w*x,b+w*y];
    },[0,0]),u=rng();
    if(!Number.isFinite(u)||u<0||u>=1)throw Error("A random draw must be in [0, 1).");
    const bit=p1<branchFloor?0:p0<branchFloor?1:Number(u>=p0/(p0+p1));
    return conditionEnsemble(ens,q,basis,bit);
  }
  function discardMeasurement(ens,q,basis){
    const result=[];
    for(const bit of [0,1]){
      const p=ens.reduce((s,{w,v})=>s+w*marginal(binsIn(v,basis,[q]),q)[bit],0);
      if(p<branchFloor)continue;
      const branch=conditionEnsemble(ens,q,basis,bit);
      for(const {w,v} of branch.ens)result.push({w:w*branch.probability,v});
    }
    return result;
  }
  function ensembleDensity(ens){
    const d=ens[0].v.length/2,r=Array.from({length:d*d},()=>[0,0]);
    for(const {w,v} of ens)for(let i=0;i<d;i++)for(let j=0;j<d;j++){
      r[i*d+j][0]+=w*(v[2*i]*v[2*j]+v[2*i+1]*v[2*j+1]);
      r[i*d+j][1]+=w*(v[2*i+1]*v[2*j]-v[2*i]*v[2*j+1]);
    }
    return {matrix:r,purity:r.reduce((s,[re,im])=>s+re*re+im*im,0)};
  }
  // The engine operations of one palette gate. q lists its wires; the last one is the target.
  function gateOps(name,q=[0],a) {
    if (!palette.includes(name)) throw Error("Unknown palette gate.");
    if(parameterized(name)&&(!Number.isFinite(a)||Math.abs(a)>1e6))throw Error("Choose a finite angle within +/-1,000,000 radians.");
    if (twoWire(name)) {
      if (q.length!==2 || q[0]===q[1]) throw Error(name.toUpperCase()+" needs two different wires.");
      if(["crx","cry","crz"].includes(name)){
        const target=q[1],rotation=name==="cry"?"ry":"rz",cx={g:"cx",q:[...q]};
        const middle=[{g:rotation,q:[target],a:a/2},cx,{g:rotation,q:[target],a:-a/2},cx];
        return name==="crx"?[gate("h",target),...middle,gate("h",target)]:middle;
      }
      return [{g:name,q:[...q],...(parameterized(name)?{a}:{})}];
    }
    if(parameterized(name))return [{g:name.toLowerCase(),q:[...q],a}];
    const [g,times] = name==="S†" ? ["s",3] : name==="T†" ? ["t",7] : [name.toLowerCase(),1];
    return Array.from({length:times},()=>gate(g,q[q.length-1]));
  }
  const inverse = g => ({"S":"S†","S†":"S","T":"T†","T†":"T"})[g] || g;
  const placed = g => typeof g==="string" ? {name:g,q:[0]} : g;
  function inverseGate(g){return {...g,name:inverse(g.name),q:[...g.q],...(parameterized(g.name)?{a:-g.a}:{})};}
  function applyGate(g,n,initial){
    if(g.name!=="P")return K.evolve(n,gateOps(g.name,g.q,g.a),initial);
    // P differs from RZ by a global phase. Keep it, so the displayed matrix is exactly diag(1, exp(i a)).
    if(!Number.isFinite(g.a)||Math.abs(g.a)>1e6)throw Error("Choose a finite angle within +/-1,000,000 radians.");
    K.check(n,[{g:"rz",q:g.q,a:g.a}]);
    const v=Float64Array.from(initial),c=Math.cos(g.a),s=Math.sin(g.a),mask=1<<g.q[0];
    for(let i=0;i<v.length/2;i++)if(i&mask){const re=v[2*i],im=v[2*i+1];v[2*i]=c*re-s*im;v[2*i+1]=s*re+c*im;}
    return v;
  }
  // States after 0, 1, 2, ... gates of a sequence on n wires. A bare name means that gate on q0.
  function frames(sequence,n=1) {
    const states = [K.evolve(n,[])];
    sequence.map(placed).forEach(g=>states.push(applyGate(g,n,states.at(-1))));
    return states;
  }
  // Odds of every readout of the whole register after the sequence, in one basis on every wire.
  // The index of an outcome is its bit string with q0 as the rightmost bit.
  function readoutOdds(sequence,basis="Z",n=1) {
    if (!bases.includes(basis)) throw Error("Unknown measurement basis.");
    return Array.from(binsIn(frames(sequence,n).at(-1),basis,Array.from({length:n},(_,q)=>q)),clamp);
  }
  // A batch of shots against the exact odds: frequencies, their distance from the exact
  // distribution, and the largest spread that sampling alone gives to a count.
  function shotSummary(counts,odds) {
    const shots=counts.reduce((sum,c)=>sum+c,0);
    if (counts.length!==odds.length || counts.some(c=>!Number.isInteger(c)||c<0) || shots<1) throw Error("Counts are whole numbers, one per outcome, with at least one shot.");
    const freq=counts.map(c=>c/shots);
    return {shots,freq,tvd:freq.reduce((sum,f,i)=>sum+Math.abs(f-odds[i]),0)/2,spread:Math.max(...odds.map(x=>Math.sqrt(shots*x*(1-x))))};
  }
  const mul = ([a,b],[c,d]) => [a*c-b*d,a*d+b*c];
  const add = ([a,b],[c,d]) => [a+c,b+d];
  const pairs = v => Array.from({length:v.length/2},(_,i)=>[v[2*i],v[2*i+1]]);
  // The matrix of one placed gate on an n-wire register, with its adjoint and their product.
  // Each is a list of [re, im] pairs in row order; rows and columns follow the amplitude order.
  function audit(name,q=[0],n=1,a) {
    const D=2**n, columns=Array.from({length:D},(_,j)=>{const v=new Float64Array(2*D);v[2*j]=1;return pairs(applyGate({name,q,a},n,v));});
    const cell=(m,r,c)=>m[r*D+c];
    const u=Array.from({length:D*D},(_,k)=>columns[k%D][Math.floor(k/D)]);
    const dagger=Array.from({length:D*D},(_,k)=>{const [re,im]=cell(u,k%D,Math.floor(k/D));return [re,-im];});
    const product=Array.from({length:D*D},(_,k)=>{
      const r=Math.floor(k/D),c=k%D;let sum=[0,0];
      for (let m=0;m<D;m++) sum=add(sum,mul(cell(dagger,r,m),cell(u,m,c)));
      return sum;
    });
    const identity=Array.from({length:D*D},(_,k)=>[Number(Math.floor(k/D)===k%D),0]);
    const close=(x,y)=>x.every((z,i)=>Math.hypot(z[0]-y[i][0],z[1]-y[i][1])<1e-12);
    return {u,dagger,product,size:D,unitary:close(product,identity),hermitian:close(u,dagger)};
  }

  const fmt = x => Number(x.toFixed(3)).toString();
  // A matrix entry or amplitude within 1e-12 of zero is floating-point residue: print 0.
  const exact = x => Math.abs(x)<=1e-12 ? 0 : x;
  const complex = ([r,i]) => K.format.complex(exact(r),exact(i));
  // Keep matrix and amplitude indices intact; only the labels read q0 first.
  const basisLabels = n => Array.from({length:2**n},(_,i)=>K.display.bits(i,n));
  const ket = v => "["+pairs(v).map(complex).join(", ")+"]ᵀ";
  const matrix = m => {const D=Math.round(Math.sqrt(m.length));return Array.from({length:D},(_,r)=>"[ "+m.slice(r*D,r*D+D).map(complex).join(" , ")+" ]").join("\n");};
  const pct = p => fmt(100*clamp(p))+"%";
  function readoutSummary(odds) {
    // The largest probability can round to 1 even when another branch is resolved.
    const top=odds.indexOf(Math.max(...odds));
    const certain=odds.every((p,i)=>i===top||p<branchFloor);
    const percentages=Array.from(odds,(p,i)=>{
      if(p<branchFloor)return "0%";
      if(certain&&i===top)return "100%";
      const rounded=pct(p);
      if(rounded==="100%")return ">99.999%";
      return rounded==="0%"?(100*p).toExponential(3)+"%":rounded;
    });
    return {top,certain,percentages};
  }
  const xyz = v => "("+v.map(fmt).join(", ")+")";

  function el(tag,cls,text) {
    const node = document.createElement(tag);
    if (cls) node.className=cls;
    if (text!==undefined) {if(typeof QuantumMath!=="undefined")QuantumMath.setText(node,text);else node.textContent=text;}
    return node;
  }
  const p = text => el("p","",text);
  function group(parent,cls) {
    const box = el("div",cls); parent.append(box); return box;
  }
  function button(parent,text,fn) {
    const b = el("button","",text); b.type="button"; b.onclick=fn; parent.append(b); return b;
  }
  function select(parent,title,options,fn) {
    const label = el("label","fd-select",title), s = el("select");
    for (const key of options) { const o=el("option","",key); o.value=key; s.append(o); }
    s.onchange=()=>fn(s.value); label.append(s); parent.append(label); return s;
  }
  function slider(parent,title,min,max,value,fn) {
    const label=el("label","fd-slider"), caption=el("span","",title), val=el("span","fd-degree"), s=el("input");
    s.type="range"; s.min=min; s.max=max; s.step=1;
    label.append(caption,val,s); parent.append(label);
    function set(x) { s.value=String(x); val.textContent=x+"°"; s.setAttribute("aria-valuetext",x+(x===1?" degree":" degrees")); }
    s.oninput=()=>{set(Number(s.value));fn(Number(s.value));};
    set(value); return {set,input:s};
  }
  // Labels are set in capitals by CSS. Greek letters, the trace Tr, wire names and kets keep
  // their case: a capital ρ would read as the Latin P that denotes probabilities.
  const keepCase=/Tr\([^)]*\)|[\u0370-\u03ff][\u2080-\u2089\u00b2]*|\bq\d+\b|\|[^|\u27e9]*\u27e9/g;
  function caps(node,text) {
    let at=0;
    node.replaceChildren();
    for (const m of text.matchAll(keepCase)) {
      if (m.index>at) node.append(text.slice(at,m.index));
      node.append(el("span","fd-math",m[0]));
      at=m.index+m[0].length;
    }
    if (at<text.length) node.append(text.slice(at));
    return node;
  }
  // A reading: its label and its value. A tag added to the label says which state the value
  // describes when a page shows two (for example before and after keeping a result).
  function readout(parent,title) {
    const item=el("div","fd-reading"), term=caps(el("dt"),title), value=el("dd");
    item.append(term,value); parent.append(item);
    let shown="";
    return (text,tag="")=>{
      if(typeof text!=="string")value.replaceChildren(text);
      else if(typeof QuantumMath!=="undefined")QuantumMath.setText(value,text);
      else value.textContent=text;
      if (tag!==shown) {shown=tag;caps(term,title+(tag?" · "+tag:""));}
    };
  }
  function plot(parent,name,draw,options={}) {
    const figure=el("figure","fd-figure"), caption=caps(el("figcaption","fd-cap"),name),
      canvas=el("div","fd-sphere"), coords=el("div","fd-coordinates");
    figure.append(caption,canvas,coords); parent.append(figure);
    let shown="";
    return (v,trail=[],tag="")=>{
      if (tag!==shown) {shown=tag;caps(caption,name+(tag?" · "+tag:""));}
      draw(canvas,{...options,vector:v,previous:trail.at(-2),trail,label:name+(tag?", "+tag:"")});
      coords.textContent="(X, Y, Z) = "+xyz(v)+"   ·   length "+fmt(Math.hypot(...v));
    };
  }
  // Fold formulas and definitions away without removing them from the page.
  function more(parent,title,...paragraphs) {
    const box=el("details","fd-more");box.append(el("summary","",title),...paragraphs.map(p));parent.append(box);return box;
  }
  const gcd=(a,b)=>b?gcd(b,a%b):a;
  // Degrees as the multiple of pi used on the lecture slides.
  function radians_(deg) {
    if (!Number.isInteger(deg)) return fmt(radians(deg))+" rad";
    if (!deg) return "0";
    const g=gcd(deg,180), num=deg/g, den=180/g;
    return (num===1?"":num)+"π"+(den===1?"":"/"+den);
  }
  function remember(trail,v) {
    if (!trail.length || v.some((x,i)=>Math.abs(x-trail.at(-1)[i])>1e-8)) trail.push(v);
    if (trail.length>32) trail.shift();
  }
  // These boxes scroll sideways when the window is narrow. Each one says so while part of it is hidden.
  const SCROLL_BOXES=".fd-watch,.qm-equation,.vqe-gradient-math,.qi-math-scroll,.qc-math-scroll,.chart-scroll,.run-table,.dv-table,.ml-table,.ns-table,.sv-scroll,.sl-scroll,.practice-table,.qb-vector-row,.qi-table-scroll,.or-scroll,.op-scroll,.oc-table-scroll,.sp-outcome-chart,.cwb-gate-matrix,#history-rows";
  const updateHints=boxes=>{
    // The blank padding at the right end of the box or of its last table column is not hidden content.
    const blank=node=>node?parseFloat(getComputedStyle(node).paddingRight):0;
    const cut=boxes.map(box=>box.scrollWidth>box.clientWidth+Math.max(1,blank(box)+blank(box.querySelector("tr>:last-child"))));
    boxes.forEach((box,i)=>box.classList.toggle("fd-scroll-hint",cut[i]));
  };
  const mathResize=typeof ResizeObserver==="undefined"?null:new ResizeObserver(entries=>{
    // The hint itself changes the box height. Apply it outside the resize callback.
    requestAnimationFrame(()=>updateHints(entries.map(entry=>entry.target).filter(box=>box.isConnected)));
  });
  // Check new boxes before they are painted, so the hint does not blink when a step redraws the page.
  if(mathResize)new MutationObserver(records=>{
    const boxes=new Set();
    for(const {addedNodes} of records)for(const node of addedNodes)if(node.nodeType===1&&node.isConnected){
      const own=node.closest(SCROLL_BOXES);if(own)boxes.add(own);
      node.querySelectorAll(SCROLL_BOXES).forEach(box=>boxes.add(box));
    }
    boxes.forEach(box=>mathResize.observe(box));
    if(boxes.size)updateHints([...boxes]);
  }).observe(document.documentElement,{childList:true,subtree:true});
  function watchMath(box){if(mathResize){box.classList.add("fd-watch");mathResize.observe(box);}return box;}
  function equation(content,label){
    const box=el("div","qm-equation");box.append(QuantumMath.math(content,label,true));return watchMath(box);
  }
  function workedEquation(source,label){
    const box=el("div","qm-equation qm-worked-equation");box.append(QuantumMath.tex(source,label,true));return watchMath(box);
  }
  function stateFormula(v,n){
    const M=QuantumMath,terms=[];
    pairs(v).forEach((z,i)=>{
      if(Math.hypot(...z)<1e-10)return;
      const negative=complex(z).startsWith("−"),factor=complex(negative?z.map(x=>-x):z);
      if(negative)terms.push(M.op("−"));else if(terms.length)terms.push(M.op("+"));
      if(factor!=="1")terms.push(factor.includes(" + ")||factor.includes(" − ")?M.row(M.op("("),M.scalar(factor),M.op(")")):M.scalar(factor));
      terms.push(M.ket(K.display.bits(i,n)));
    });
    return M.row(M.ket("ψ"),M.op("="),...terms);
  }
  function qubitFormula(){
    const M=QuantumMath,half=()=>M.fraction(M.id("θ"),M.num(2));
    return M.row(M.ket("ψ"),M.op("="),M.call("cos",half()),M.ket(0),M.op("+"),M.phase(M.row(M.id("i",true),M.id("φ"))),M.call("sin",half()),M.ket(1));
  }
  function formulaCards(parent,cards){
    const grid=el("div","qm-formula-cards");
    for(const [title,formula,description] of cards){const box=el("section","qm-formula-card");box.append(el("h4","",title),equation(formula(),title),p(description));grid.append(box);}
    parent.append(grid);
  }

  // Keep notes tied to the rendered lesson, not the editor hints or typeset math.
  const summaries=new WeakMap();
  function registerEvidence(page,read){summaries.set(page,read);}
  function evidence(root){return summaries.get(root.firstElementChild)?.()??"";}
  function circuitSummary(n,sequence){
    const editor=typeof module!=="undefined"&&module.exports?require("./editor.js"):CircuitEditor;
    const gates=sequence.map(op=>(op.name??op.g).toUpperCase()+(op.a==null?"":"("+editor.angleText(op.a,6).replace(/ rad$/,"")+")")+" "+op.q.map(q=>"q"+q).join(","));
    return "Circuit ("+n+(n===1?" qubit":" qubits")+"): "+(gates.join("; ")||"no gates");
  }
  function qubitPage(ui) {
    let theta=90, phi=0, g=0, mixed=false, last="start";
    const trail=[], show=plot(ui.figures,"Single-qubit state",ui.draw);
    const ts=slider(ui.controls,"Polar angle θ (angle from |0⟩)",0,180,theta,x=>{theta=x;last="theta";update();});
    const ps=slider(ui.controls,"Relative phase φ (longitude)",0,360,phi,x=>{phi=x;last="phi";update();});
    const actions=group(ui.controls,"fd-actions");
    const global=button(actions,"Multiply both amplitudes by i",()=>{g=(g+90)%360;last="global";update();});
    const dephase=button(actions,"Remove Z coherence",()=>{mixed=!mixed;last=mixed?"mixed":"coherent";update();});
    // 0.6|0> + 0.8|1> is the lecture's first numerical example: theta = 2 atan(0.8 / 0.6).
    const landmarks=[["|0⟩",0,0],["|1⟩",180,0],["|+⟩",90,0],["|−⟩",90,180],["|+i⟩",90,90],["|−i⟩",90,270],["0.6|0⟩ + 0.8|1⟩",2*Math.atan2(.8,.6)*180/Math.PI,0]];
    const points=group(ui.figures,"fd-landmarks");points.setAttribute("role","group");points.setAttribute("aria-label","Prepare a reference state");
    points.append(el("span","","Prepare a state"));
    for(const [name,polar,phase] of landmarks)button(points,name,()=>prepareState(polar,phase));
    function prepareState(polar,phase) {theta=polar;phi=phase;g=0;mixed=false;last="prepare";trail.length=0;ts.set(Math.round(theta*100)/100);ps.set(phi);update();}
    function prepareEquator(phase) {prepareState(90,phase);}
    button(actions,"Reset to |+⟩",()=>prepareEquator(0));
    const exercise=el("details","fd-exercise");
    exercise.append(el("summary","","Try it: normalize [1, i]ᵀ"),p("Probabilities must add to 1. Try a divisor d for both entries. The sphere keeps its current state until you prepare a valid column."));
    ui.controls.append(exercise);
    const divisor=select(exercise,"Divide both entries by",["1","√2","2"],check);
    const feedback=p("");feedback.setAttribute("role","status");exercise.append(feedback);
    const prepare=button(exercise,"Prepare this column",()=>prepareEquator(90));
    function check() {
      const {candidate,norm2,valid}=normalization(divisor.value==="√2"?Math.SQRT2:Number(divisor.value));
      prepare.disabled=!valid;
      feedback.textContent=ket(candidate)+"   ·   squared norm = "+fmt(norm2)+
        (valid?". Normalized: ready to prepare.":". Not a state: the squared magnitudes must sum to 1.");
    }
    check();
    const changed=readout(ui.results,"What just changed?"), amps=readout(ui.results,"State in the computational (Z) basis"),
      formula=readout(ui.results,"From the angles"), norm=readout(ui.results,"Normalization"),
      odds=readout(ui.results,"Two measurement predictions"), rho=readout(ui.results,"Density matrix ρ"),
      pure=readout(ui.results,"Purity Tr(ρ²)");
    ui.explain.append(p("Read the sphere like a compass: north always reads 0 in the computational (Z) basis, south always reads 1, and any point on the equator gives both equally often. X and Y are other questions you can ask of fresh copies. A shorter arrow means a mixed state, not a smaller chance of getting an answer."),
      p("Superposition means that more than one amplitude is nonzero in the chosen basis. Both |+⟩ and |−⟩ have equal Z probabilities; unlike a coin toss between |0⟩ and |1⟩, each has a definite X outcome because its two amplitudes can interfere. The coin toss has the same Z statistics and no off-diagonal terms in ρ: purity, which does not depend on the basis, tells the two apart."));
    const definitions=more(ui.explain,"Formulas and definitions",
      "A pure qubit has two complex amplitudes: α for |0⟩ and β for |1⟩. The polar angle θ is from 0 to π; the relative phase φ is from 0 to 2π.");
    const M=QuantumMath;
    formulaCards(definitions,[
      ["State from the Bloch angles",qubitFormula,"The first coefficient is α; the second is β. The phase factor belongs to β, so φ changes the phase of |1⟩ relative to |0⟩."],
      ["Global phase",()=>M.row(M.ket("ψ′"),M.op("="),M.phase(M.row(M.id("i",true),M.id("g"))),M.ket("ψ")),"Multiplying both amplitudes by the same phase changes their written values, but no measurement prediction. It does not rotate the Bloch arrow."],
      ["Squared magnitude",()=>M.row(M.power(M.row(M.op("|"),M.id("a"),M.op("+"),M.id("b"),M.id("i",true),M.op("|")),M.num(2)),M.op("="),M.power(M.id("a"),M.num(2)),M.op("+"),M.power(M.id("b"),M.num(2))),"For real a and b, this gives the probability weight of the amplitude a + bi. A normalized qubit satisfies |α|² + |β|² = 1."]
    ]);
    definitions.append(p(
      "A statevector is a column of complex amplitudes, one per possible bit string. A pure register of n qubits has 2ⁿ entries. Read displayed bits left to right as q0, q1, and so on. The two-qubit matrix columns follow the labelled order "+basisLabels(2).join(", ")+". Squaring each magnitude gives its measurement probability, but probabilities alone discard the relative phases.",
    ),p("Removing coherence means preparing 0 or 1 at random with the same Z probabilities. It averages states, not amplitudes. At the equator this puts the point at the center; at a pole nothing changes."));
    const notes={
      start:"Nothing yet. Move a slider or press a button, then read this line.",
      prepare:"A reference state was prepared: read its amplitudes, its arrow and its two predictions together.",
      theta:()=>"The polar angle moved the weight between |0⟩ and |1⟩: P(0) = cos²(θ/2) is now "+pct(Math.cos(radians(theta)/2)**2)+".",
      phi:()=>theta===0||theta===180?"At a pole one amplitude is zero, so a relative phase has nothing to act on: no prediction changes.":
        phi===0||phi===360?"0° and 360° are the same relative phase. They give identical X, Y and Z predictions.":
        "The relative phase turned the arrow around the Z axis. Compare (X, Y) as a pair. The Z odds did not change; the X and Y predictions did.",
      global:"Both amplitudes were multiplied by i (a global phase). The column changed; the arrow, the density matrix and every prediction did not.",
      mixed:()=>theta===0||theta===180?"At a pole the qubit is already |0⟩ or |1⟩, so there is no coherence to remove: the arrow and every prediction stay the same.":
        "Coherence removed: the Z odds are unchanged, but X now reads 50/50 and the arrow sits on the Z axis. This is a classical mixture, like tossing a coin between |0⟩ and |1⟩.",
      coherent:()=>theta===0||theta===180?"Coherent preparation restored. At a pole nothing changes: there is no relative phase to bring back.":
        "Coherent preparation restored: the same Z odds, with a definite relative phase again."
    };
    function update() {
      const v=qubit(theta,phi,g), probs=K.probabilities(v), r=K.bloch(v,0);
      if (mixed) { r[0]=0; r[1]=0; }
      remember(trail,r);show(r,trail);
      ps.input.disabled=mixed; global.disabled=mixed;
      dephase.textContent=mixed?"Restore coherent preparation":"Remove Z coherence";
      dephase.setAttribute("aria-pressed",String(mixed));
      changed(typeof notes[last]==="function"?notes[last]():notes[last]);
      // The mix of |0⟩ and |1⟩ has odds for each state and no amplitudes. At a pole it has one member and stays pure.
      const pole=purity(r)>1-1e-12, member=qubit(theta,0);
      amps(!mixed ? "[α, β]ᵀ = "+ket(v)+"   ·   global phase "+g+"°" : pole ?
        "At a pole the mixture always prepares the same state, so it is still pure: [α, β]ᵀ = "+ket(member)+"." :
        "A mixture of |0⟩ ("+pct(probs[0])+" of the preparations) and |1⟩ ("+pct(probs[1])+"). No single column [α, β]ᵀ describes it.");
      if(mixed)formula("θ = "+radians_(theta)+" sets how often each state is prepared: |0⟩ with p₀ = cos²(θ/2) = "+pct(probs[0])+
          ", |1⟩ with p₁ = sin²(θ/2) = "+pct(probs[1])+". φ plays no part: this mix of |0⟩ and |1⟩ has no relative phase."+(pole?"\n"+K.format.state(member,1):""));
      else{const box=el("div");box.append(p("θ = "+radians_(theta)+", φ = "+radians_(phi)),equation(qubitFormula(),"Pure qubit state from the Bloch angles"),p(K.format.state(qubit(theta,phi),1)));formula(box);}
      norm((mixed?"p₀ + p₁":"|α|² + |β|²")+" = "+fmt(probs[0])+" + "+fmt(probs[1])+" = "+fmt(probs[0]+probs[1]));
      odds("P(0 in Z) = "+pct(probs[0])+"   ·   P(+ in X) = "+pct((1+r[0])/2));
      rho(matrix(density(r))); pure(Number(purity(r).toPrecision(6))+"   ·   1 is pure; below 1 is mixed");
      registerEvidence(ui.page,()=>[
        "Preparation: θ = "+radians_(theta)+(mixed?"; Z coherence removed":", φ = "+radians_(phi)+"; global phase "+g+"°"),
        mixed?"Mixture in Z: |0⟩ "+pct(probs[0])+", |1⟩ "+pct(probs[1]):"[α, β]ᵀ = "+ket(v),
        "P(0 in Z) = "+pct(probs[0])+"; P(+ in X) = "+pct((1+r[0])/2)+"; purity = "+Number(purity(r).toPrecision(6))
      ].join("\n"));
    }
    update();
  }

  function gatesPage(ui, options={}) {
    let n=1, program=[{name:"H",q:[0]},{name:"S",q:[0]}], index=2, selected="H", timer=null, running=false, editing=true, basis="Z", run=null;
    let inspectorSource="circuit",angleTransaction=false,angleInvalid=false;
    const paletteAngles=Object.fromEntries(palette.filter(parameterized).map(name=>[name,Math.PI/2]));
    const history=[],limit=options.maxOps||16,maxShots=100000,maxQubits=options.maxQubits||2;
    let controlWire=0,lastSignature="";
    const shows=[plot(ui.figures,"Gate sequence · q0",ui.draw),plot(ui.figures,"Gate sequence · q1",ui.draw)];
    const second=ui.figures.lastElementChild;
    const layout=el("div","fd-gate-layout"),card=el("section","board fd-gate-card"),inspector=el("aside","fd-gate-inspector");
    card.setAttribute("aria-label","Circuit workspace");inspector.setAttribute("aria-label","Selected gate matrix");layout.append(card,inspector);ui.lab.before(layout);
    const head=group(card,"board-head"),title=group(head,""),counter=el("span","fd-frame");
    title.append(el("p","eyebrow","Circuit workspace"),el("h3","","Gate sequence"));head.append(counter);
    const modes=group(head,"toggle");modes.setAttribute("role","group");modes.setAttribute("aria-label","Circuit interaction");
    const inspect=button(modes,"Inspect",()=>mode(false)),editMode=button(modes,"Edit",()=>mode(true));
    function mode(value) {editing=value;angleTransaction=false;notice.textContent="";clearAngleError();update();}
    const shelf=group(card,"fd-gate-shelf");
    const sizes=group(shelf,"fd-gate-size");sizes.setAttribute("role","group");sizes.setAttribute("aria-label","Number of qubits");
    sizes.append(el("span","fd-gate-label","Qubits"));
    const sizeButtons=Array.from({length:maxQubits},(_,i)=>i+1).map(k=>{const b=button(sizes,String(k),()=>resize(k));b.setAttribute("aria-label",k+(k===1?" qubit":" qubits"));return b;});
    const controlLabel=el("label","fd-control-wire","Control / partner "),controlSelect=el("select");
    controlSelect.setAttribute("aria-label","Control or partner wire");controlLabel.append(controlSelect);shelf.append(controlLabel);
    controlSelect.onchange=()=>{controlWire=Number(controlSelect.value);update();};
    shelf.append(el("span","fd-gate-label","Gate palette"));
    const paletteBox=group(shelf,"fd-gate-palette"),board=group(card,"fd-gate-board");
    const runbar=group(card,"fd-gate-run"),actions=group(card,"fd-gate-actions"),notice=el("p","fd-gate-notice");
    notice.setAttribute("role","status");card.append(notice);
    const panel=el("section","fd-run");panel.setAttribute("aria-label","Measurement results");panel.setAttribute("aria-live","polite");card.append(panel);
    const wires=()=>Array.from({length:n},(_,q)=>q);
    const outcomeLabels=(b,k)=>basisLabels(k).map(bits=>"|"+[...bits].map(bit=>outcomes[b][bit]).join(b==="Y"?", ":"")+"⟩");
    // A two-wire gate dropped on wire q takes the other wire as its control (or partner).
    const wiresFor=(name,q)=>twoWire(name)?[n===2?1-q:controlWire===q?(q+1)%n:controlWire,q]:[q];
    const gateLabel=g=>(!twoWire(g.name)?g.name+(n>1?"(q"+g.q[0]+")":""):
      g.name.toUpperCase()+(g.name==="cx"||g.name.startsWith("cr")?"(q"+g.q[0]+"→q"+g.q[1]+")":"(q"+Math.min(...g.q)+", q"+Math.max(...g.q)+")"))+
      (parameterized(g.name)?"("+CircuitEditor.angleText(g.a)+")":"");
    function exportProgram(){
      let column=0;const ops=[];
      for(const group of CircuitEditor.columns(program)){
        const lanes=group.map(i=>gateOps(program[i].name,program[i].q,program[i].a));
        // A decomposed gate has several elementary checkpoints. Keep their
        // original order; never label its dependent sub-gates as parallel.
        if(lanes.every(g=>g.length===1)){
          lanes.forEach(g=>ops.push({...g[0],column}));column++;
        }else for(const lane of lanes)for(const op of lane)ops.push({...op,column:column++});
      }
      return {n,ops};
    }
    function stop() {clearTimeout(timer);running=false;}
    function clearAngleError(){angleInvalid=false;angleError.textContent="";angleInput.removeAttribute("aria-invalid");}
    function seek(i) {stop();index=i;inspectorSource="circuit";angleTransaction=false;clearAngleError();update();}
    function snapshot() {history.push({program,index,n});if(history.length>32)history.shift();}
    function edit(sequence,step) {snapshot();program=sequence;notice.textContent="";seek(step);}
    function resize(k) {
      if(!editing || k===n)return;
      const blocked=program.findIndex(g=>g.q.some(w=>w>=k));
      if(blocked!==-1){notice.textContent="Gate "+(blocked+1)+" still uses "+program[blocked].q.filter(q=>q>=k).map(q=>"q"+q).join(", ")+". Move or delete it before removing that wire.";return;}
      snapshot();n=k;notice.textContent="";seek(index);
    }
    function place(slot,g,placement) {
      if(program.length>=limit){notice.textContent="All "+limit+" frames are in use. Delete a gate before inserting another.";return;}
      try{const arranged=CircuitEditor.arrange(program,g,placement||{slot});edit(arranged.ops,arranged.index+1);}
      catch(err){notice.textContent=err.message;}
    }
    function insert(slot,q,name,placement) {
      if(!editing || !Number.isInteger(q) || q<0 || q>=n || !palette.includes(name))return;
      const parameter=parameterized(name)?{a:paletteAngles[name]}:{};
      if(!twoWire(name) || n>1){place(slot,{name,q:wiresFor(name,q),...parameter},placement);return;}
      // A two-wire gate placed on a single wire brings its second wire with it.
      if(program.length>=limit){notice.textContent="All "+limit+" frames are in use. Delete a gate before inserting another.";return;}
      let arranged;
      try{arranged=CircuitEditor.arrange(program,{name,q:[1-q,q],...parameter},placement||{slot});}
      catch(err){notice.textContent=err.message;return;}
      snapshot();n=2;program=arranged.ops;
      notice.textContent=name.toUpperCase()+" acts on two wires, so wire q1 was added"+(name==="cx"?": q1 is the control and q0 the target. Drag the gate onto q1 to exchange them.":".");
      seek(arranged.index+1);
    }
    function move(from,slot,q,placement) {
      if(!editing || !Number.isInteger(q) || q<0 || q>=n)return;
      const g=program[from],target=placement?.wires??CircuitEditor.retarget(g.q,q);
      try{const arranged=CircuitEditor.arrange(program,{...g,q:target},{...(placement||{slot}),from});edit(arranged.ops,arranged.index+1);}
      catch(err){notice.textContent=err.message;}
    }
    function remove(from) {
      if(!editing||!Number.isInteger(from)||from<0||from>=program.length)return;
      edit([...program.slice(0,from),...program.slice(from+1)],from);
    }
    const shotCount=()=>{const k=Number(shotsInput.value);return shotsInput.value.trim()!==""&&Number.isInteger(k)&&k>=1&&k<=maxShots?k:null;};
    // One batch: every shot prepares |0…0⟩ again, applies the whole sequence and reads every wire once.
    function take() {
      if(options.sampling===false){update();return;}
      const shots=shotCount();
      if (shots===null) {run=null;notice.textContent="Shots must be a whole number from 1 to "+maxShots.toLocaleString("en-US")+".";update();return;}
      const odds=readoutOdds(program,basis,n);
      run={program,n,basis,odds,counts:K.sample(odds,shots)};notice.textContent="";update();
    }
    const play=button(runbar,"",()=>{
      if (running) {stop();update();return;}
      if (shotCount()===null) {take();shotsInput.focus();return;}
      run=null;notice.textContent="";inspectorSource="circuit";angleTransaction=false;
      if (index>=program.length) index=0;
      if (!program.length) {take();return;}
      running=true;update();
      const advance=()=>{
        if (!ui.active()) {stop();return;}
        index++;
        if (index>=program.length) {stop();take();return;}
        update();timer=setTimeout(advance,650);
      };
      timer=setTimeout(advance,650);
    });
    play.className="fd-play";
    const back=button(runbar,"Previous frame",()=>seek(index-1));
    const next=button(runbar,"Next frame",()=>seek(index+1));
    const shotsLabel=el("label","fd-shots","Shots"),shotsInput=el("input");
    shotsInput.type="number";shotsInput.min=1;shotsInput.max=maxShots;shotsInput.step=1;shotsInput.value=100;shotsInput.inputMode="numeric";
    shotsInput.title="How many times the whole circuit is prepared, run and measured: 1 to "+maxShots.toLocaleString("en-US");
    shotsInput.oninput=()=>{stop();run=null;notice.textContent="";update();};
    shotsLabel.append(shotsInput);runbar.append(shotsLabel);
    const basisLabel=el("label","fd-basis"),basisCaption=el("span","","Read q0 in"),basisSelect=el("select");
    for (const b of bases) {const o=el("option","",b+" basis");o.value=b;basisSelect.append(o);}
    basisSelect.onchange=()=>{stop();basis=basisSelect.value;run=null;update();};
    basisLabel.append(basisCaption,basisSelect);runbar.append(basisLabel);
    if(options.sampling===false){shotsLabel.hidden=true;basisLabel.hidden=true;panel.hidden=true;}
    const inv=button(actions,"Append inverse",()=>{const g=program[index-1];if(editing&&g)place(index,inverseGate(g));});
    inv.title="Place the selected gate's inverse immediately after it; later gates stay in place.";
    const del=button(actions,"Delete selected",()=>remove(index-1));
    const undo=button(actions,"Undo edit",()=>{const previous=history.pop();program=previous.program;n=previous.n;notice.textContent="";seek(previous.index);});
    const reset=button(actions,"Reset circuit to |0⟩",()=>edit([],0));
    const matrixTitle=el("h3"),matrixContext=p(""),angleBox=el("div","fd-angle-controls"),angleLabel=el("label","","Angle in radians"),angleInput=el("input"),angleSlider=el("input"),angleValue=el("output"),angleError=p("");
    const symbolic=el("div","fd-symbolic-matrix"),numeric=el("div","fd-numeric-matrix"),matrixNote=p(""),matrixChecks=p("");
    angleInput.type="text";angleInput.value="pi/2";angleInput.autocomplete="off";angleInput.spellcheck=false;angleInput.setAttribute("data-gate-angle","");angleInput.setAttribute("aria-label","Gate angle in radians");
    angleSlider.type="range";angleSlider.step=String(Math.PI/180);angleSlider.setAttribute("aria-label","Adjust gate angle");angleSlider.setAttribute("data-gate-angle-slider","");
    angleError.setAttribute("role","status");angleError.className="fd-angle-error";
    angleInput.placeholder="pi/2 or 0.7";
    angleLabel.append(angleInput);angleBox.append(angleLabel,p("Type pi/2, 3*pi/4, or a decimal; or use the slider below."),angleSlider,angleValue);
    const presets=group(angleBox,"fd-angle-presets");
    for(const [label,value] of [["−π",-Math.PI],["−π/2",-Math.PI/2],["0",0],["π/4",Math.PI/4],["π/2",Math.PI/2],["π",Math.PI]])button(presets,label,()=>{angleTransaction=false;changeAngle(value);angleTransaction=false;});
    inspector.append(el("p","fd-inspector-kicker","Gate inspector"),matrixTitle,matrixContext,angleBox,angleError,symbolic,numeric,matrixChecks,matrixNote);
    function inspectedGate(){return inspectorSource==="palette"?{name:selected,q:twoWire(selected)?[0,1]:[0],...(parameterized(selected)?{a:paletteAngles[selected]}:{})}:program[index-1];}
    // Accept the editor's compact notation without relaxing the QASM grammar.
    const parseEditorAngle=text=>K.angleValue(text.replace(/−/g,"-").replace(/(\d)\s*π/g,"$1*pi").replace(/π/g,"pi"));
    function editableAngle(a){
      const label=CircuitEditor.angleText(a,17).replace(/ rad$/,"");
      return parseEditorAngle(label)===a?label:String(a);
    }
    function changeAngle(a,typing=false){
      const g=inspectedGate();if(!g||!parameterized(g.name)||!editing)return;
      if(!Number.isFinite(a)||Math.abs(a)>1e6)throw Error("Use a finite angle within +/-1,000,000 radians.");
      stop();angleInvalid=false;angleError.textContent="";angleInput.removeAttribute("aria-invalid");
      if(inspectorSource==="palette")paletteAngles[g.name]=a;
      else if(g.a!==a){if(!angleTransaction)snapshot();angleTransaction=true;program=program.map((op,i)=>i===index-1?{...op,a}:op);run=null;}
      if(!typing)angleInput.value=editableAngle(a);
      update();
    }
    angleInput.oninput=()=>{
      try{changeAngle(parseEditorAngle(angleInput.value),true);}
      catch(e){stop();angleInvalid=true;angleError.textContent="Not applied: "+e.message;angleInput.setAttribute("aria-invalid","true");update();}
    };
    angleInput.onchange=()=>{angleTransaction=false;};
    angleSlider.oninput=()=>changeAngle(Number(angleSlider.value));angleSlider.onchange=()=>{angleTransaction=false;};
    function showInspector(){
      const g=inspectedGate();
      if(!g){matrixTitle.textContent="Choose a gate";matrixContext.textContent="Click a palette gate to preview its matrix, or a placed gate to inspect and edit it.";angleBox.hidden=true;symbolic.replaceChildren();numeric.replaceChildren();matrixNote.textContent=matrixChecks.textContent="";return;}
      QuantumMath.setText(matrixTitle,g.name.toUpperCase());
      matrixContext.textContent=inspectorSource==="palette"?
        "Palette preview. "+(parameterized(g.name)?"Changing this angle sets the next gate you drop; the circuit is unchanged.":"The circuit is unchanged.")+
        (/^c(x|r[xyz])$/i.test(g.name)?" This matrix has control q0 and target q1. The wire you drop the gate on becomes the target.":""):
        "Circuit gate "+index+" on "+g.q.map(q=>"q"+q).join(", ")+"."+(parameterized(g.name)?" In Edit mode, changing its angle updates this gate and clears old shot results.":"");
      angleBox.hidden=!parameterized(g.name);
      for(const control of angleBox.querySelectorAll("input,button"))control.disabled=!editing;
      if(parameterized(g.name)){
        if(document.activeElement!==angleInput&&!angleInvalid)angleInput.value=editableAngle(g.a);
        const range=Math.max(2*Math.PI,Math.ceil(Math.abs(g.a)/Math.PI)*Math.PI);angleSlider.min=String(-range);angleSlider.max=String(range);angleSlider.value=String(g.a);
        const compact=x=>Number(x.toPrecision(6));
        angleValue.textContent=compact(g.a)+" rad ≈ "+compact(g.a*180/Math.PI)+"°";
      }
      const size=twoWire(g.name)?2:1,ordered=[...g.q].sort((a,b)=>a-b),qs=g.q.map(q=>ordered.indexOf(q)),m=audit(g.name,qs,size,g.a),M=QuantumMath;
      const entries=Array.from({length:m.size},(_,r)=>m.u.slice(r*m.size,(r+1)*m.size).map(complex));
      const box=equation(M.matrix(entries),g.name.toUpperCase()+" matrix, rows "+entries.map(r=>r.join(", ")).join("; "));
      if(size===1&&parameterized(g.name)&&m.u.some(([re,im])=>re&&im))box.className+=" fd-complex-matrix";
      numeric.replaceChildren(el("h4","",parameterized(g.name)?"Matrix at this angle":"Gate matrix"),box);
      numeric.dataset.gateMatrix=JSON.stringify(m.u);numeric.dataset.gateAngle=String(g.a??"");numeric.dataset.gateName=g.name;
      matrixChecks.textContent="";QuantumMath.setText(matrixChecks,"Unitary: U†U = I "+(m.unitary?"✓":"✗")+" · Hermitian: U† = U "+(m.hermitian?"yes":"no"));
      const axes="Rows and columns: "+outcomeLabels("Z",size).join(", ");
      matrixNote.textContent=axes+(size===1?" on the selected wire. This is the local 2 × 2 gate; other wires are unchanged.":". Read each label from left to right: "+ordered.map(q=>"q"+q).join(", ")+". Other wires are unchanged.");
      showSymbolicMatrix(symbolic,{...g,q:qs});
    }
    function showSymbolicMatrix(host,g){
      host.replaceChildren();if(!parameterized(g.name))return;
      const M=QuantumMath,half=()=>M.fraction(M.id("θ"),M.num(2)),c=()=>M.call("cos",half()),s=()=>M.call("sin",half()),minus=x=>M.row(M.op("−"),x);
      const imaginary=x=>M.row(M.id("i",true),x),zero=()=>M.num(0),one=()=>M.num(1);
      const rotation=name=>name.endsWith("X")?[[c(),minus(imaginary(s()))],[minus(imaginary(s())),c()]]:name.endsWith("Y")?[[c(),minus(s())],[s(),c()]]:
        [[M.phase(minus(imaginary(half()))),zero()],[zero(),M.phase(imaginary(half()))]];
      let rows;
      if(g.name==="P")rows=[[one(),zero()],[zero(),M.phase(imaginary(M.id("θ")))]];
      else if(g.name==="cp")rows=Array.from({length:4},(_,r)=>Array.from({length:4},(_,c)=>r!==c?zero():r===3?M.phase(imaginary(M.id("θ"))):one()));
      else if(g.name.startsWith("cr")){
        const base=rotation(g.name.toUpperCase().slice(1)),control=1<<g.q[0],target=1<<g.q[1];
        rows=Array.from({length:4},(_,r)=>Array.from({length:4},(_,c)=>!(c&control)?r===c?one():zero():(r&control)&&(r&~target)===(c&~target)?base[Number(!!(r&target))][Number(!!(c&target))]:zero()));
      }else rows=rotation(g.name);
      host.append(el("h4","","How the parameter enters"),equation(M.row(M.call(g.name.toUpperCase(),M.id("θ")),M.op("="),M.matrix(rows)),"Symbolic "+g.name+" matrix"));
      if(g.name==="P")host.append(p("P(θ) changes only the |1⟩ amplitude. RZ(θ) gives opposite half-angles to |0⟩ and |1⟩; the two gates differ by a global phase."));
    }
    // Counts as a histogram: exact odds beside sampled frequencies, as in the circuit studio.
    function histogram(labels,counts,odds,shots,percentages) {
      const figure=el("figure","fd-hist"),plotBox=el("div","fd-hist-plot"),axis=el("div","fd-hist-axis");
      for (const tick of ["100%","50%","0%"]) axis.append(el("span","",tick));
      figure.setAttribute("role","img");
      figure.setAttribute("aria-label","Histogram of "+shots+(shots===1?" shot. ":" shots. ")+labels.map((l,i)=>l+": "+counts[i]+(counts[i]===1?" count, ":" counts, ")+pct(counts[i]/shots)+" of shots, exact probability "+percentages[i]).join(". ")+".");
      const visible=labels.map((label,i)=>({label,i})).sort((a,b)=>odds[b.i]-odds[a.i]||a.i-b.i).slice(0,32).sort((a,b)=>a.i-b.i);
      visible.forEach(({label,i})=>{
        const slot=el("div","fd-hist-slot"),bars=el("div","fd-hist-bars"),exact=el("i","fd-bar-exact"),sample=el("i","fd-bar-sample");
        exact.style.height=100*odds[i]+"%";sample.style.height=100*counts[i]/shots+"%";
        sample.dataset.counts=counts[i];
        const count=el("span","fd-bar-count",String(counts[i]));count.style.bottom=100*counts[i]/shots+"%";
        bars.append(exact,sample,count);slot.append(bars,el("span","fd-hist-x",label));plotBox.append(slot);
      });
      const legend=el("figcaption","fd-hist-legend");
      for (const [cls,text] of [["fd-bar-exact","Exact probability"],["fd-bar-sample","Sampled frequency (counts on top)"]]) {
        const item=el("span","fd-hist-key");item.append(el("i",cls),text);legend.append(item);
      }
      const frame=el("div","fd-hist-frame");frame.append(axis,plotBox);figure.append(frame,legend);if(labels.length>32)figure.append(p("Chart: 32 most probable outcomes. The table includes every outcome."));return figure;
    }
    function drawRun() {
      const shots=shotCount(),count=program.length,gates=count+" gate"+(count===1?"":"s"),read=n===1?"read":"every wire read";
      panel.dataset.state=run?"done":running?"running":"waiting";
      if (!run) {
        panel.replaceChildren(el("p","fd-run-kicker","Measurement"),el("p","fd-run-hint",running?
          "Running: "+index+" of "+gates+" applied. The shots are taken after the last gate.":
          "Press Play. The gates are applied one by one; then the whole circuit is prepared, run and "+read+" "+(shots===null?"the chosen number of":shots.toLocaleString("en-US"))+" time"+(shots===1?"":"s")+" in the "+basis+" basis. Results appear here."));
        return;
      }
      const labels=outcomeLabels(run.basis,run.n),stats=shotSummary(run.counts,run.odds);
      const {top,certain,percentages}=readoutSummary(run.odds);
      const title=el("h4","",stats.shots.toLocaleString("en-US")+" shot"+(stats.shots===1?"":"s")+" of the whole circuit, "+(run.n===1?"":"all wires ")+"read in the "+run.basis+" basis");
      const table=el("table","fd-counts"),headRow=el("tr"),body=el("tbody");
      for (const text of [run.n===1?"Outcome":"Outcome (left to right: "+Array.from({length:run.n},(_,q)=>"q"+q).join(" ")+")","Counts","Sampled frequency","Exact probability"]) {const th=el("th","",text);th.scope="col";headRow.append(th);}
      const thead=el("thead");thead.append(headRow);
      labels.forEach((label,i)=>{
        const row=el("tr"),name=el("th","",label);name.scope="row";
        row.append(name,el("td","",run.counts[i].toLocaleString("en-US")),el("td","",pct(stats.freq[i])),el("td","",percentages[i]));body.append(row);
      });
      table.append(thead,body);
      const spread=Math.round(stats.spread);
      const distance=stats.tvd>0&&stats.tvd<.001&&!certain?"<0.001":fmt(stats.tvd);
      const numbers=el("p","fd-run-stats","Distance from the exact distribution (TVD): "+distance+"; 0 means identical. "+(certain?
        "The outcome is certain at this simulation's precision.":
        !spread?"A rare outcome may not appear in this batch. Zero counts do not imply zero probability.":
        "With "+stats.shots.toLocaleString("en-US")+" shot"+(stats.shots===1?"":"s")+", sampling alone typically moves a count by about ±"+spread+" (now and then two or three times that), so another run may differ."));
      const meaning=el("p","fd-run-meaning",certain?
        "Only "+labels[top]+" has a resolvable probability in the "+run.basis+" basis.":
        "Each shot gives one random answer; only the proportions are predictable. "+(run.basis==="Z"?
          "A Z readout cannot see a phase: read in X or Y, or look at the arrow, to tell this state from others with the same Z odds.":
          "Another basis asks a different question of the same final state: compare with the Z readout."));
      const again=button(el("div","fd-run-again"),"Take "+stats.shots.toLocaleString("en-US")+" new shot"+(stats.shots===1?"":"s"),take);
      const layout=el("div","fd-run-grid");layout.append(histogram(labels,run.counts,run.odds,stats.shots,percentages),table);
      panel.replaceChildren(el("p","fd-run-kicker","Measurement"),title,layout,numbers,meaning,again.parentElement);
    }
    const basisTex=basisLabels(2).map(bits=>"|"+bits+"\\rangle").join(",");
    const seq=readout(ui.results,"Circuit in time order"), multiplication=readout(ui.results,"Column update: U × input = output"),
      truth=readout(ui.results,"From truth table to matrix"), matrices=readout(ui.results,"Matrix check"),
      verdict=readout(ui.results,"Two different tests"), length=readout(ui.results,"Length is preserved"), spheres=readout(ui.results,"What the spheres show");
    ui.explain.append(p(String.raw`Read \(H\) then \(S\) from left to right on the circuit. In the state expression, the matrix nearest the ket acts first. For this two-gate example:`),
      workedEquation(String.raw`|\psi_{\mathrm{out}}\rangle=S H|0\rangle=\frac{|0\rangle+\mathrm{i}|1\rangle}{\sqrt{2}}`,"H then S prepares the state (|0> + i|1>)/sqrt(2)"),
      p(String.raw`The phase gate \(S=\operatorname{diag}(1,\mathrm{i})\) leaves \(|0\rangle\) alone and multiplies the amplitude of \(|1\rangle\) by \(\mathrm{i}\).`),
      p(String.raw`A gate's matrix can be read off its truth table: the outputs for \(|0\rangle\) and \(|1\rangle\) are its two columns. Writing \(|\mathrm{out}(b)\rangle=U|b\rangle\),`),
      workedEquation(String.raw`U=|\mathrm{out}(0)\rangle\langle0|+|\mathrm{out}(1)\rangle\langle1|`,"The two output columns reconstruct U as a sum of outer products"),
      p(String.raw`Read each two-qubit label from left to right as \(q_0q_1\). For example, \(|10\rangle\) means \(q_0=1\) and \(q_1=0\). The amplitudes and the rows and columns of the \(4\times4\) gate matrix follow the same order: \(${basisTex}\).`),
      p(String.raw`A unitary gate can be undone by applying \(U^{\dagger}\). It also preserves the statevector's length, so probabilities still add to one:`),
      workedEquation(String.raw`U^{\dagger}U=I\qquad\|U|\psi\rangle\|^2=\langle\psi|U^{\dagger}U|\psi\rangle=1`,"Unitary gates preserve a normalized state's squared length"),
      p(String.raw`CX (CNOT) flips its target only when its control is \(|1\rangle\). Starting from \(|00\rangle\), an \(H\) on the control followed by CX creates a Bell pair. The joint state is pure, but both local Bloch arrows shrink to the centre.`));
    more(ui.explain,"Adjoint, unitary and Hermitian",
      String.raw`To form \(U^{\dagger}\), transpose the matrix and conjugate its entries (\(\mathrm{i}\) becomes \(-\mathrm{i}\)). Unitary means \(U^{\dagger}U=I\); Hermitian means \(U^{\dagger}=U\). For \(S\), \((-\mathrm{i})\mathrm{i}=1\) even though \(-\mathrm{i}\ne\mathrm{i}\). The \(Z\) gate passes both tests.`,
      String.raw`The projector \(|0\rangle\langle0|=\operatorname{diag}(1,0)\) is Hermitian but not unitary: it removes the \(|1\rangle\) component. This describes a measurement branch, not a reversible gate.`);
    more(ui.explain,"The gates in the palette",
      "One wire: X flips 0 and 1; Z gives |1⟩ a minus sign; Y does both (with a factor i); H turns |0⟩ into an equal superposition; S and T multiply |1⟩ by i and by e^{iπ/4}; S† and T† undo them.",
      "Parameterized gates: RX, RY and RZ rotate around a Bloch axis by θ radians. P changes the relative phase by θ. CRX, CRY, CRZ and CP apply the corresponding operation only when their control is 1. Select a gate and change θ in the inspector; its symbolic matrix explains the rule, and the numerical matrix substitutes your angle.",
      "Two wires: CX flips the target when the control is 1; CZ gives |11⟩ a minus sign and treats both wires alike; SWAP exchanges the two wires. Drop a two-wire gate on the wire that should be its target: the other wire becomes the control. Drag a placed CX onto its control wire to exchange control and target.");
    function update() {
      const states=frames(program.slice(0,index),n), current=states.at(-1);
      if (run && (run.program!==program || run.n!==n)) run=null;
      play.textContent=running?"Ⅱ Pause":"▶ Play";play.setAttribute("aria-label",running?"Pause":"Play");
      play.disabled=angleInvalid;
      play.title=running?"Pause the run at this frame":"Run the gates one by one, then take the shots";
      basisCaption.textContent=n===1?"Read q0 in":"Read all wires in";
      drawRun();
      shelf.hidden=!editing;inspect.setAttribute("aria-pressed",String(!editing));editMode.setAttribute("aria-pressed",String(editing));
      sizeButtons.forEach((b,i)=>b.setAttribute("aria-pressed",String(i+1===n)));
      controlLabel.hidden=n<3;controlWire=Math.min(controlWire,n-1);
      controlSelect.replaceChildren(...wires().map(q=>new Option("q"+q,q)));controlSelect.value=controlWire;
      CircuitEditor.mount({root:board,palette:paletteBox,gateOptions:palette,gate:selected,n,ops:program.map(g=>({...g,g:g.name})),step:index,edit:editing,exchange:true,rewire:true,
        previewGate:(name,q)=>({g:name,q:n>1?wiresFor(name,q):[q],...(parameterized(name)?{a:paletteAngles[name]}:{})}),
        onGate:name=>{selected=name;inspectorSource="palette";angleTransaction=false;clearAngleError();stop();notice.textContent=twoWire(name)&&n<2?name.toUpperCase()+" acts on two wires: place it and a second wire is added.":"";update();},
        onInsert:insert,onMove:move,onStep:seek,onDelete:remove});
      counter.textContent=wires().map(q=>"q"+q).join(" ")+" · Frame "+index+" / "+program.length;
      second.hidden=n<2;reset.textContent="Reset circuit to |"+"0".repeat(n)+"⟩";
      back.disabled=!index;next.disabled=index===program.length;
      inv.disabled=!editing||!index||program.length>=limit;del.disabled=!editing||!index;
      undo.disabled=!editing||!history.length;reset.disabled=!editing||!program.length;
      showInspector();
      if(options.embedded){
        const built=exportProgram(),signature=JSON.stringify(built),changed=signature!==lastSignature;
        lastSignature=signature;
        options.onUpdate?.({program:built,state:current,step:index,steps:program.length,changed,sequence:program.map(g=>({...g,q:[...g.q]})),
          beforeProgram:{n,ops:program.slice(0,Math.max(0,index-1)).flatMap(g=>gateOps(g.name,g.q,g.a))},
          selectedOps:index?gateOps(program[index-1].name,program[index-1].q,program[index-1].a):[]});
        if(changed)options.onChange?.(built);
        return;
      }
      registerEvidence(ui.page,()=>[
        circuitSummary(n,program),"Checkpoint "+index+" / "+program.length+"; amplitudes ("+basisLabels(n).join(", ")+"): "+ket(current),
        "Z probabilities: "+readoutSummary(K.probabilities(current)).percentages.join(", "),
        run?"Whole-circuit counts in "+run.basis+": "+outcomeLabels(run.basis,n).map((name,i)=>name+" = "+run.counts[i]).join(", "):"No shots taken."
      ].join("\n"));
      const lengths=wires().map(q=>{const trail=states.map(v=>K.bloch(v,q));shows[q](trail.at(-1),trail);return Math.hypot(...trail.at(-1));});
      if(n===1)spheres("One wire: the arrow shows the whole state, except a global phase that no measurement can see.");
      else{
        const split=Schmidt.split(current,0),a2=split.amplitudes[1];
        spheres("Arrow lengths (rounded): q0 "+fmt(lengths[0])+", q1 "+fmt(lengths[1])+". "+
          (split.rank===2?"The two wires are entangled. The second Schmidt amplitude is about "+(a2<1e-5?a2.toExponential(3):Number(a2.toPrecision(5)))+"."+
            (fmt(lengths[0])==="1"?" Both arrow lengths round to 1, but the second amplitude is nonzero.":""):
            "The wires are not entangled. The second Schmidt amplitude is zero at this precision, so each wire has its own pure state."));
      }
      const start="|"+"0".repeat(n)+"⟩";
      seq(start+program.map((g,i)=>" → "+(i+1===index?"["+gateLabel(g)+"]":gateLabel(g))).join("")+"   ·   frame "+index+"/"+program.length);
      back.disabled=!index; next.disabled=index===program.length;
      inv.disabled=!editing||!index||program.length>=limit;del.disabled=!editing||!index;
      undo.disabled=!editing||!history.length;reset.disabled=!editing||!program.length;
      showInspector();
      const labels=basisLabels(n);
      const norm2=v=>fmt(K.probabilities(v).reduce((sum,x)=>sum+x,0)), order=n===1?"":"Amplitude order: "+labels.join(", ")+" (left to right within each label: q0 q1).\n";
      if (!index) {multiplication(order+"Initial column "+ket(current));truth("Place or select a gate to read its columns.");matrices("Place or select a gate to inspect its matrix.");verdict("No gate applied.");length("The initial column has squared length "+norm2(current)+".");return;}
      const g=program[index-1], name=gateLabel(g), m=audit(g.name,g.q,n,g.a), column=c=>Array.from({length:m.size},(_,r)=>m.u[r*m.size+c]);
      // A basis state mapped to one basis state is written as a ket, otherwise as a column. The
      // factor is written as in a state: −|11⟩, i|10⟩, (√2/2 + i√2/2)|01⟩.
      const image=col=>{
        const hits=col.map((z,i)=>[z,i]).filter(([z])=>z.some(x=>exact(x)!==0));
        if (hits.length!==1) return "["+col.map(complex).join(", ")+"]ᵀ";
        const [[re,im],j]=hits[0], negative=complex([re,im]).startsWith("−");
        let factor=complex(negative?[-re,-im]:[re,im]);
        if (factor.includes(" + ")||factor.includes(" − ")) factor="("+factor+")";
        return (negative?"−":"")+(factor==="1"?"":factor)+"|"+labels[j]+"⟩";
      };
      multiplication(order+matrix(m.u)+"\n× "+ket(states.at(-2))+" = "+ket(current));
      truth(n===1?
        g.name+"|0⟩ = ["+complex(m.u[0])+", "+complex(m.u[2])+"]ᵀ   ·   "+g.name+"|1⟩ = ["+complex(m.u[1])+", "+complex(m.u[3])+"]ᵀ\nThese outputs are the two columns of "+g.name+".":
        labels.map((bits,c)=>name+"|"+bits+"⟩ = "+image(column(c))).join("\n")+"\nThese outputs are the four columns of the matrix.");
      length("Squared length before "+name+": "+norm2(states.at(-2))+"   →   after: "+norm2(current)+". Probabilities still add to 1.");
      const checks=el("div"),M=QuantumMath,toRows=values=>Array.from({length:m.size},(_,r)=>values.slice(r*m.size,(r+1)*m.size).map(complex));
      checks.append(equation(M.row(M.dagger("U"),M.op("="),M.matrix(toRows(m.dagger))),"Adjoint matrix"),
        equation(M.row(M.dagger("U"),M.id("U"),M.op("="),M.matrix(toRows(m.product))),"Adjoint times gate matrix"));
      matrices(checks);
      verdict(name+":   U†U = I? "+(m.unitary?"yes":"no")+"   ·   U† = U? "+(m.hermitian?"yes":"no"));
    }
    stop.set=p=>{
      if(!Number.isInteger(p.n)||p.n<1||p.n>maxQubits||!Array.isArray(p.ops)||p.ops.length>limit)throw Error("Choose 1–"+maxQubits+" qubits and at most "+limit+" gates.");
      const sequence=p.ops.map(g=>({name:g.name||(["cx","cz","cp","crx","cry","crz","swap"].includes(g.g)?g.g:g.g.toUpperCase()),q:[...g.q],...(g.a===undefined?{}:{a:g.a}),...(g.column===undefined?{}:{column:g.column})}));
      frames(sequence,p.n);stop();n=p.n;program=sequence;index=program.length;history.length=0;run=null;inspectorSource="circuit";clearAngleError();update();
    };
    stop.seek=i=>seek(Math.max(0,Math.min(program.length,i)));
    stop.get=exportProgram;
    if(options.program)stop.set(options.program);else update();return stop;
  }

  function mountCircuit(root,options={}){
    const lab=el("div");lab.hidden=true;root.replaceChildren(lab);
    const detached=()=>el("div");
    const controller=gatesPage({lab,figures:detached(),results:detached(),explain:detached(),draw:()=>{},active:()=>root.isConnected},{...options,embedded:true});
    return {set:controller.set,get:controller.get,seek:controller.seek,destroy:controller};
  }

  function measurementPage(ui) {
    let preparation=qubit(90,0),preparationName="|+⟩";
    const prep=()=>preparation.slice(), show=plot(ui.figures,"This shot · q0",ui.draw,{onVectorChange:prepareVector}), history=[],trail=[],kept=8;
    // Counts over shots: only the first reading of each fresh qubit, per basis.
    const tally={};
    const clearTally=()=>bases.forEach(b=>{tally[b]=[0,0];});
    clearTally();
    let v=prep(), basis="Z", shot=1, reads=0, lastBasis=null, event="Nothing measured yet. The qubit is a fresh |+⟩.";
    const preparationControls=group(ui.controls,"fd-preparation");
    preparationControls.append(el("h4","","Prepare your input"),p("Drag the red handle, choose a reference state, or set the angles. A new preparation clears the old shot counts; rotating the camera does not."));
    const presets=group(preparationControls,"fd-actions"),referenceStates=[["|0⟩",[0,0,1]],["|1⟩",[0,0,-1]],["|+⟩",[1,0,0]],["|−⟩",[-1,0,0]],["|+i⟩",[0,1,0]],["|−i⟩",[0,-1,0]]];
    for(const [name,r] of referenceStates)button(presets,name,()=>prepareVector(r));
    // Range inputs snap to whole degrees. Only the edited angle comes from the slider.
    let theta=90,phi=0;
    const polar=slider(preparationControls,"Polar angle θ",0,180,theta,x=>{theta=x;prepare(qubit(theta,phi));});
    const phase=slider(preparationControls,"Relative phase φ",0,360,phi,x=>{phi=x;prepare(qubit(theta,phi));});
    function prepareVector(r){
      const angles=blochAngles(r);
      theta=angles.theta;
      phi=angles.phi??phi; // A pole has no longitude; remember it for the next tilt.
      polar.set(Math.round(theta*100)/100);
      phase.set(Math.round(phi*100)/100);
      prepare(qubit(theta,angles.phi??0));
    }
    function prepare(state){
      preparation=state;v=prep();
      const r=K.bloch(preparation,0);
      const named=referenceStates.find(([,a])=>a.every((x,i)=>Math.abs(x-r[i])<1e-9));
      preparationName=named?named[0]:"|ψ⟩";shot=1;reads=0;lastBasis=null;history.length=trail.length=0;clearTally();
      event="New "+preparationName+" preparation. Previous counts cleared; no measurement has occurred.";update();
    }
    const chooser=select(ui.controls,"Readout basis",bases,b=>{basis=b;event="Only the question changed. Choosing a basis does not touch the qubit; the odds below are for the next reading.";update();});
    const actions=group(ui.controls,"fd-actions");
    function sample(fresh) {
      if (fresh) {shot++;reads=0;lastBasis=null;v=prep();trail.length=0;remember(trail,K.bloch(v,0));}
      const {certain,percentages}=readoutSummary(binsIn(v,basis,[0]));
      const result=measure(v,0,basis),chance=percentages[result.bit];v=result.state;reads++;
      const outcome="|"+outcomes[basis][result.bit]+"⟩";
      event=fresh||reads===1 ? "First reading of a fresh qubit in "+basis+": "+outcome+" had probability "+chance+". "+(certain?"The outcome was certain, so this reading left the qubit unchanged.":"The qubit is now "+outcome+"; the earlier preparation is gone.") :
        lastBasis===basis ? "Repeated reading in the same basis: "+outcome+" again, with certainty. Repeating a reading is not a second experiment." :
        "Reading in a different basis: "+outcome+(certain?" was certain.":" was random again ("+chance+"), and the previous "+lastBasis+" result is no longer stored in the qubit.");
      lastBasis=basis;
      if (reads===1) tally[basis][result.bit]++;
      history.unshift("Shot "+shot+", read "+reads+": "+basis+" → "+outcome+" ("+chance+" before reading)");
      history.splice(kept);update();
    }
    button(actions,"Measure this qubit",()=>sample(false));
    const freshButton=button(actions,"Measure a fresh |+⟩",()=>sample(true));
    button(actions,"Reset experiment",()=>{theta=90;phi=0;polar.set(theta);phase.set(phi);preparation=qubit(theta,phi);preparationName="|+⟩";v=prep();basis="Z";chooser.value=basis;shot=1;reads=0;lastBasis=null;history.length=trail.length=0;clearTally();event="Nothing measured yet. The qubit is a fresh |+⟩.";update();});
    const happened=readout(ui.results,"What just happened?"), identity=readout(ui.results,"Current preparation"), chances=readout(ui.results,"Next read of this qubit"),
      input=readout(ui.results,"Prepared input (before measurement)"),state=readout(ui.results,"Current amplitudes (computational basis)"), counts=readout(ui.results,"Counts over shots · first reading of each fresh qubit"),
      log=readout(ui.results,"Read record · last "+kept+" reads, most recent first");
    ui.explain.append(p("A shot is one fresh preparation followed by one reading. Counts and histograms come from many shots, never from reading one qubit many times: after the first reading the qubit simply repeats its answer whenever it is read again in the same basis."),
      p("A measurement is not a reversible gate. Both |+⟩ and |−⟩ can give 0 in Z and leave the same state |0⟩, so the result cannot bring back the lost relative phase. A fresh shot prepares another qubit; it does not undo a measurement."));
    more(ui.explain,"The measurement rule",
      String.raw`\(P(b)=|\langle b|\psi\rangle|^2\). After that outcome, keep its projected component and divide by \(\sqrt{P(b)}\). The arrow reaches the selected basis's eigenstate. Changing the basis selector alone does not change the qubit. Dragging the arrow is a new preparation, not an undo of measurement.`,
      "Projecting can leave the same factor of size 1 on both amplitudes (a global phase). No measurement can detect it, so the page removes it: the first nonzero amplitude is then real and positive.");
    // One line per basis that has shots: counts and their frequency beside the exact odds of a fresh |+⟩.
    function countLine(b) {
      const [zero,one]=tally[b], shots=zero+one, {percentages}=readoutSummary(binsIn(prep(),b,[0]));
      const part=(i,count)=>"|"+outcomes[b][i]+"⟩ "+count+" ("+pct(count/shots)+")";
      return b+" basis, "+shots+(shots===1?" shot":" shots")+": "+part(0,zero)+", "+part(1,one)+
        "   ·   a fresh "+preparationName+" predicts "+percentages[0]+" and "+percentages[1];
    }
    function update() {
      const r=K.bloch(v,0), {percentages}=readoutSummary(binsIn(v,basis,[0])), used=bases.filter(b=>tally[b][0]+tally[b][1]);
      remember(trail,r);show(r,trail);
      freshButton.textContent="Measure a fresh "+preparationName;input(K.format.state(preparation,1));
      happened(event);
      identity("Shot "+shot+"   ·   "+(reads?"measured "+reads+" time"+(reads===1?"":"s"):"unmeasured "+preparationName));
      chances(outcomes[basis].map((o,i)=>"P("+o+") = "+percentages[i]).join("   ·   "));
      state(ket(v));
      counts(used.length ? used.map(countLine).join("\n")+"\nRepeated readings of the same qubit are not counted: they are not new shots." :
        "No reading yet. Each fresh qubit adds its first reading here.");
      log(history.join("\n") || "No measurement yet.");
    }
    update();
  }

  function entanglementPage(ui) {
    const h=Math.SQRT1_2, pair=(...a)=>[{w:1,v:Float64Array.from(a.flatMap(x=>[x,0]))}];
    // Amplitudes in the order 00, 10, 01, 11 (q0 q1). The classical mixture has no single ket.
    const preparations=[
      {name:"Bell pair (|00⟩ + |11⟩)/√2",short:"Bell pair",ops:[gate("h"),{g:"cx",q:[0,1]}],ens:[{w:1,v:bell()}]},
      {name:"Phase-flipped pair (|00⟩ − |11⟩)/√2",short:"Phase-flipped pair",ops:[gate("h"),{g:"cx",q:[0,1]},gate("z")],ens:pair(h,0,0,-h)},
      {name:"Opposite pair (|01⟩ + |10⟩)/√2",short:"Opposite pair",ops:[gate("h"),{g:"cx",q:[0,1]},gate("x",1)],ens:pair(0,h,h,0)},
      {name:"Classical mixture: 00 or 11 at random",short:"Classical mixture",ens:[{w:.5,v:Float64Array.of(1,0,0,0,0,0,0,0)},{w:.5,v:Float64Array.of(0,0,0,0,0,0,1,0)}]},
      {name:"Product state (|01⟩ + |11⟩)/√2 = |+⟩⊗|1⟩",short:"Product |+⟩⊗|1⟩",ops:[gate("h"),gate("x",1)],ens:pair(0,0,h,h)}
    ];
    const blochOf=(ens,q)=>ens.reduce((r,{w,v})=>{const b=K.bloch(v,q);return r.map((x,i)=>x+w*b[i]);},[0,0,0]);
    const binsOf=(ens,basis)=>ens.reduce((acc,{w,v})=>{const b=binsIn(v,basis,[0,1]);return acc.map((x,i)=>x+w*b[i]);},[0,0,0,0]);
    const branchOdds=(ens,basis,bit)=>ens.reduce((sum,{w,v})=>sum+w*marginal(binsIn(v,basis,[0]),0)[bit],0);
    // Keep only the runs with one q0 result: each member of the ensemble is projected and reweighted.
    const condition=(ens,basis,bit)=>conditionEnsemble(ens,0,basis,bit);
    const correlation=(ens,basis)=>{const b=binsOf(ens,basis);return b[0]+b[3]-b[1]-b[2];};
    const signed=x=>(Math.abs(x)<5e-4?" 0":x>0?"+"+fmt(x):"−"+fmt(-x));
    let basis="Z", branch=null, current=preparations[0],live=null,bits=[null,null],counted=false,discarded=false,circuitStep=null;
    const currentEnsemble=()=>circuitStep===null?current.ens:[{w:1,v:K.evolve(2,(current.ops||[gate("h"),{g:"cx",q:[0,1]}]).slice(0,circuitStep))}];
    const teaching=el("section","fd-purity-lesson");ui.lab.before(teaching);
    PurityLesson.introduction(teaching);
    const circuitBox=el("section","fd-purity-circuit"),circuitHost=el("div"),paletteHost=el("div"),circuitNote=p("");
    circuitBox.append(el("h3","","Follow the preparation, then measure"),p("Click a numbered gate to inspect the joint density matrix and both local states after that gate. The circuit wires and displayed bitstrings follow q0, q1 from left to right."),circuitHost,circuitNote);
    const initial=button(circuitBox,"Initial |00⟩",()=>{circuitStep=0;resetPair(true);update();});
    button(circuitBox,"Complete preparation",()=>{circuitStep=null;resetPair(true);update();});teaching.after(circuitBox);
    const matrixPanel=el("section","fd-density-panel");ui.lab.after(matrixPanel);
    const completed=[0,0,0,0],record=[];
    const introduction=el("section","fd-pair-intro");
    introduction.append(el("h3","","One pair, two local views"),p("Each sphere describes just one qubit, ignoring its partner. A point at the centre means a maximally mixed local state, not an absent qubit or a classical 0."));
    const jointMeaning=p(""),jointFormula=el("div");introduction.append(jointMeaning,jointFormula);ui.figures.before(introduction);
    const show0=plot(ui.figures,"q0 · local state",ui.draw),show1=plot(ui.figures,"q1 · local state",ui.draw);
    const localNotes=[...ui.figures.children].map(figure=>{const note=el("p","fd-local-state");figure.append(note);return note;});
    function resetPair(clear=false){branch=null;live=null;bits=[null,null];counted=false;discarded=false;record.length=0;if(clear)completed.fill(0);}
    select(ui.controls,"Preparation",preparations.map(x=>x.name),name=>{current=preparations.find(x=>x.name===name);circuitStep=null;resetPair(true);update();});
    select(ui.controls,"Both measurement bases (fresh pair)",bases,b=>{basis=b;resetPair(true);update();});
    const experiment=group(ui.controls,"fd-pair-measure");experiment.append(el("h4","","Measure this pair"),p("Read either wire first, then its partner. Outcomes are sampled from the current state, not preselected. Changing the preparation or basis starts a new experiment."));
    const actions=group(experiment,"fd-actions");
    for(const q of [0,1])button(actions,"Measure q"+q,()=>{
      if(!live){live=currentEnsemble();branch=null;bits=[null,null];}
      const result=measureEnsemble(live,q,basis);live=result.ens;bits[q]=result.bit;
      record.unshift("q"+q+" in "+basis+" → |"+outcomes[basis][result.bit]+"⟩ ("+pct(result.probability)+" before reading)");record.splice(8);
      if(bits.every(x=>x!==null)&&!counted){completed[bits[1]*2+bits[0]]++;counted=true;}
      update();
    });
    button(actions,"Prepare the pair again",()=>{resetPair();update();});
    button(actions,"Fresh pair: measure q0, discard result",()=>{
      resetPair();live=discardMeasurement(currentEnsemble(),0,basis);discarded=true;
      record.push("q0 measured in "+basis+"; result discarded. No outcome is revealed or added to the shot counts.");update();
    });
    const resultPanel=group(experiment,"fd-pair-outcome");resultPanel.setAttribute("aria-live","polite");
    const prediction=more(ui.controls,"Predict a branch (no random measurement)","These buttons condition on a chosen q0 result. They are predictions, not sampled readings, and do not add to the counts.");
    const keep=[0,1].map(bit=>button(prediction,"",()=>{resetPair();branch=bit;update();}));
    const kind=readout(ui.results,"Entangled, correlated or independent?"),state=readout(ui.results,"Joint ket in Z · left to right: q0 q1"),
      joint=readout(ui.results,"Joint predictions · q0 then q1"),relation=readout(ui.results,"Correlation of the two signs"),
      alone=readout(ui.results,"If each sphere were the whole story"),local=readout(ui.results,"Reduced state ρ₁ of q1"),
      note=readout(ui.results,"Which ensemble?"),observations=readout(ui.results,"Actual measurement record"),counts=readout(ui.results,"Completed fresh pairs · q0 then q1"),table=readout(ui.results,"Same spheres, different joint states");
    ui.explain.append(p(String.raw`For the Bell state \(|\Phi^+\rangle\), the pair is in a pure superposition, not a coin toss that secretly chose \(|00\rangle\) or \(|11\rangle\). Each qubit separately is maximally mixed:`),
      workedEquation(String.raw`|\Phi^+\rangle=\frac{|00\rangle+|11\rangle}{\sqrt2},\qquad\rho_0=\rho_1=\frac{I}{2}`,"A pure Bell pair with two maximally mixed reduced states"),
      p(String.raw`In the Z basis, measuring q0 gives \(0\) or \(1\), each with probability \(1/2\). If you retain that result, the pair becomes \(|00\rangle\) or \(|11\rangle\), and q1's next Z result is certain. In X or Y, the conditional state is an eigenstate of that basis, not necessarily a computational-basis state. Without the outcome record, the other qubit is still described by the same mixed reduced state.`));
    ui.explain.append(p("A sphere shows the reduced state of one wire: what is left when the other wire is ignored (traced out). Measuring the partner and forgetting the result gives exactly the same reduced state as never measuring it."),
      p("For a pure pair, a qubit is entangled exactly when its reduced state is mixed, so its arrow is shorter than 1. A classical mixture of 00 and 11 also has both arrows at the centre, but it is only correlated: its two X results are unrelated. The spheres cannot tell these cases apart; the joint predictions can."),
      p("A test for a pure pair c₀₀|00⟩ + c₁₀|10⟩ + c₀₁|01⟩ + c₁₁|11⟩: try to write it as (a|0⟩ + b|1⟩)⊗(c|0⟩ + d|1⟩). A solution exists only when c₀₀c₁₁ = c₀₁c₁₀. No solution means entangled."));
    more(ui.explain,"Partial trace and conditioning",
      "To find ρ₁, add the q1 density matrices for each q0 branch, weighted by its probability. Two centre points do not mean the joint state is uncorrelated: the pair has amplitudes as well as local statistics.",
      "Choosing a branch keeps only runs with that q0 result. Without that record, q1 is still the average of both branches. Conditioning changes a prediction, not a signal sent to the other observer. For an entangled pure pair, a measurement of q0 whose result is kept leaves q1 pure; a result that is lost, as in decoherence, leaves q1 mixed.");
    function update() {
      const base=currentEnsemble(), res=branch===null?null:condition(base,basis,branch), ens=live||(res?res.ens:base), single=ensembleDensity(ens).purity>1-1e-10;
      const ops=current.ops||[gate("h"),{g:"cx",q:[0,1]}];
      CircuitEditor.mount({root:circuitHost,palette:paletteHost,n:2,ops,step:circuitStep??ops.length,edit:false,onStep:s=>{circuitStep=s;resetPair(true);update();}});
      circuitNote.textContent=current.ops?("Preparation checkpoint "+(circuitStep??ops.length)+" / "+ops.length+". Measurements happen only when you use the buttons below."):"Classical mixture: prepare the Bell circuit, then measure q0 in Z and discard its outcome. Complete preparation includes this final nonselective measurement.";
      initial.disabled=circuitStep===0;
      PurityLesson.inspect(matrixPanel,{before:ensembleDensity(base),after:ensembleDensity(ens),locals:[density(blochOf(ens,0)),density(blochOf(ens,1))],discarded,observed:bits.some(x=>x!==null),basis});
      // After a result is kept, some rows describe the kept runs and others every fresh pair.
      const after=live?(discarded&&!bits.some(x=>x!==null)?"after measurement (result discarded)":"after measurement (known results kept)"):res?"after keeping q0 = |"+outcomes[basis][branch]+"⟩":"", before=live?"before measurement":res?"before keeping":"";
      const globalPure=base.length===1;
      jointMeaning.textContent=(globalPure?"The prepared pair is globally pure. ":"This preparation is a classical mixture, not an entangled pure state. ")+(discarded&&!bits.some(x=>x!==null)?"q0 was measured but its result is unknown: average both possible outcomes. The partner remains mixed for a Bell preparation.":live?"The spheres now describe this shot, conditioned on the recorded result.":"The local spheres alone do not reveal the correlations; inspect the joint state and measure the pair.");
      jointFormula.replaceChildren(single?equation(stateFormula(ens[0].v,2),"Joint state of the pair"):p("No single statevector describes this mixture. The spheres below show its local density matrices."));
      [show0,show1].forEach((show,q)=>{const r=blochOf(ens,q),p=purity(r);show(r,res||live?[blochOf(base,q),r]:[r],after);
        localNotes[q].textContent="q"+q+": "+(p<.5+1e-9?"maximally mixed local state; a 50/50 result in every basis.":p>1-1e-9?"pure local state; the arrow has length 1.":"mixed local state; the arrow is shorter than 1.")+" Purity = "+fmt(p)+".";
      });
      const bins=binsOf(ens,basis), same=bins[0]+bins[3], r=blochOf(ens,1);
      keep.forEach((b,i)=>{
        b.textContent="Keep q0 = |"+outcomes[basis][i]+"⟩";b.setAttribute("aria-pressed",String(i===branch));
        b.disabled=branchOdds(base,basis,i)<1e-9;b.title=b.disabled?"This q0 result never occurs for this preparation.":"";
      });
      const labels=bits.map((bit,q)=>"q"+q+": "+(bit===null?(discarded&&q===0?"measured; result discarded":"not measured"):"|"+outcomes[basis][bit]+"⟩"));
      resultPanel.replaceChildren(el("strong","",labels.join("   ·   ")));
      if(live&&bits.some(x=>x===null)){const q=discarded&&bits[1]===null?1:bits.findIndex(x=>x===null),odds=marginal(bins,q);resultPanel.append(p("No outcome is known for q"+q+". Its next "+basis+" measurement: "+outcomes[basis].map((x,i)=>"P("+x+") = "+pct(odds[i])).join("; ")+". The sphere is a state description, not an additional recorded result."));}
      else resultPanel.append(p(live?"Both outcomes are recorded. Reading the same pair again in this basis repeats them; prepare a new pair for another independent trial.":res?"Prediction only. Click Measure q0 or Measure q1 to start an actual fresh trial.":"Nothing measured yet. Both local states can be mixed even though the joint Bell state is pure."));
      observations(record.join("\n")||"No sampled measurement yet.");
      const shots=completed.reduce((a,b)=>a+b,0);counts(shots?completed.map((c,i)=>"("+outcomes[basis][i&1]+", "+outcomes[basis][i>>1]+")  "+c+" counts · "+pct(c/shots)).join("\n")+"\n"+shots+" completed fresh pair"+(shots===1?"":"s")+". Re-reading a pair adds no count.":"Read both qubits to record a pair. These are actual counts, not theoretical probabilities.");
      if (base.length>1) kind("Correlated, not entangled. This is a 50/50 classical mixture of |00⟩ and |11⟩: a shared coin toss. It is separable, and no single ket describes it.",before);
      else {
        const c=pairs(base[0].v), det=add(mul(c[0],c[3]),mul(c[1],c[2]).map(x=>-x)), zero=Math.hypot(...det)<1e-9;
        kind("c₀₀c₁₁ − c₀₁c₁₀ = "+complex(det)+(zero?". Zero: the state factors into a product, so the two qubits are independent. Several basis terms alone do not make a state entangled.":
          ". Not zero: no product (a|0⟩ + b|1⟩)⊗(c|0⟩ + d|1⟩) gives these amplitudes. The pair is entangled."),before);
      }
      state(single?K.display.state(ens[0].v,2):"No single ket: mixture of "+ens.map(({w,v})=>pct(w)+" of ["+K.display.state(v,2)+"]").join(" and "),after);
      joint(bins.map((p,i)=>"("+outcomes[basis][i&1]+", "+outcomes[basis][i>>1]+")  "+pct(p)).join("\n"),after);
      relation("P(same) = "+pct(same)+"   ·   ⟨"+basis+"⊗"+basis+"⟩ = "+fmt(same-bins[1]-bins[2]),after);
      // What two separate spheres would predict: the product of the single-wire odds.
      const one=[bins[1]+bins[3],bins[2]+bins[3]], product=bins.map((_,i)=>((i&1)?one[0]:1-one[0])*((i>>1)?one[1]:1-one[1]));
      const gap=bins.reduce((sum,x,i)=>sum+Math.abs(x-product[i]),0)/2;
      alone("Independent qubits with these two spheres would give "+product.map(pct).join(" · ")+" for the four rows above."+
        (gap<1e-9?" That is exactly the joint prediction: here the spheres tell the whole story.":" The joint prediction differs by TVD "+fmt(gap)+": that difference is the correlation no sphere contains."),after);
      local(matrix(density(r))+"\npurity = "+fmt(purity(r)),after);
      const q1zero=binsOf(base,basis);
      note((discarded&&!bits.some(x=>x!==null)?"The q0 outcome was discarded. This density matrix averages over both branches; it does not select a secret pure branch for the observer. No outcome was added to the counts.":live?"The arrows are conditional only on the outcomes actually recorded. Preparing the pair again restores the original joint state; re-reading does not.":res?"Selected q0 = |"+outcomes[basis][branch]+"⟩, a "+pct(res.probability)+" branch of fresh pairs. The result is kept, so q1 is described by the state of that branch. "+
          "Rows marked “after keeping” describe only these runs; rows marked “before keeping” describe every fresh pair.":
        "All pairs, no q0 result selected"+(base.length>1||purity(r)<1-1e-9?": q1 alone is mixed.":": q1 alone is pure."))+
        "\nFor the original ensemble, ignoring the q0 result leaves P(q1 = "+outcomes[basis][0]+") = "+pct(q1zero[0]+q1zero[1])+". No signal is sent to the other observer.");
      table(preparations.map(x=>(x===current?"▸ ":"  ")+x.short.padEnd(20)+"ZZ "+signed(correlation(x.ens,"Z"))+"   XX "+signed(correlation(x.ens,"X"))+
        "   YY "+signed(correlation(x.ens,"Y"))+"   arrows "+fmt(Math.hypot(...blochOf(x.ens,0)))+", "+fmt(Math.hypot(...blochOf(x.ens,1)))).join("\n"),before);
    }
    update();
  }

  const builders={qubit:qubitPage,gates:gatesPage,measurement:measurementPage,entanglement:entanglementPage};
  const mounted=new WeakMap();
  function render(root,key="qubit",draw=(container,options)=>BlochPlot.draw(container,options)) {
    if(["entanglement","local-purity","bell-fidelity"].includes(key)){
      mounted.get(root)?.();root.replaceChildren();
      const page=el("article",key==="bell-fidelity"?"fl-lesson":"state-lesson");root.append(page);
      const controller=key==="bell-fidelity"?FidelityLesson.mount(page,root):StateLessons.mount(page,key);
      const cleanup=()=>controller.destroy();mounted.set(root,cleanup);return cleanup;
    }
    const index=entries.findIndex(e=>e.key===key);
    if(index<0) throw Error("Unknown Foundations entry: "+key);
    const item=entries[index];
    mounted.get(root)?.();
    const page=el("article","fd-chapter fd-"+key);
    root.replaceChildren(page);
    const head=el("header","fd-header");
    head.append(el("p","fd-folio","FOUNDATIONS  /  EXPERIMENT 0"+(index+1)),el("h2","",item.title),p(item.intro));
    page.append(head);
    const lab=group(page,"fd-lab"), bench=group(lab,"fd-bench"), figures=group(bench,"fd-figures");
    bench.append(el("p","fd-axis-key","+Z = |0⟩   ·   −Z = |1⟩   ·   +X = |+⟩   ·   +Y = |+i⟩"));
    bench.append(el("p","fd-plot-help",key==="measurement"?"Rotate view changes only the camera. Prepare state moves the arrow to a new pure state and clears previous counts. Home resets only the view. The dotted trail shows measurement changes.":"Drag the sphere or focus it and use the arrow keys to orbit. Home resets the view, not the state. The dotted trail joins earlier states."));
    const side=group(lab,"fd-notebook");
    side.append(el("h3","",item.question),el("p","fd-challenge",item.challenge));
    const controls=group(side,"fd-controls"), results=el("dl","fd-results");
    results.setAttribute("aria-live","polite");side.append(results);
    const explain=el("section","fd-explain");
    explain.append(el("h3","","How to read the experiment"));page.append(explain);
    const dispose=builders[key]({page,lab,controls,results,figures,explain,draw,active:()=>root.contains(page)&&root.isConnected!==false});
    const cleanup=()=>{if(dispose)dispose();};
    mounted.set(root,cleanup);return cleanup;
  }
  return {entries,render,mountCircuit,registerEvidence,evidence,circuitSummary,watchMath,physics:{qubit,stateFromBloch,normalization,bell,density,purity,binsIn,canonical,branchFloor,conditional,measure,conditionEnsemble,measureEnsemble,discardMeasurement,ensembleDensity,frames,audit,inverseGate,readoutOdds,readoutSummary,shotSummary}};
})();
if (typeof module!=="undefined" && module.exports) module.exports=Foundation;
