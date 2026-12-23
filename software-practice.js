"use strict";

const SoftwarePractice = (() => {
  const sim = typeof module!=="undefined" && module.exports ? require("./engine.js") : Ket;
  const g=(name,q)=>({g:name,q:[q]}), h=q=>g("h",q), rz=(q,a)=>({g:"rz",q:[q],a});
  const probes=["0","1","+","-","+i"];
  const faults={clean:0,phase:Math.PI,small:Math.PI/4,global:2*Math.PI};
  const faultNames={clean:"No change",phase:"Relative phase: RZ(pi)",small:"Small drift: RZ(pi/4)",global:"Global sign: RZ(2pi)"};
  const checkpoints=["Input","After H","After phase slot","After final H"];
  const epsilon=1e-9,maxQubits=5,maxOps=64;
  // Amplitudes accumulate gate roundoff. A cancelled branch has its square in probability.
  const amplitudeNoise=maxOps*Number.EPSILON,inverseNoise=amplitudeNoise**2;
  const branchProbability=p=>p<inverseNoise?0:p;
  const plural=(k,word)=>k+" "+word+(k===1?"":"s");
  const clamp=v=>Math.min(1,Math.max(0,v));
  const bounded=(v,min,max,label)=>{
    if(!Number.isInteger(v)||v<min||v>max){
      const range=min===max?String(min):"a whole number from "+min+" to "+max;
      if(label==="observed wire")throw new RangeError("Inspect wire must be "+range+" for a "+(max+1)+"-qubit circuit.");
      if(label==="Check after gate")throw new RangeError(label+" must be "+range+", or blank for the final state.");
      throw new RangeError("Invalid "+label+".");
    }
    return v;
  };
  function initial(probe,q) {
    if(!probes.includes(probe))throw Error("Unknown probe.");
    if(probe==="0")return [];
    if(probe==="1")return [g("x",q)];
    return [h(q),...(probe==="-"?[g("z",q)]:probe==="+i"?[g("s",q)]:[])];
  }
  function circuit(probe,fault,stop=3) {
    if(!Object.hasOwn(faults,fault))throw Error("Unknown implementation.");
    bounded(stop,0,3,"checkpoint");
    return [...initial(probe,0),...[h(0),rz(0,faults[fault]),h(0)].slice(0,stop)];
  }
  function inverse(ops) {
    return [...ops].reverse().flatMap(op=>{
      if(sim.rotated.includes(op.g))return [{...op,q:[...op.q],a:-op.a}];
      // S*(ZS) = I and T*(ZST) = I, exactly, without an extra global phase.
      if(op.g==="s" || op.g==="t")return (op.g==="s"?["z","s"]:["z","s","t"]).map(k=>g(k,op.q[0]));
      return [{...op,q:[...op.q]}];
    });
  }
  function fidelity(a,b) {
    let re=0,im=0;
    for(let k=0;k<a.length;k+=2) {
      re+=a[k]*b[k]+a[k+1]*b[k+1];
      im+=a[k]*b[k+1]-a[k+1]*b[k];
    }
    return clamp(re*re+im*im);
  }
  function comparePureStates(a,b,readoutGap){
    // The component of b orthogonal to a gives sqrt(1 - F) without subtracting
    // nearly equal numbers. Project with the complex overlap, not just its real part.
    let re=0,im=0,aa=0,bb=0;
    for(let i=0;i<a.length;i+=2){
      re+=a[i]*b[i]+a[i+1]*b[i+1];
      im+=a[i]*b[i+1]-a[i+1]*b[i];
      aa+=a[i]**2+a[i+1]**2;
      bb+=b[i]**2+b[i+1]**2;
    }
    const x=re/aa,y=im/aa;
    let residual=0;
    for(let i=0;i<a.length;i+=2){
      residual+=(b[i]-(x*a[i]-y*a[i+1]))**2+(b[i+1]-(x*a[i+1]+y*a[i]))**2;
    }
    const distance=clamp(Math.sqrt(residual/bb)),traceDistance=distance<=amplitudeNoise?0:distance;
    // Readout TVD is a lower bound; roundoff can put it just across the cutoff.
    return {f:traceDistance===0?1:branchProbability(clamp(re*re+im*im)),traceDistance,differs:traceDistance>epsilon||readoutGap>epsilon};
  }
  function one(v,q=0,zeroCutoff=1e-14) {
    let p=0;
    for(let i=0;i<v.length/2;i++)if(i&(1<<q))p+=v[2*i]**2+v[2*i+1]**2;
    // Do not turn roundoff from a deterministic inverse circuit into a failed shot.
    return p<zeroCutoff ? 0 : 1-p<1e-14 ? 1 : clamp(p);
  }
  function reading(ops,basis) {
    if(!["X","Z"].includes(basis))throw Error("Use X or Z readout.");
    return one(sim.evolve(1,basis==="X"?[...ops,h(0)]:ops));
  }
  function draws(p,shots,random) {
    let count=0;
    for(let k=0;k<shots;k++)if(random()<p)count++;
    return count;
  }
  function prefix(probe,fault,basis,stop) {
    const a=circuit(probe,"clean",stop),b=circuit(probe,fault,stop);
    const ref=sim.evolve(1,a),candidate=sim.evolve(1,b);
    const refOne=reading(a,basis),candOne=reading(b,basis);
    const tv=Math.abs(refOne-candOne);
    return {stop,refOne,candOne,tv,...comparePureStates(ref,candidate,tv),
      raw:Math.hypot(...candidate.map((v,i)=>v-ref[i]))};
  }
  function debug(probe,fault,basis) {
    const rows=checkpoints.map((_,j)=>prefix(probe,fault,basis,j));
    const first=predicate=>rows.find(predicate)?.stop??null;
    return {rows,firstDist:first(r=>r.tv>epsilon),firstState:first(r=>r.differs)};
  }
  function suite(probeSet,fault,stop) {
    const groups={zero:["0"],basis:["0","1"],superposition:["+","-","+i"],all:probes};
    if(!Object.hasOwn(groups,probeSet))throw Error("Unknown test suite.");
    return groups[probeSet].map(probe=>({probe,...prefix(probe,fault,"Z",stop)}));
  }
  function assertion(probe,fault,basis,stop,shots,random=Math.random) {
    bounded(shots,1,8192,"shot count");
    const ref=circuit(probe,"clean",stop), cand=circuit(probe,fault,stop), undo=inverse(ref);
    const pr=reading(ref,basis),pc=reading(cand,basis);
    function observed(p) { const ones=draws(p,shots,random);return {p,ones,zeros:shots-ones}; }
    const stat={reference:observed(pr),candidate:observed(pc),radius:Math.sqrt(Math.log(40)/(2*shots))};
    stat.flag=Math.abs(stat.candidate.ones/shots-pr)>stat.radius;
    // Undo the reference preparation. The Z=0 projector is now the target predicate.
    const projection={reference:observed(one(sim.evolve(1,[...ref,...undo]))),candidate:observed(one(sim.evolve(1,[...cand,...undo])))};
    function flagState(ops) {
      return sim.evolve(2,[...ops,...undo,{g:"cx",q:[0,1]},...ref]);
    }
    const joint=flagState(cand);
    const ancilla={reference:observed(one(flagState(ref),1)),candidate:observed(one(joint,1))};
    const input=sim.evolve(1,cand);
    // Fidelity to the unchecked data state after the flag is measured and forgotten.
    // The two unnormalized branches already include their Born probabilities.
    const retained=clamp(fidelity(input,joint.slice(0,4))+fidelity(input,joint.slice(4,8)));
    return {stat,projection,ancilla,retained,shots,upper:1-Math.pow(0.05,1/shots)};
  }
  function costs(n,ops) {
    const last=Array(n).fill(0);
    for(const op of ops){
      const layer=1+Math.max(...op.q.map(q=>last[q]));
      op.q.forEach(q=>{last[q]=layer;});
    }
    return {gates:ops.length,depth:Math.max(...last),bytes:16*2**n};
  }
  function workload(n,rounds,probe,fault) {
    bounded(n,1,10,"wire count");bounded(rounds,1,8,"round count");
    const wires=Array.from({length:n},(_,i)=>i),ops=wires.flatMap(q=>initial(probe,q));
    const slot=circuit("0",fault)[1].a;
    for(let j=0;j<rounds;j++){
      ops.push(...wires.map(h),...wires.map(q=>rz(q,j===0 && q===0 ? slot : 0)),...wires.map(h));
    }
    return ops;
  }
  function benchmark({n,rounds,probe,fault,shots},now=()=>performance.now(),random=Math.random) {
    bounded(shots,1,8192,"shot count");
    const plans=["clean",fault].map(f=>workload(n,rounds,probe,f));
    const batch=Math.max(1,Math.min(32,Math.floor(1024/(n*rounds*2**n))));
    const times=[[],[]],last=[];
    function sample(k) {
      const v=sim.evolve(n,plans[k]);
      return {ones:draws(one(v),shots,random),v};
    }
    for(let i=0;i<3;i++)for(let k=0;k<2;k++)sample(k);
    for(let i=0;i<7;i++)for(const k of (i%2?[1,0]:[0,1])){
      const start=now();
      for(let b=0;b<batch;b++)last[k]=sample(k);
      times[k].push((now()-start)/batch);
    }
    return {batch,shots,f:fidelity(last[0].v,last[1].v),sides:plans.map((ops,k)=>({
      ...costs(n,ops),ms:[...times[k]].sort((a,b)=>a-b)[3],times:times[k],ones:last[k].ones
    }))};
  }

  const copyProgram=p=>({n:p.n,ops:p.ops.map(op=>({...op,q:[...op.q]}))});
  function validate(p){
    if(!p || !Array.isArray(p.ops))throw Error("A program needs a register and a gate list.");
    bounded(p.n,1,maxQubits,"wire count (1-5)");bounded(p.ops.length,0,maxOps,"gate count (0-64)");
    sim.check(p.n,p.ops);return p;
  }
  function pair(a,b){
    validate(a);validate(b);
    if(a.n!==b.n)throw Error("Match the two register widths before comparing, or copy the reference.");
  }
  function product(n,word=""){
    const text=word===""?"0".repeat(n):word;
    if(typeof text!=="string"||text.length!==n||/[^01+\-rl]/.test(text))throw Error("Enter "+plural(n,"input symbol")+" (0, 1, +, -, r, l), left to right q0, q1, ... .");
    return [...text].flatMap((v,q)=>v==="r"?initial("+i",q):v==="l"?[h(q),g("z",q),g("s",q)]:initial(v,q));
  }
  function snapshot(v,n,wire){
    const p=sim.probabilities(v), peak=p.indexOf(Math.max(...p));
    const settle=x=>Math.abs(x)<=amplitudeNoise?0:Math.abs(Math.abs(x)-1)<=amplitudeNoise?Math.sign(x):x;
    const bloch=sim.bloch(v,wire).map(settle);
    return {one:one(v,wire),bloch,peak:sim.display.bits(peak,n),peakP:settle(p[peak])};
  }
  // Gate parameters identify the instruction; rounding them can hide the edit being diagnosed.
  const prettyOp=op=>op.g.toUpperCase()+(op.a==null?"":"("+op.a+")")+" "+op.q.map(q=>"q"+q).join(", ");
  // Largest amplitude that gate roundoff alone can leave where the exact value is zero.
  // Don't discard possible outcomes when free rotations can almost cancel or
  // multiply into a tiny amplitude. Even two order-one angles can do this.
  function roundoffBound(ops){
    let freeAngles=0;
    for(const {g,a} of ops){
      if(!sim.rotated.includes(g))continue;
      if(Math.abs(a)>8*Math.PI)return 0;
      const unit=g==="cp"?Math.PI:Math.PI/2,offset=Math.abs(a-Math.round(a/unit)*unit);
      if(offset===0)continue;
      // A T gate also provides a fixed pi/4 phase.
      const quarter=Math.abs(a-Math.round(a/(Math.PI/4))*(Math.PI/4));
      if(quarter!==0&&quarter<=1e-6)return 0;
      if(++freeAngles>1)return 0;
    }
    return 8*(ops.length+1)*Number.EPSILON;
  }
  function distribution(v,ops){
    const cutoff=roundoffBound(ops)**2;
    const p=sim.probabilities(v).map(x=>x<=cutoff?0:x),norm=p.reduce((s,x)=>s+x,0);
    return p.map(x=>x/norm);
  }
  function probabilityGap(x,y){
    const gap=Math.abs(x-y);
    return gap<=amplitudeNoise*Math.max(x,y)?0:gap;
  }
  function distance(p,q){
    // For a common majority outcome, recover its change from the other
    // branches. Direct subtraction near 1 can lose the entire difference.
    const majority=p.findIndex((x,i)=>x>.5&&q[i]>.5);
    let gain=0,loss=0;
    const gaps=p.map((x,i)=>{
      if(i===majority)return 0;
      const gap=probabilityGap(x,q[i]);
      if(x>q[i])loss+=gap;else gain+=gap;
      return gap;
    });
    if(majority>=0)gaps[majority]=Math.abs(gain-loss);
    // Equal for exact distributions; one side may have rounded away.
    return {gaps,tv:clamp(Math.max(gain,loss))};
  }
  function compareReadout(n,vectors,prefixes,basis){
    if(basis!=="Z"&&basis!=="X")throw Error("Choose X or Z.");
    const change=basis==="X"?Array.from({length:n},(_,q)=>h(q)):[];
    const probabilities=vectors.map((v,i)=>distribution(change.length?sim.evolve(n,change,v):v,[...prefixes[i],...change]));
    return {probabilities,...distance(...probabilities)};
  }
  function boundaries(a,b,stop){
    const end=Math.max(a.ops.length,b.ops.length);
    const t=stop==null?end:bounded(stop,0,end,"Check after gate");
    return [Math.min(t,a.ops.length),Math.min(t,b.ops.length)];
  }
  function tracePrograms(a,b,{input="",basis="Z",wire=0}={}){
    pair(a,b);bounded(wire,0,a.n-1,"observed wire");
    const prep=product(a.n,input),v=sim.evolve(a.n,prep);
    const frames=[a,b].map(p=>{let s=v;return [s,...p.ops.map(op=>s=sim.evolve(p.n,[op],s))];});
    const rows=Array.from({length:Math.max(a.ops.length,b.ops.length)+1},(_,stop)=>{
      const at=boundaries(a,b,stop),[u,w]=at.map((j,k)=>frames[k][j]);
      const prefixes=[a,b].map((p,i)=>[...prep,...p.ops.slice(0,at[i])]);
      const readout=compareReadout(a.n,[u,w],prefixes,basis);
      return {stop,at,n:a.n,vectors:[u,w],...readout,...comparePureStates(u,w,readout.tv),states:[snapshot(u,a.n,wire),snapshot(w,b.n,wire)],
        raw:Math.hypot(...w.map((c,i)=>c-u[i]))};
    });
    return {n:a.n,rows,firstState:rows.find(r=>r.differs)?.stop??null,firstDist:rows.find(r=>r.tv>epsilon)?.stop??null};
  }
  function repairGate(a,b,index){
    pair(a,b);bounded(index,0,a.ops.length-1,"gate index");
    if(a.ops.length!==b.ops.length||a.ops.some((op,i)=>op.q.join()!==b.ops[i].q.join()))
      throw Error("A one-gate replacement needs matching gate positions and operand wires. Align the circuits manually first.");
    const next=copyProgram(b),op=a.ops[index];
    next.ops[index]={...op,q:[...op.q],...(b.ops[index].column==null?{}:{column:b.ops[index].column})};
    return next;
  }
  function testPrograms(a,b,inputs,{wire=0,basis="Z"}={}){
    pair(a,b);bounded(wire,0,a.n-1,"observed wire");
    if(!["Z","X"].includes(basis))throw Error("Use Z or X for the final measurement distribution.");
    if(!Array.isArray(inputs)||inputs.length<1||inputs.length>32)throw Error("Use 1-32 product inputs.");
    return inputs.map(input=>{
      if(typeof input!=="string" || input.length!==a.n)throw Error("Every test word must match the wire count.");
      const prep=product(a.n,input),prefixes=[a,b].map(p=>[...prep,...p.ops]);
      const [u,v]=prefixes.map(ops=>sim.evolve(a.n,ops)),readout=compareReadout(a.n,[u,v],prefixes,basis);
      return {input,n:a.n,basis,vectors:[u,v],...readout,...comparePureStates(u,v,readout.tv),states:[snapshot(u,a.n,wire),snapshot(v,b.n,wire)]};
    });
  }
  function testVerdict(rows,criterion="distribution"){
    if(!["distribution","state"].includes(criterion))throw Error("Choose final distribution or full state.");
    // The state rule still tests 1 - F, not trace distance. Squaring the latter
    // keeps the error measurable even if F itself rounded to one.
    const errors=rows.map(r=>criterion==="distribution"?r.tv:r.traceDistance==null?1-r.f:r.traceDistance**2);
    const failed=errors.map(error=>error>epsilon);
    return {criterion,errors,failed,count:failed.filter(Boolean).length,detected:failed.some(Boolean)};
  }
  // Flip the flag iff the decoded word is nonzero. Clean scratch wires
  // compute a multi-control AND and are uncomputed before restoring the data.
  function mismatchFlag(n,property,wire){
    const flag=n, data=Array.from({length:n},(_,q)=>q);
    const stage=(id,title,why,ops)=>({id,title,why,ops});
    if(property==="wire"||n===1){
      const q=property==="wire"?wire:0;
      const stages=[stage("mark","Record the decoded bit","CX uses decoded q"+q+" as its control and flag q"+flag+" as its target. Starting from flag 0: decoded 0 leaves it 0; decoded 1 flips it to 1. This records a condition, not a copy of an arbitrary quantum state.",[{g:"cx",q:[q,flag]}])];
      return {width:n+1,ops:stages.flatMap(s=>s.ops),stages};
    }
    const chain=[];
    for(let q=1;q<n-1;q++)chain.push({g:"ccx",q:[q===1?0:n+q-1,q,n+q]});
    const flip={g:"ccx",q:[n===2?0:2*n-2,n-1,flag]};
    const stages=[
      stage("preset","Start with flag 1","X on flag q"+flag+" changes 0 to 1. We will clear this provisional failure flag only for the all-zero decoded word. This intermediate 1 is not an assertion result.",[g("x",flag)]),
      stage("invert","Make zero controls usable","X on each data wire swaps 0 and 1. A controlled-X gate responds to controls equal to 1, so these X gates make the original all-zero word the only word with all controls equal to 1.",data.map(q=>g("x",q))),
      ...(chain.length?[stage("helpers","Combine the controls","Each helper starts at 0. The Toffoli chain stores the AND of earlier inverted data bits, allowing ordinary three-qubit gates to test all "+n+" data wires.",chain)]:[]),
      stage("clear","Clear the flag only for a match","The double-controlled X (CCX, or Toffoli) flips the flag only when both controls are 1. Here that means every original decoded data bit was 0. Only that word changes the flag from 1 back to 0.",[flip]),
      ...(chain.length?[stage("uncompute","Reset the helpers","Run the helper-computation gates backwards. Every helper returns to 0; the flag keeps the pass/fail record.",[...chain].reverse())]:[]),
      stage("unmask","Restore the decoded labels","Undo the temporary X gates on the data. The decoded word is back as it was, with flag 0 for the passing word and flag 1 for every failing word.",data.map(q=>g("x",q)))
    ];
    return {width:2*n-1,ops:stages.flatMap(s=>s.ops),stages};
  }
  // P(|X/n - center| > radius) for X ~ Binomial(n, p), summed exactly in log space.
  function binomialOutside(n,p,center,radius){
    if(p<=0)return Number(Math.abs(center)>radius);
    if(p>=1)return Number(Math.abs(1-center)>radius);
    const step=Math.log(p)-Math.log1p(-p);
    let logp=n*Math.log1p(-p),total=0;
    for(let k=0;k<=n;k++){
      if(Math.abs(k/n-center)>radius)total+=Math.exp(logp);
      logp+=Math.log((n-k)/(k+1))+step;
    }
    return clamp(total);
  }
  // A fixed internal generator: power estimates must not consume the caller's random
  // stream, and the same settings must always print the same estimate.
  function steadyRandom(seed=0x2545F491){
    return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  }
  function sampleHistogram(p,shots,random){
    const hist=p.map(()=>0);let sum=0;const edges=p.slice(1).map(x=>sum+=x);
    // Sample failure branches directly: outcome 0 takes the remainder.
    for(let j=0;j<shots;j++){const u=random();hist[edges.findIndex(x=>u<x)+1]++;}
    return hist;
  }
  const halfL1=(p,q)=>p.reduce((sum,x,i)=>sum+Math.abs(x-q[i]),0)/2;
  // The whole-register rates are estimates from this many simulated experiments, not exact values.
  const estimateRuns=shots=>shots>2048?100:300;
  // Share of simulated experiments in which the whole-register frequency test would flag.
  function simulatedFlagRate(p,reference,shots,radius){
    const random=steadyRandom(),trials=estimateRuns(shots);let flagged=0;
    for(let t=0;t<trials;t++)if(halfL1(sampleHistogram(p,shots,random).map(c=>c/shots),reference)>radius)flagged++;
    return flagged/trials;
  }
  // A sample can only contain outcomes in the candidate's support. TVD is at least
  // the reference mass outside it, and largest when all shots give its rarest word.
  // Use these bounds, not a rounded or Monte Carlo flag rate, to claim certainty.
  function gapBounds(reference,candidate,observedGap){
    const possible=reference.filter((_,i)=>candidate[i]>0);
    // With just one possible histogram, reuse the actual comparison down to its last bit.
    if(possible.length===1)return {min:observedGap,max:observedGap};
    return {min:clamp(1-possible.reduce((s,p)=>s+p,0)),max:clamp(1-Math.min(...possible))};
  }
  /* scope: a statistical check reads one wire ("wire") or every data wire ("register").
     Besides the sampled evidence, the result says what a simulator can know and hardware
     cannot: whether the two states really differ (differs), whether this check could see
     that difference at all (visible), how often it would flag with this many shots
     (detectProb), and what reading does to each program (retainedBoth). */
  function checkPrograms(a,b,{method="projection",property="target",scope="wire",input="",stop,wire=0,basis="Z",shots=256}={},random=Math.random){
    pair(a,b);bounded(wire,0,a.n-1,"observed wire");bounded(shots,1,8192,"shots");
    if(!["projection","statistical","ancilla"].includes(method)||!["target","wire"].includes(property)||
       !["wire","register"].includes(scope)||!["X","Z"].includes(basis))throw Error("Unknown checker setting.");
    const n=a.n,at=boundaries(a,b,stop),prep=product(n,input);
    const prefixes=[a,b].map((p,k)=>[...prep,...p.ops.slice(0,at[k])]),target=prefixes[0];
    const initialStates=prefixes.map(ops=>sim.evolve(n,ops));
    const stat=method==="statistical",joint=stat&&scope==="register";
    const flag=method==="ancilla"?mismatchFlag(n,property,wire):null,width=flag?.width??n;
    const blocks=stat?[{name:"Set the readout basis",ops:basis!=="X"?[]:joint?Array.from({length:n},(_,q)=>h(q)):[h(wire)]}]:
      [{name:"Undo the target preparation",ops:inverse(target)},...(flag?[
        {name:"Write mismatch to flag q"+n,ops:flag.ops},{name:"Restore the data basis",ops:target}]:[])];
    const gates=blocks.flatMap(x=>x.ops);
    function replay(k,j){
      bounded(j,0,gates.length,"checker step");
      const v=new Float64Array(2*(1<<width));v.set(initialStates[k]);
      return sim.evolve(width,gates.slice(0,j),v);
    }
    const final=[0,1].map(k=>replay(k,gates.length)),full=joint||(method==="projection"&&property==="target");
    const dists=final.map((v,k)=>distribution(v,[...prefixes[k],...gates])),exactGap=joint?distance(...dists).tv:null;
    function exact(v,k){
      if(stat)return one(v,wire);
      if(method==="ancilla"||property==="wire")return one(v,flag?n:wire,inverseNoise);
      // Sum failure branches directly: small failures are lost in 1 - P(pass).
      const failure=branchProbability(clamp(dists[k].slice(1).reduce((s,p)=>s+p,0)));
      // Use the same decoded distribution for sampling and post-read fidelity.
      if(failure===0){dists[k].fill(0);dists[k][0]=1;}
      return failure;
    }
    const rates=final.map(exact);
    const bins=final.map((v,k)=>{
      if(!full){const ones=draws(rates[k],shots,random);return [shots-ones,ones];}
      // Sample the actual word once per shot. For a projection all nonzero words are
      // reject branches; counting them must reproduce the displayed verdict.
      return sampleHistogram(dists[k],shots,random);
    });
    const counts=bins.map(hist=>shots-hist[0]),outcomes=bins[0].map((_,i)=>({
      label:full?sim.display.bits(i,n):String(i),counts:bins.map(hist=>hist[i])
    }));
    // One planned comparison with a false-alarm bound of 5%. For two outcomes this is
    // sqrt(ln 40 / 2N); for K outcomes the union bound over outcome subsets gives ln((2^K-2) 20).
    const radius=toleranceFor(n,shots,joint);
    const observedGap=joint?distance(bins[1].map(c=>c/shots),dists[0]).tv:stat?probabilityGap(counts[1]/shots,rates[0]):null;
    const flagged=stat?observedGap>radius:counts[1]>0;
    const measure=flag?"Measure flag q"+n+": 1 rejects.":joint?"Measure every data wire in "+basis+"; compare the whole distribution with the reference.":
      stat?"Measure q"+wire+" in "+basis+"; count ones.":
      property==="target"?"Measure all data wires in Z: any nonzero word rejects.":"Measure decoded q"+wire+" in Z: 1 rejects.";
    // Fidelity of each program to itself after the reading, with the outcome forgotten.
    const retainedBoth=final.map((v,k)=>full?dists[k].reduce((s,p)=>s+p*p,0):rates[k]**2+(1-rates[k])**2);
    const decoded=stat?null:initialStates.map(v=>snapshot(sim.evolve(n,blocks[0].ops,v),n,wire));
    const readoutGap=joint?exactGap:stat?probabilityGap(rates[1],rates[0]):rates[1];
    const visible=readoutGap>epsilon;
    const {f,traceDistance,differs}=comparePureStates(...initialStates,readoutGap);
    const bounds=stat?gapBounds(...(joint?dists:rates.map(p=>[1-p,p])),observedGap):null;
    const blocked=stat&&bounds.max<=radius,guaranteed=stat&&bounds.min>radius;
    // Preserve small projection failure probabilities even when 1 - p rounds to 1.
    const anyFailure=p=>-Math.expm1(shots*Math.log1p(-p));
    const detectProb=blocked?0:guaranteed?1:joint?simulatedFlagRate(dists[1],dists[0],shots,radius):stat?binomialOutside(shots,rates[1],rates[0],radius):anyFailure(rates[1]);
    const falseAlarm=joint?simulatedFlagRate(dists[0],dists[0],shots,radius):stat?binomialOutside(shots,rates[0],rates[0],radius):anyFailure(rates[0]);
    // A decoded failure is impossible for the ideal target. The numerical
    // readout cutoff is not a statistical false-alarm rule for such a failure.
    const signal=visible||(!stat&&rates[1]>inverseNoise);
    const outcome=flagged?(signal?"detected":"false-alarm"):!differs?"consistent":!signal?"blind":blocked?"missed-threshold":"missed-sampling";
    // The three statistical assertion types of Huang and Martonosi, read off the reference.
    // A projection or flag on one decoded wire of a wider register checks less than the whole state.
    let kind=property==="wire"&&n>1?"wire":"state";
    if(stat){
      const ref=joint?dists[0]:[1-rates[0],rates[0]],support=ref.filter(x=>x>1e-9).length;
      const single=q=>dists[0].reduce((sum,x,i)=>sum+((i>>q)&1?x:0),0);
      const independent=joint&&halfL1(dists[0],dists[0].map((_,i)=>Array.from({length:n},(_,q)=>(i>>q)&1?single(q):1-single(q)).reduce((x,y)=>x*y,1)))<1e-9;
      kind=support===1?"classical":joint&&!independent?"entanglement":ref.every(x=>Math.abs(x-1/ref.length)<1e-9)?"superposition":"distribution";
    }
    return {method,property,scope:joint?"register":"wire",joint,kind,wire,basis,n,at,shots,width,prefixes,blocks,gates,measure,rates,counts,outcomes,decoded,radius,flagged,flagStages:flag?.stages??[],
      retained:retainedBoth[1],retainedBoth,reference:dists[0],exactGap,observedGap,differs,visible,bounds,blocked,guaranteed,detectProb,falseAlarm,estimateRuns:joint?estimateRuns(shots):null,outcome,
      states:initialStates.map(v=>snapshot(v,n,wire)),f,traceDistance,readoutGap,
      step(j){const v=replay(1,j);return {...snapshot(v,width,wire),flag:flag?one(v,n):null};}};
  }
  // A full execution from zero, not a detached inverse circuit with an unexplained input.
  function checkerWalkthrough(r){
    const flag=r.method==="ancilla",stat=r.method==="statistical";
    const phases=[{id:"candidate",title:"Run the candidate",why:"Start every wire in |0⟩. Apply the selected input preparation and the candidate up to the checkpoint. These are the program's gates, not the assertion gates.",ops:r.prefixes[1]},
      ...(stat?[{id:"basis",title:"Choose the measurement basis",why:r.basis==="X"?"H changes an X-basis reading into a Z-basis measurement.":"Z readout needs no extra gate.",ops:r.gates}]:[
        {id:"decode",title:"Undo the reference",why:"Reverse the complete reference preparation and invert each gate. The expected state becomes all zeros. We undo the reference, not the candidate: undoing the candidate would erase its own mistakes.",ops:r.blocks[0].ops},
        ...(flag?[...r.flagStages,{id:"restore",title:"Restore the data basis",why:"Reapply the reference preparation. This undoes the change of basis, not a bug in the candidate. The flag keeps its record. A state split between pass and fail remains correlated with the flag; reading that flag will select a branch.",ops:r.prefixes[0]}]:[])
      ])];
    let cursor=0,column=-1;
    const ops=[];
    for(const phase of phases){
      phase.start=cursor;let previous=null;
      for(const op of phase.ops){
        if(!previous||!Number.isInteger(op.column)||op.column!==previous.column)column++;
        ops.push({...op,q:[...op.q],column});previous=op;cursor++;
      }
      phase.end=cursor;
    }
    return {phases,ops,width:r.width,step(j){
      bounded(j,0,ops.length,"execution step");
      const vector=sim.evolve(r.width,ops.slice(0,j)),p=sim.probabilities(vector).map(branchProbability);
      const words=Array.from({length:1<<r.n},(_,i)=>({word:sim.display.bits(i,r.n),p:0,flag:[0,0]}));
      p.forEach((prob,i)=>{const row=words[i&((1<<r.n)-1)];row.p+=prob;row.flag[(i>>r.n)&1]+=prob;});
      const support=p.map((prob,i)=>({prob,i})).filter(x=>x.prob>1e-12).sort((a,b)=>b.prob-a.prob);
      const indices=support.slice(0,8).map(x=>x.i).sort((a,b)=>a-b);
      return {vector,words,flag:flag?one(vector,r.n):null,
        state:sim.display.state(vector,r.width,indices,support.length>8),omitted:Math.max(0,support.length-8)};
    }};
  }
  // The same pair of programs under every check, without consuming the caller's randomness.
  function compareChecks(a,b,{input="",stop,wire=0,basis="Z",shots=256}={}){
    pair(a,b);
    const variants=[["statistical","wire"],...(a.n>1?[["statistical","register"]]:[]),["projection","wire"],["ancilla","wire"]];
    return variants.map(([method,scope])=>{
      const r=checkPrograms(a,b,{method,scope,property:"target",input,stop,wire,basis,shots},steadyRandom(7));
      return {method,scope:r.scope,reads:r.joint?a.n+" data bit"+(a.n===1?"":"s")+" in "+basis:method==="statistical"?"q"+wire+" in "+basis:
          method==="projection"?a.n+" decoded bit"+(a.n===1?"":"s"):"1 flag bit",
        differs:r.differs,visible:r.visible,readoutGap:r.readoutGap,blocked:r.blocked,guaranteed:r.guaranteed,detectProb:r.detectProb,falseAlarm:r.falseAlarm,estimateRuns:r.estimateRuns,retainedBoth:r.retainedBoth,gates:r.gates.length,extraWires:r.width-a.n};
    });
  }
  function timeBatches(run,batch,now=()=>performance.now()){
    const times=[[],[]],durations=[[],[]],last=[];
    for(let warmup=0;warmup<3;warmup++){
      run(0);run(1);
    }
    for(let round=0;round<7;round++){
      const order=round%2?[1,0]:[0,1];
      for(const k of order){
        const start=now();
        for(let j=0;j<batch;j++)last[k]=run(k);
        const elapsed=now()-start;
        const ms=elapsed/batch;
        if(!Number.isFinite(ms)||ms<0)throw Error("Invalid timer.");
        durations[k].push(elapsed);
        times[k].push(ms);
      }
    }
    const medians=times.map(t=>[...t].sort((x,y)=>x-y)[3]);
    return {times,durations,last,medians};
  }
  // The smallest change of the clock seen here: often 0.1 ms in a browser, much finer elsewhere.
  // A batch duration resolves one step; a time per run resolves one step divided by the batch size.
  function timerStep(now=()=>performance.now()){
    let step=Infinity;
    for(let k=0;k<3;k++){
      const start=now();let t=start;
      for(let j=0;j<200000&&t===start;j++)t=now();
      if(t>start)step=Math.min(step,t-start);
    }
    return Number.isFinite(step)?step:null;
  }
  // Show a time no finer than its resolution allows, and with at most three significant digits.
  function timeText(ms,resolution){
    if(!Number.isFinite(ms))return "n/a";
    if(ms<=0)return "0";
    // The 1e-6 absorbs clock values such as 0.0999999996 ms for a 0.1 ms step.
    const places=d=>Math.max(0,Math.min(12,d)),sig=places(2-Math.floor(Math.log10(ms)));
    return ms.toFixed(resolution>0?Math.min(sig,places(Math.ceil(-Math.log10(resolution)-1e-6))):sig);
  }
  function fidelityReport(a,b){
    if(!a||!b||a.length!==b.length||a.length<4||a.length%2||
      !Array.from(a).every(Number.isFinite)||!Array.from(b).every(Number.isFinite))
      throw Error("Use two matching interleaved statevectors.");
    const norm=v=>Array.from(v).reduce((s,x)=>s+x*x,0);
    if(Math.abs(norm(a)-1)>1e-9||Math.abs(norm(b)-1)>1e-9)throw Error("Fidelity requires normalized states.");
    let re=0,im=0;const terms=[];
    for(let k=0;k<a.length;k+=2){
      const real=a[k]*b[k]+a[k+1]*b[k+1],imag=a[k]*b[k+1]-a[k+1]*b[k];
      re+=real;im+=imag;terms.push({basis:k/2,a:[a[k],a[k+1]],b:[b[k],b[k+1]],real,imag});
    }
    return {re,im,raw:re*re+im*im,value:fidelity(a,b),terms};
  }
  function measurePrograms(a,b,{input="",wire=0,shots=256}={},now=()=>performance.now(),random=Math.random){
    pair(a,b);bounded(shots,1,8192,"shots");bounded(wire,0,a.n-1,"observed wire");
    const prep=product(a.n,input),plans=[a,b].map(p=>[...prep,...p.ops]);
    const batch=Math.max(1,Math.min(512,Math.floor(131072/(2**a.n*(Math.max(...plans.map(p=>p.length))+1)+shots))));
    const run=k=>{const v=sim.evolve(a.n,plans[k]);return {v,ones:draws(one(v,wire),shots,random)};};
    const {times,durations,last,medians}=timeBatches(run,batch,now),overlap=fidelityReport(last[0].v,last[1].v);
    return {shots,batch,wire,n:a.n,f:overlap.value,overlap,step:timerStep(now),states:last.map(s=>snapshot(s.v,a.n,wire)),
      sides:plans.map((ops,k)=>({...costs(a.n,ops),ms:medians[k],ones:last[k].ones,times:times[k],durations:durations[k]}))};
  }
  function fmt(v){
    // Keep small signals visible, including which side of the roundoff cutoff they fall on.
    if(Math.abs(v)<1e-4){
      const short=Number(v.toPrecision(6));
      return String(short===epsilon?v:short);
    }
    if(v>0.9999&&v<1)return String(v);
    return String(Number(v.toFixed(5)));
  }
  const stateFidelity=r=>r.f===1&&r.differs?"1 (rounded)":fmt(r.f);
  function el(tag,text,cls) {
    const n=document.createElement(tag);
    if(text!==undefined)n.textContent=text;
    if(cls)n.className=cls;
    return n;
  }
  function table(labels,rows,caption) {
    const t=el("table"),hd=el("thead"),body=el("tbody"),head=el("tr");
    for(const text of labels){const cell=el("th",text);cell.scope="col";head.append(cell);}
    hd.append(head);
    for(const row of rows){
      const tr=el("tr");
      row.forEach((v,i)=>{const c=el(i?"td":"th",String(v));if(!i)c.scope="row";tr.append(c);});
      body.append(tr);
    }
    t.append(el("caption",caption),hd,body);
    const scroll=el("div",undefined,"practice-table");scroll.tabIndex=0;scroll.setAttribute("role","region");scroll.setAttribute("aria-label",caption);scroll.append(t);return scroll;
  }
  const readingLists={
    assertions:{
      note:"These examples teach statistical, projection-based and ancilla-assisted assertions. They simplify the methods below; they do not reproduce the cited tools or their benchmarks.",
      items:[
        ["Huang & Martonosi: Statistical Assertions for Validating Patterns and Finding Bugs in Quantum Programs","https://arxiv.org/abs/1905.09721","Connection: repeated measurements provide statistical evidence for an assertion."],
        ["Li et al.: Proq, Projection-based Runtime Assertions for Debugging on a Quantum Computer","https://arxiv.org/abs/1911.12855","Connection: a projector asks whether a state belongs to an allowed subspace. The page illustrates a small decoded-state check."],
        ["Zhou & Byrd: Quantum Circuits for Dynamic Runtime Assertions (2019)","https://arxiv.org/abs/1905.12068","Connection: an auxiliary qubit records a checked property without directly reading every data qubit."],
        ["Liu, Byrd & Zhou: Quantum Circuits for Dynamic Runtime Assertions (ASPLOS 2020)","https://doi.org/10.1145/3373376.3378488","Connection: assertion circuits, error detection and measurement back-action.","https://hzhou.wordpress.ncsu.edu/files/2022/12/ASPLOS2020_camera_ready_copy.pdf"]
      ]
    },
    debugging:{
      note:"This page compares two simulated execution traces to locate their first divergence. It is a teaching trace viewer, not an implementation of MQT Debugger's automated diagnosis.",
      items:[
        ["Rovara, Burgholzer & Wille: A Framework for Debugging Quantum Programs","https://arxiv.org/abs/2412.12269","Connection: use simulation and assertions to investigate where a quantum program goes wrong."],
        ["MQT Debugger documentation: stepping and breakpoints","https://mqt.readthedocs.io/projects/debugger/en/stable/quickstart.html","Tool documentation, not a paper: demonstrates instruction-by-instruction execution and diagnostic workflows."]
      ]
    },
    mutation:{
      note:"This exercise changes one editable circuit and tests that changed version. It illustrates mutation testing; it is not QMutPy or an automated mutation campaign.",
      items:[
        ["Fortunato, Campos & Abreu: Mutation Testing of Quantum Programs Written in QISKit","https://jose.github.io/assets/pdfs/ICSE2022-paper.pdf","Connection: insert, remove or replace gates, then evaluate whether tests detect the resulting mutants."],
        ["Wang et al.: QDiff, Differential Testing of Quantum Software Stacks","https://web.cs.ucla.edu/~miryung/Publications/ase2021-qdiff.pdf","Related comparison method: expose output disagreements between intended-equivalent variants. This exercise uses editable circuit pairs in one simulator, not QDiff's multi-stack testing."]
      ]
    },
    testing:{
      note:"This page tests final outputs against a trusted circuit on selected inputs. It runs one simulator, not multiple quantum SDKs. Mutation generation is taught on its own page.",
      items:[
        ["Wang et al.: QDiff, Differential Testing of Quantum Software Stacks","https://web.cs.ucla.edu/~miryung/Publications/ase2021-qdiff.pdf","Connection: compare intended-equivalent program variants to expose disagreements; this page uses one simulator and editable circuit pairs."]
      ]
    },
    performance:{
      note:"This page measures browser simulation and sampling time, circuit resources and squared pure-state fidelity. It does not run a hardware benchmark or estimate QPU execution time.",
      items:[
        ["Lubinski et al.: Application-Oriented Performance Benchmarks for Quantum Computing","https://arxiv.org/abs/2110.03137","Connection: report result quality together with circuit size and time, rather than claiming success from one metric. The paper's hardware benchmark is not reproduced here."],
        ["Qiskit documentation: state fidelity","https://quantum.cloud.ibm.com/docs/en/api/qiskit/quantum_info#state_fidelity","API documentation, not a paper: defines the squared-fidelity convention. For pure states it reduces to the squared magnitude of their overlap."]
      ]
    }
  };
  function sources(key) {
    const reading=readingLists[key],d=el("details",undefined,"sp-sources"),ul=el("ul");
    d.dataset.sources=key;
    d.append(el("summary","Methods and public sources"));
    d.append(el("p",reading.note),el("p","Links open in a new tab so your experiment stays here.","sp-note"));
    const link=(title,url)=>{const a=el("a",title);a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a;};
    for(const [title,url,connection,pdf] of reading.items){
      const li=el("li");li.append(link(title,url),el("p",connection,"sp-source-connection"));
      if(pdf)li.append(link("Open-access author PDF",pdf));
      ul.append(li);
    }
    d.append(ul);return d;
  }
  const pages={
    mutation:{tag:"01 / Mutation testing",why:"Would your tests catch a wrong gate?",
      how:"Start with a trusted circuit. Make one deliberate edit to create a mutant, then run the same tests on it. The question is whether your tests detect that edit, not whether every edit necessarily creates a bug.",
      try:"The reference applies H; the mutant applies X. Run with input 0 and compare the final Z distributions: 50/50 versus always 1. Then try RZ(0) identity against Z to see a phase change that a Z-distribution test misses.",run:"Test this mutant"},
    assertions:{tag:"02 / Assertions",why:"Three ways to check a quantum program",
      how:"Work from top to bottom: choose a method and read how it works, look at the two programs, run the check, then read the result.",run:"Run the check"},
    debugging:{tag:"03 / Debugging",why:"Find where the circuit deviates from the expected state",how:"Run the intended circuit and the circuit being checked on the same input. Compare their quantum states and measurement probabilities after each gate.",
      try:"Trace the phase fault. Find the gate where fidelity drops, then the later gate where the Z histogram changes.",run:"Trace both circuits"},
    testing:{tag:"02 / Final-output testing",why:"Do the final measurement distributions match?",how:"Prepare the same input, run both complete circuits, then compare their final distributions in one selected measurement basis. The reference supplies the expected probabilities. This test does not inspect intermediate gates.",
      try:"Choose a gate in either workbench to inspect its effect and matrix. Change one gate, keep the input suite fixed, and compare the final distributions. Switch the readout basis in a separate run to check whether the conclusion depends on what was measured.",run:"Run the input suite"},
    performance:{tag:"Performance",why:"Do equivalent gates take the same time?",how:"Time two aligned versions on this browser, then check their output states. Equal gate counts do not guarantee equal measured time, and browser timing is not hardware timing.",
      try:"The final reference gate is RZ(pi); the candidate uses Z. They differ only by a global phase. Measure both, then replace the candidate's Z with X and check the output again. No speedup is assumed.",run:"Measure both circuits"}
  };
  const checks={
    statistical:{name:"Statistical assertion",tab:"Count and compare",
      idea:"Run the program many times, measure, and compare the counts with what the trusted version predicts.",
      principle:["One reading of a quantum state is a single random bit string, and unless its outcome was certain it changes the state. What can be reproduced is the distribution of the readings: the state at the checkpoint fixes it.",
        "So the check prepares the program again and again, measures at the checkpoint, and asks a statistics question: do the observed frequencies fit what the reference predicts, or is the gap larger than chance alone would produce?"],
      formula:"Flag when the measured difference exceeds the sampling tolerance. This is a probability difference, not a count of shots. The formulas and examples below explain the threshold before you run the check.",
      how:[["Prepare","Start a fresh copy of the program and run it up to the checkpoint."],
        ["Measure","Read the chosen wire, or every wire, in the chosen basis and record the bits. Unless the outcome was certain, this copy is now changed."],
        ["Repeat and compare","Do this for N shots. Compare the fraction of ones, or the whole histogram, with the reference value; flag a gap above the tolerance."]],
      sketch:"Sketch: the program runs to the checkpoint, one wire is measured, and the counts of many shots are compared with the expected counts.",
      catches:"A change in the measured probabilities, such as a bit flip, if the sampled gap exceeds the tolerance. Too few shots can make that impossible.",
      misses:"Any bug that leaves these probabilities unchanged: a sign (phase) error read in the wrong basis, or a lost correlation when one wire is read alone. More shots do not help.",
      cost:"N fresh runs and no extra qubit. A reading in Z needs no extra gate; a reading in X adds one H gate on each read wire just before the measurement.",
      after:"Reading changes nothing only when its outcome is certain (for example a wire that is surely 0). Otherwise the reading changes the state: the check must be the last step of each run, or run on separate copies.",
      question:"This wire should read 0. Did replacing Z with X flip it?",why:"The reference Z leaves input |0⟩ unchanged. The candidate uses X in the same slot. Count how often each gives 1; a big enough change in the rate is a reason to flag it.",
      rule:"Flag if |observed fraction of ones − expected probability| > tolerance.",
      meaning:"The expectation comes from the exact reference circuit. More fresh shots shrink the tolerance; one shot is not a pass or a failure.",
      example:"Bit flip on q0",steps:[
        ["Prepare","Start each shot at |0⟩. Apply Z on q0 in the reference and X in the candidate. Both circuits have one gate."],
        ["Measure","Read q0 in Z. The reference predicts 0 every time; the flipped candidate predicts 1."],
        ["Compare","Count the candidate ones. Compare their fraction with 0, allowing for sampling variation."]]},
    projection:{name:"Projection assertion",tab:"Undo and expect zeros",
      idea:"Run the candidate, then the inverse of the reference. Check whether the register returns to its initial state.",
      principle:["Start in 00…0 and run the candidate circuit. Next, apply the inverse of the trusted reference circuit. If the candidate prepared the expected state, this brings the register back to 00…0. Measure every wire: a nonzero bit string flags a mismatch.",
        "An inverse circuit reverses the gate order AND replaces each gate by its inverse: H, X, Y and Z undo themselves; RY(θ) becomes RY(−θ), and S becomes S†. Undo the reference, not the candidate: a candidate followed by its own inverse would cancel its mistakes too.",
        "If you choose a nonzero or superposition input below, its preparation is included in the reference inverse, so the final check is still for 00…0. A wrong state can sometimes also produce all zeros; repeat on fresh preparations. Passing finitely many shots is evidence, not proof of equality."],
      formula:String.raw`\( |0\cdots0\rangle \xrightarrow{V\;\text{(candidate)}} |\phi\rangle \xrightarrow{U^\dagger\;\text{(reference inverse)}} U^\dagger|\phi\rangle \xrightarrow{\text{measure}} 00\cdots0\;? \) The pass probability is \(P(00\cdots0)=|\langle\psi_{\mathrm{ref}}|\phi\rangle|^2\). A global phase does not affect this check.`,
      how:[["Run the candidate","Prepare a fresh copy and run it up to the checkpoint."],
        ["Undo the reference","Append the gates of the reference in reverse order, each one inverted."],
        ["Read the data","Measure the data wires. All zeros passes; any 1 flags. Repeat for N shots."]],
      sketch:"Sketch: after the candidate program, the reference preparation is run backwards and every data wire is measured; all zeros means pass.",
      catches:"Any difference from the expected state, including a sign error that no single-wire histogram shows.",
      misses:"Nothing about the state except a global phase, which is not a physical difference. A small difference needs many shots, and the check needs the reference circuit.",
      cost:"Extra gates (the reversed reference) on every run. No extra qubit.",
      after:"The inverse leaves the data in the decoded basis. To continue with the original state, apply the reference preparation again after measuring. A state spread over several decoded outcomes is disturbed by the measurement, even if the basis is restored.",
      question:"The Bell pair looks right on one wire. Did its sign change?",why:"Replacing the explicit RZ(0) phase slot with Z changes the plus between 00 and 11 to a minus. Either wire still reads 50/50 in Z or X. Undo the reference: only the intended state comes back as 00.",
      rule:"P(all zeros after undo) = |⟨reference|candidate⟩|².",
      meaning:"Undoing the preparation turns the intended state into all zeros. A nonzero decoded word is evidence against an exact match for this input.",
      example:"Hidden Bell phase",steps:[
        ["Prepare","Both circuits have three slots: H q0, CX q0→q1, then RZ(0) q0 in the reference or Z q0 in the candidate. RZ(0) is the identity."],
        ["Decode","Undo the reference: RZ(0), CX q0→q1, then H q0. The Bell plus sign decodes to 00; the minus sign to 10 (left to right: q0 q1)."],
        ["Read the data","Measure both wires in Z. Word 00 passes; 10 fails (q0 first). Any nonzero word fails, not just 10."]]},
    ancilla:{name:"Ancilla assertion",tab:"A flag on a spare qubit",
      idea:"Write “pass” or “fail” onto a spare qubit and measure only that qubit.",
      principle:["Ancilla means an extra working qubit. Here it is a one-bit alarm: 0 means pass, 1 means mismatch. It is not one of the program's data qubits and does not hold a copy of their quantum state.",
        "First undo the trusted reference, so matching data become all zeros. Reversible gates then record whether the decoded data satisfy the condition. Finally reapply the reference and measure only the alarm. Each shot starts with fresh data and a fresh flag in 0.",
        "The flag can become entangled with the data. Measuring only the flag still changes data that are in a superposition of pass and fail. A matching state is preserved in this ideal check; that is not a guarantee of harmless measurement on every state."],
      formula:String.raw`For an all-zero condition: \( |x\rangle|0\rangle_{\rm flag}\longmapsto |x\rangle|[x\ne 0\cdots0]\rangle_{\rm flag} \). The bracket is 0 for a match and 1 otherwise.`,
      how:[["Decode","Undo the reference preparation, as in the projection check."],
        ["Mark the flag","Flip the flag to 1, then flip it back only if every decoded data bit is 0."],
        ["Restore and read","Apply the reference preparation again to restore the data, then measure the flag only: 0 passes, 1 flags."]],
      sketch:"Sketch: the reference is undone; X sets the spare flag qubit to 1, and it is flipped back to 0 only if the decoded data are all zeros; the reference is applied again, and only the flag is measured.",
      catches:"The same differences as the projection check.",
      misses:"The same blind spots as the condition it tests. A state that mixes passing and failing parts is still changed when the flag is read.",
      cost:"Extra qubits: the flag, plus n − 2 helper wires when the whole state of n ≥ 3 data wires is checked (4 extra wires for 5 data wires). Each helper wire starts at 0 and is returned to 0. The most gates of the three; on real hardware every extra gate adds noise.",
      after:"A state entirely in the passing subspace is unchanged. A superposition of passing and failing components collapses when the flag is measured, even though the data wires are not read directly.",
      question:"Can one spare wire catch the Bell error?",why:"You want a warning without reading both data wires. Let a spare wire record the answer: 0 means the pair passed; 1 means the check found a mismatch.",
      rule:"|decoded word, 0⟩ → |decoded word, fail(word)⟩.",
      meaning:"The flag starts at 0. Reversible gates set it to 1 only on failing branches. This records one property; it does not copy the data state. The literature calls this a dynamic runtime assertion; it is the same trick as the auxiliary qubits of the repetition code.",
      example:"Bell phase with a flag",steps:[
        ["Decode","Prepare the Bell pair and an explicit RZ(0) phase slot, replaced by Z in the candidate. Undo the reference with RZ(0), CX q0→q1 and H q0: reference 00, candidate 10 (q0 first)."],
        ["Mark","Flip flag q2 to 1. Apply X to q0 and q1, CCX q0,q1→q2, then undo both data X gates. Only decoded 00 clears the flag."],
        ["Restore and read","Apply H q0, CX q0→q1 and RZ(0) to restore the reference basis. Measure only q2. A superposition of pass and fail can still be disturbed."]]}
  };
  const guides={
    mutation:["Generate a change, then test whether it is detected",
      ["Create one mutant","Copy the reference to the candidate, select a candidate gate, then use Replace gate with and Apply changes. Only its gate or angle changes; structural edits affect both circuits."],
      ["Choose the tests","Fix the input list and the comparison rule. By default we compare final measurement distributions, not intermediate states."],
      ["Read the verdict","At least one failed test kills the mutant. If every chosen test passes, it survives these tests; this does not establish equivalence."]],
    debugging:["Trace a difference",
      ["Align the runs","Finish preparing the same input on both sides. That is step 0. Compare after each program gate, without counting preparation gates."],
      ["Use two views","Trace distance compares whole states and ignores global phase. For pure states it equals the square root of 1 minus fidelity. A histogram compares outcomes in one basis."],
      ["Find the first split","Step to the first state difference. Does the histogram change there, later, or never?"]],
    testing:["Build an input suite",
      ["Choose the inputs","Choose binary inputs, add phase-sensitive inputs, or enter your own list. The input choice is not the measurement basis."],
      ["Run to the end","For each input, run both complete circuits. No intermediate checkpoint is checked here."],
      ["Apply the selected rule","By default, compare the final distributions using TVD in Z or X. Full-state fidelity is a separate simulator-only option, not an extra hidden pass/fail condition."]],
    performance:["Compare like with like",
      ["Check the output","Use the same input and shot count. Fidelity near 1 means the outputs are close for this input."],
      ["Warm up, then time","The browser runs each circuit three times before timing alternating batches of simulation and sampling."],
      ["Read time and depth","Compare the median times and the gate layers. Browser milliseconds are not hardware time."]]
  };
  // A sketch of the check: what is appended to the program and what is measured.
  function schematic(id,wireOnly,sketch){
    const NS="http://www.w3.org/2000/svg",W=470,H=id==="ancilla"?140:96;
    const node=(tag,attrs,text)=>{const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(text!==undefined)e.textContent=text;return e;};
    const root=node("svg",{viewBox:"0 0 "+W+" "+H,role:"img","aria-label":sketch,class:"sp-sketch"});
    const wire=(y,label,x2=W-8)=>root.append(node("line",{x1:44,y1:y,x2,y2:y,class:"sk-wire"}),node("text",{x:4,y:y+4,class:"sk-label"},label));
    const box=(x,w,text,cls="sk-box",top=12,height=58)=>{
      root.append(node("rect",{x,y:top,width:w,height,rx:4,class:cls}));
      text.split("\n").forEach((line,i,all)=>root.append(node("text",{x:x+w/2,y:top+height/2+4+(i-(all.length-1)/2)*13,"text-anchor":"middle",class:"sk-text"},line)));
    };
    const meter=(x,y)=>root.append(node("rect",{x:x-13,y:y-13,width:26,height:26,rx:4,class:"sk-meter"}),
      node("path",{d:"M"+(x-8)+" "+(y+6)+" A8 8 0 0 1 "+(x+8)+" "+(y+6),class:"sk-arc"}),node("line",{x1:x,y1:y+6,x2:x+6,y2:y-6,class:"sk-arc"}));
    const note=(x,y,text)=>root.append(node("text",{x,y,class:"sk-note"},text));
    if(id==="statistical"){
      wire(28,"q0",250);wire(56,"q1",236);box(58,150,"program up to\nthe checkpoint");meter(250,28);
      note(272,32,"0 or 1");note(244,60,"not read");note(338,40,"repeat for N shots,");note(338,56,"then compare the counts");
    }else if(wireOnly){
      wire(28,"qj",id==="projection"?344:W-8);wire(56,"rest",id==="projection"?328:W-8);
      box(52,80,"candidate\nprogram");box(140,92,"reference,\nbackwards","sk-box sk-undo");
      if(id==="projection"){
        meter(344,28);note(368,32,"0 = pass");note(342,60,"not read");
      }else{
        wire(112,"flag",370);
        root.append(node("line",{x1:271,y1:28,x2:271,y2:112,class:"sk-wire"}),node("circle",{cx:271,cy:28,r:4,fill:"currentColor"}),
          node("circle",{cx:271,cy:112,r:11,class:"sk-xor"}),node("line",{x1:260,y1:112,x2:282,y2:112,class:"sk-plus"}),
          node("line",{x1:271,y1:101,x2:271,y2:123,class:"sk-plus"}));
        box(310,84,"reference\nagain");meter(370,112);note(392,116,"0 = pass");
      }
    }else if(id==="projection"){
      wire(28,"q0",344);wire(56,"q1",344);box(58,104,"candidate\nprogram");box(174,124,"reference,\nrun backwards","sk-box sk-undo");meter(344,28);meter(344,56);
      note(368,32,"0 ?");note(368,60,"0 ?");note(398,46,"all 0 = pass");
    }else{
      // The flag is set to 1 first; the controlled flip returns it to 0 only for all-zero data.
      wire(28,"q0");wire(56,"q1");wire(112,"flag",370);box(52,80,"candidate\nprogram");box(140,92,"reference,\nbackwards","sk-box sk-undo");
      box(196,26,"X","sk-box",100,24);box(240,62,"all 0 ?","sk-box sk-test");root.append(node("line",{x1:271,y1:70,x2:271,y2:112,class:"sk-wire"}),node("circle",{cx:271,cy:112,r:11,class:"sk-xor"}),
        node("line",{x1:260,y1:112,x2:282,y2:112,class:"sk-plus"}),node("line",{x1:271,y1:101,x2:271,y2:123,class:"sk-plus"}));
      box(310,84,"reference\nagain");meter(370,112);note(402,24,"data go on");note(392,108,"0 = pass");note(392,123,"1 = flag");
    }
    return root;
  }
  // One method at a time: principle, procedure with a sketch, reach and cost, then the example.
  function mathParagraph(text,cls="sp-formula"){
    const p=el("p",undefined,cls);
    if(typeof QuantumMath!=="undefined")QuantumMath.setText(p,text);else p.textContent=text;
    return p;
  }
  function methodRules(id,{n=1,shots=256,joint=false,property="target"}={}){
    const box=el("section",undefined,"sp-method-rules"),valid=Number.isInteger(shots)&&shots>=1&&shots<=8192;
    box.append(el("h5",id==="statistical"?"Decide the tolerance before taking shots":"Decide what passes before taking shots"));
    if(id==="statistical"){
      box.append(el("p","Finite samples fluctuate even when the program is correct. Compare the candidate's sampled frequencies with the exact reference probabilities, not with another noisy sample. Set the rule before looking at the counts."));
      const grid=el("div",undefined,"sp-rule-grid"),single=el("section"),whole=el("section");
      single.append(el("h6","One wire: compare one probability"),mathParagraph(String.raw`\(\hat p=k/N,\qquad \varepsilon=\sqrt{\frac{\ln(2/\alpha)}{2N}}\). Flag if \(|\hat p-p_{\rm ref}|>\varepsilon\).`),
        mathParagraph(String.raw`\(N\) is the number of fresh shots; \(k\) is the number of measured 1s; \(p_{\rm ref}\) is the reference probability of 1. We use \(\alpha=0.05\), so \(\ln(2/\alpha)=\ln40\). This is a two-sided Hoeffding bound.`,""),
        mathParagraph(String.raw`Example: \(N=128\) gives \(\varepsilon\approx0.1200\), or 12.00 percentage points. If \(p_{\rm ref}=50\%\), the allowed frequency is about 38%–62%. In integer counts, 49–79 ones pass; 48 or fewer, or 80 or more, flag. This does not mean 12 shots or a 12% relative error.`,""));
      whole.append(el("h6","All wires: compare the whole distribution"),mathParagraph(String.raw`\(D_{\rm TV}(\hat p,p_{\rm ref})=\frac12\sum_{x=1}^{K}|\hat p_x-p_{{\rm ref},x}|,\qquad \varepsilon_K=\sqrt{\frac{\ln((2^K-2)/\alpha)}{2N}}\). Flag if \(D_{\rm TV}>\varepsilon_K\).`),
        mathParagraph(String.raw`\(K=2^n\) is the number of possible bit strings, not the number \(n\) of qubits. For two wires \(K=4\); with \(N=256\) and \(\alpha=0.05\), \(\varepsilon_K\approx0.1049\). TVD and its threshold use a 0–1 distance scale. This multinomial bound checks all outcomes together; it is not a separate 5% test for every bar.`,""));
      grid.append(single,whole);box.append(grid);
      const radius=valid?toleranceFor(n,shots,joint):null;
      box.append(el("p",valid?"Current settings: "+plural(shots,"shot")+"; "+(joint?"all "+n+" wires, K = "+(2**n)+". Flag if TVD > "+fmt(radius):"one wire. Flag if the absolute probability difference > "+fmt(radius)+" ("+points(radius)+" percentage points)")+".":"Enter a whole number of shots from 1 to 8192 to calculate the current threshold.","sp-rule-live"));
      if(valid&&radius>=1)box.append(el("p","This shot budget gives a threshold of at least 1, so this check cannot flag any distribution. Increase the number of shots or check fewer wires.","sp-note"));
      box.append(el("p","Assumptions: independent, identically prepared shots and an exact reference distribution. If the measured distribution really matches, this one prespecified test has a false-alarm probability of at most 5%. This is not a 95% probability that a passing program is correct, nor a guarantee over many repeated tests. Four times as many shots halves the tolerance; it cannot reveal a phase error invisible in the chosen basis.","sp-note"));
    }else{
      box.append(el("p",property==="wire"&&n>1?"Current condition: only the selected wire must decode to 0. Other wires may differ. This is weaker than checking the whole reference state.":
        "After the reference inverse, the expected data word is 00…0. In the projection check, measure the decoded data. In the ancilla check, encode this same pass/fail question onto a flag and measure only the flag. A failure is a nonzero data word or flag = 1, respectively."),
        el("p","Repeat from a fresh preparation for every shot. One observed failure rejects the condition in this ideal simulation. If all N shots pass, a rare failing branch may still have been missed."),
        mathParagraph(String.raw`If the true failure probability per shot is \(p_{\rm fail}\), then \(P(\text{zero failures in }N\text{ shots})=(1-p_{\rm fail})^N\). Setting this to \(\alpha=0.05\) gives the one-sided 95% upper bound \(p_{\rm fail}\leq1-0.05^{1/N}\), when zero failures are observed.`),
        el("p",valid?"At the current "+shots+" shots, zero failures would give an upper bound of "+percent(1-0.05**(1/shots))+" on failure probability per shot. This is not proof of an identical state, and not a 95% probability that the program is correct.":"Enter a valid shot count to calculate the zero-failure bound.","sp-rule-live"),
        el("h6","What does the measurement change?"),el("p",id==="projection"?
          (property==="wire"?"Measuring the selected wire distinguishes its 0 and 1 branches only. ":"Measuring the decoded data selects one bit string. ")+
          "The circuit has undone the reference; apply the reference again if you want to restore its basis and continue. An expected input returns unchanged after this restoration. A state spread across pass/fail outcomes generally does not.":
          "The checker restores the data basis before reading the flag. An input entirely in one pass/fail subspace is preserved. A superposition of pass and fail is disturbed when the flag is measured; a spare qubit does not eliminate measurement back-action."),
        el("p","To quantify disturbance, compare the post-check state with that same input before the check, forgetting the recorded outcome and restoring the reference basis. Fidelity 1 means unchanged by the check, not necessarily correct. The result section reports the actual values for your run.","sp-note"));
    }
    return box;
  }
  function wireCheck(id){
    const c=checks[id],flag=id==="ancilla";
    return {...c,idea:"Check only the selected wire after undoing the reference.",
      principle:["Call the selected wire qj. Undo the reference preparation, including the input. Every decoded word with bit j equal to 0 passes, whatever the other bits are.",
        flag?"Use one CX to copy bit j to a spare flag initially in 0. Restore the data basis and measure only the flag.":
          "Measure only decoded qj. On a register of more than one wire, even a state orthogonal to the reference can pass with certainty."],
      formula:String.raw`For decoded state \(U^\dagger|\phi\rangle\), \(P(\text{pass})=\sum_{x:x_j=0}|\langle x|U^\dagger|\phi\rangle|^2\).`,
      how:flag?[c.how[0],["Mark the flag","Apply CX from decoded qj to the flag."],c.how[2]]:
        [c.how[0],c.how[1],["Read qj","Only a 1 on decoded qj flags. Repeat on fresh preparations."]],
      sketch:flag?"Sketch: decoded qj controls a flag flip. Restore the reference basis, then read only the flag.":
        "Sketch: measure only qj after the reference inverse. Any remaining wires are not read.",
      catches:"A 1 on the selected decoded wire. A rare failure can take many shots to observe.",
      misses:"Changes that leave the selected decoded bit at 0, including changes confined to other decoded wires.",
      cost:flag?"One flag qubit, one CX, the reference inverse and the reference preparation. No helper wires.":c.cost,
      after:flag?c.after:"Reading qj removes coherence between its 0 and 1 branches. Reapply the reference to restore the data basis."};
  }
  function methodPanel(id,wireOnly){
    const c=wireOnly?wireCheck(id):checks[id],panel=el("article",undefined,"sp-method"),grid=el("div",undefined,"sp-method-grid");panel.dataset.method=id;
    const head=el("header");head.append(el("h4",c.name),el("p",c.idea,"sp-idea"));
    const part=(cls,title,...children)=>{const box=el("section",undefined,"sp-part "+cls);box.append(el("h5",title),...children);grid.append(box);return box;};
    part("sp-principle","Principle: why it works",...c.principle.map(text=>el("p",text)),mathParagraph(c.formula));
    const caption=c.sketch.replace(/^Sketch: /,""),figure=el("figure",undefined,"sp-figure");
    figure.append(el("h5","The check as a circuit"),schematic(id,wireOnly,c.sketch),el("figcaption",caption[0].toUpperCase()+caption.slice(1)));
    const steps=stepList(c.how);steps.className="sp-how-steps";
    part("sp-how","How it is done",steps);
    const facts=el("dl",undefined,"sp-facts");
    for(const [term,text,cls] of [["It catches",c.catches,"sp-yes"],["It misses",c.misses,"sp-no"],["It costs",c.cost,""],["State afterwards",c.after,""]]){
      const dt=el("dt",term);if(cls)dt.className=cls;facts.append(dt,el("dd",text));
    }
    part("sp-limits","What it can and cannot do",facts);
    panel.append(head,grid);
    if(wireOnly){
      const scope=el("section",undefined,id==="ancilla"?"sp-flag-logic":"sp-projector-scope");
      scope.append(el("h5","Which states pass this check?"),
        el("p","The passing subspace consists of states that decode to 0 on qj. On one wire this tests the whole state. On two wires, checking q1 accepts both 00 and 10 (q0 first). Only the full-state condition requires every bit to be 0."));
      panel.append(scope);
    }else if(id==="ancilla"){
      const logic=el("section",undefined,"sp-flag-logic");
      logic.append(el("h5","Why those X and controlled-X gates?"),
        el("p","For two decoded data wires q0 and q1, flag q2 starts in 0. Set q2 to 1 as a provisional alarm. X on both data wires turns the condition “both are 0” into “both are 1”, which a Toffoli gate can test."),
        table(["Decoded q0 q1","After X on both","CCX flips q2?","Final flag"],[["00","11","Yes: 1 becomes 0","0: pass"],["01","10","No","1: mismatch"],["10","01","No","1: mismatch"],["11","00","No","1: mismatch"]],"Two-wire example. Read each word left to right as q0 q1. These are possible branches, not four measured shots."),
        el("p","Undo the data X gates afterwards, then reapply the reference circuit. For a superposition, this same rule acts on every component coherently; no measurement happens in the middle."),
        el("p","For one decoded wire, one CX directly records its 0/1 value on the flag. For three or more data wires, extra helpers combine the controls and are returned to 0. Your generated circuit below uses the appropriate version, not a fixed two-wire template.","sp-note"));
      panel.append(logic);
    }
    if(id==="projection"&&!wireOnly){
      const scope=el("section",undefined,"sp-projector-scope");
      scope.append(el("h5","Which projection does this example implement?"),
      el("p","A projection assertion asks whether the state lies in an allowed subspace. This demo uses your reference circuit to define one allowed pure state, not just a Bell state. U is the reference including input preparation; |φ⟩ is the candidate at the checkpoint."),
      mathParagraph(String.raw`\(P=|\psi_{\rm ref}\rangle\langle\psi_{\rm ref}|=U|0\cdots0\rangle\langle0\cdots0|U^\dagger,\qquad p_{\rm pass}=\langle\phi|P|\phi\rangle=|\langle\psi_{\rm ref}|\phi\rangle|^2.\)`),
      el("p","Undo U, then measure in Z: all zeros is the passing projector. Reading every data bit also distinguishes different failing words. It has the same pass probability as the two-outcome measurement {P, I − P}, but can disturb a failing state more. This is one teaching implementation, not the full Proq method.","sp-note"));
      panel.append(scope);
    }
    panel.append(el("div",undefined,"sp-rules-holder"),figure);return panel;
  }
  function workedPair(method){
    if(method==="statistical")return [{n:1,ops:[g("z",0)]},{n:1,ops:[g("x",0)]}];
    return [{n:2,ops:[h(0),{g:"cx",q:[0,1]},rz(0,0)]},
      {n:2,ops:[h(0),{g:"cx",q:[0,1]},g("z",0)]}];
  }
  // Explicit equal-size examples, not padding applied to saved user programs.
  const testingPairs={
    "Mutation: RZ(0) identity against Z":[{n:1,ops:[rz(0,0)]},{n:1,ops:[g("z",0)]}],
    "Equivalent: H H against X X":[{n:1,ops:[h(0),h(0)]},{n:1,ops:[g("x",0),g("x",0)]}],
    "Equivalent: CZ against CP(pi)":[{n:2,ops:[{g:"cz",q:[0,1]}]},{n:2,ops:[{g:"cp",q:[0,1],a:Math.PI}]}]
  };
  function starter(key){
    if(key==="assertions")return workedPair("statistical");
    const bell={n:2,ops:[h(0),{g:"cx",q:[0,1]}]};
    if(key==="debugging")return [{n:1,ops:circuit("0","clean")},{n:1,ops:circuit("0","phase")}];
    if(key==="mutation")return [{n:1,ops:[h(0)]},{n:1,ops:[g("x",0)]}];
    if(key==="testing")return testingPairs[Object.keys(testingPairs)[0]].map(copyProgram);
    // Equal-size implementations of the same unitary, up to a global phase.
    return [{n:2,ops:[...copyProgram(bell).ops,rz(0,Math.PI)]},{n:2,ops:[...copyProgram(bell).ops,g("z",0)]}];
  }
  function injectChange(p,kind,wire=0,position=p.ops.length){
    validate(p);bounded(wire,0,p.n-1,"fault wire");bounded(position,0,p.ops.length,"insertion point");
    const next=copyProgram(p), choices={phase:[g("z",wire)],bit:[g("x",wire)],small:[rz(wire,Math.PI/4)],
      global:[rz(wire,2*Math.PI)],redundant:[h(wire),h(wire)]};
    if(!Object.hasOwn(choices,kind))throw Error("Unknown change.");
    next.ops.splice(position,0,...choices[kind]);return validate(next);
  }
  function mutateProgram(p,kind,index,{gate="x",angle="pi/4"}={}){
    validate(p);bounded(index,0,p.ops.length-1,"mutation gate");
    const next=copyProgram(p),op=next.ops[index];
    if(kind==="delete")next.ops.splice(index,1);
    else if(kind==="replace"){
      if(!Object.hasOwn(sim.arity,gate)||sim.arity[gate]!==op.q.length)throw Error("Choose a replacement with the same number of wires.");
      next.ops[index]={g:gate,q:[...op.q],...(sim.rotated.includes(gate)?{a:sim.angleValue(String(angle))}:{})};
    }else if(kind==="angle"){
      if(!sim.rotated.includes(op.g))throw Error("Select a parameterized gate to change its angle.");
      op.a+=sim.angleValue(String(angle));
    }else throw Error("Choose delete, replace or angle drift.");
    return validate(next);
  }
  const sessions=new WeakMap(),pads=new WeakMap();
  function storage(key,value,version=2){
    try{
      const id="ketlab:se-workbench:"+version+":"+key;
      if(value){sessionStorage.setItem(id,JSON.stringify(value));return;}
      const raw=sessionStorage.getItem(id);
      if(raw && raw.length<48000){const p=JSON.parse(raw);if(p.length===2){p.forEach(validate);return p;}}
    }catch{ /* Session storage is optional on offline file URLs. */ }
  }
  function alignedPrograms(programs){
    const [a,b]=programs;
    return a.n===b.n&&a.ops.length===b.ops.length&&a.ops.every((op,i)=>
      op.q.join()===b.ops[i].q.join())&&
      JSON.stringify(CircuitEditor.columns(a.ops))===JSON.stringify(CircuitEditor.columns(b.ops));
  }
  function savedPairDetails(programs){
    const details=el("details",undefined,"sp-saved-pair"),pre=el("pre",JSON.stringify(programs,null,2));
    details.dataset.savedPair="";pre.tabIndex=0;
    details.append(el("summary","Original saved circuits (JSON, unchanged)"),pre);return details;
  }
  function action(label,fn){
    const b=el("button",label);b.type="button";b.onclick=fn;return b;
  }
  function section(num,title){
    const s=el("section",undefined,"sp-block"), heading=el("header",undefined,"sp-heading");
    heading.append(el("span",num,"sp-number"),el("h3",title));s.append(heading);return s;
  }
  function signal(label,text,note,bad=false){
    const d=el("div",undefined,"sp-signal"+(bad?" sp-alert":""));
    d.append(el("span",label),el("strong",text),el("small",note));return d;
  }
  function metrics(out,...cards){const row=el("div",undefined,"sp-metrics");row.append(...cards);out.append(row);}
  function stateCards(out,ss,wire){
    const box=el("div",undefined,"sp-state-grid");
    ss.forEach((s,k)=>{
      const panel=el("div",undefined,"sp-state"),label=(k?"Candidate":"Reference")+" / q"+wire;
      panel.append(el("h4",label));
      if(typeof BlochPlot!=="undefined"){
        const sphere=el("div",undefined,"sp-sphere");panel.append(sphere);
        BlochPlot.draw(sphere,{vector:s.bloch,label});
      }
      panel.append(el("p","XYZ ("+s.bloch.map(fmt).join(", ")+") · P(1) "+fmt(s.one),"sp-coordinates"),
        el("p","Most likely Z string: "+s.peak+" ("+fmt(s.peakP)+")"));box.append(panel);
    });
    out.append(box,el("p","Drag a sphere to rotate it. A dot at the center means this wire alone is maximally mixed. Matching spheres need not mean matching joint states.","sp-note"));
  }
  function scrubber(max,start,label,draw,diagram){
    const area=el("div",undefined,"sp-replay"),nav=el("div",undefined,"sp-nav"),view=el("div");
    const slider=el("input"),caption=el("output"),board=diagram?el("div",undefined,"sp-checker-board"):null;
    slider.type="range";slider.min=0;slider.max=max;slider.step=1;slider.value=start;slider.setAttribute("aria-label",label);
    const back=action("Previous",()=>set(+slider.value-1)),next=action("Next",()=>set(+slider.value+1));
    function set(i){slider.value=i;refresh();}
    function refresh(){
      const j=+slider.value;back.disabled=j===0;next.disabled=j===max;slider.disabled=max===0;
      caption.textContent=label+" "+j+" / "+max;
      if(board){
        CircuitEditor.mount({root:board,palette:null,n:diagram.width,ops:diagram.gates,edit:false,step:j,onStep:set,bands:diagram.bands});
        diagram.decorate?.(board,j);
      }
      view.replaceChildren();draw(view,j);
    }
    nav.append(back,slider,next,caption);area.append(nav);if(board)area.append(board);area.append(view);slider.oninput=refresh;area.setStep=set;refresh();return area;
  }
  function checkerReplay(r){
    const flag=r.method==="ancilla",walk=checkerWalkthrough(r),box=el("details",undefined,"sp-check-replay");box.open=true;
    box.append(el("summary",flag?"Follow the ancilla assertion: program, flag, measurement":"Follow the projection assertion: program, inverse, measurement"));
    const wireNames=Array.from({length:r.n},(_,q)=>"q"+q).join(", ");
    box.append(el("p","This is the complete candidate execution for your current input and checkpoint. It starts at |"+"0".repeat(r.width)+"⟩, not at an unexplained intermediate state. The reference defines the checker; it is not another program run in front of the candidate.","sp-check-context"),
      el("p","Data: "+wireNames+"."+(flag?" Flag: q"+r.n+", initially 0; measure only this wire."+(r.width>r.n+1?" Helpers: "+Array.from({length:r.width-r.n-1},(_,i)=>"q"+(r.n+1+i)).join(", ")+"; start and finish at 0, never measured.":""):" Measure "+(r.property==="target"?"every data wire":"only decoded q"+r.wire)+" after the inverse."),"sp-wire-roles"));
    const jumps=el("nav",undefined,"sp-phase-jumps"),story=el("section",undefined,"sp-check-stage"),heading=el("h4"),reason=el("p"),gate=el("p",undefined,"sp-note");
    jumps.setAttribute("aria-label","Assertion circuit stages");story.setAttribute("aria-live","polite");story.append(heading,reason,gate);
    let player;const buttons=[];
    const start=action("Start at zero",()=>player.setStep(0));jumps.append(start);
    for(const phase of walk.phases){
      const b=action(phase.title,()=>player.setStep(phase.end));b.dataset.phase=phase.id;jumps.append(b);buttons.push([b,phase]);
    }
    const readout=el("section",undefined,"sp-check-readout");
    const end=action("Read the measurement result",()=>{player.setStep(walk.ops.length);readout.focus({preventScroll:true});readout.scrollIntoView({block:"nearest"});});
    jumps.append(end);box.append(jumps,story);
    const labels={candidate:"PROGRAM",decode:"INVERSE",preset:"FLAG=1",invert:"ZERO TEST",helpers:"HELPERS",clear:"CLEAR?",uncompute:"RESET",unmask:"UNDO X",restore:"RESTORE",mark:"RECORD"};
    const markEnd=flag?r.prefixes[1].length+r.blocks[0].ops.length+r.blocks[1].ops.length:0;
    const measured=q=>flag?q===r.n:r.property==="target"||q===r.wire;
    player=scrubber(walk.ops.length,0,"Execution gate",(host,j)=>{
      const phase=j?walk.phases.find(s=>j>s.start&&j<=s.end):null;
      box.dataset.executionStep=j;start.setAttribute("aria-current",j===0?"step":"false");
      buttons.forEach(([b,s])=>b.setAttribute("aria-current",s===phase?"step":"false"));
      heading.textContent=phase?phase.title:"Start: no gates or measurements have run";
      reason.textContent=phase?phase.why:"All data, flag and helper wires begin in |0⟩. First run the candidate; only then append the assertion. Use a stage button to jump, or Next to apply one numbered gate.";
      gate.textContent=phase?"Just applied gate "+j+": "+prettyOp(walk.ops[j-1])+". This stage uses gates "+(phase.start+1)+"–"+phase.end+".":"Gate numbers refer to this complete execution, including the candidate. The dial symbols at the right are measurements, not additional unitary gates.";
      const x=walk.step(j);host.className="sp-check-state";
      const ket=typeof StateLessons!=="undefined"?StateLessons.stateDisplay(x.vector,r.width):el("p",x.state);
      ket.classList.add("sp-check-ket");
      host.append(el("h5","Quantum state at this step"),ket,
        el("p","Ket order, left to right: "+Array.from({length:r.width},(_,q)=>"q"+q+(flag&&q===r.n?" (flag)":flag&&q>r.n?" (helper)":"")).join(", ")+". The probability table includes all data outcomes.","sp-note"));
      if(flag){
        // Sum each side of the displayed table: 1 - P(0) can lose a rare flag.
        const [pass,fail]=[0,1].map(bit=>x.words.reduce((sum,row)=>sum+row.flag[bit],0));
        host.append(el("p","Flag q"+r.n+": P(0) = "+percent(pass,fail)+", P(1) = "+percent(fail,pass)+". "+(j<markEnd?"The flag-writing circuit is not finished. These are intermediate probabilities, not pass/fail results.":j<walk.ops.length?"The condition has been recorded. Restore the data basis before reading the flag.":"The checker is complete: a measured 0 passes; a measured 1 reports a mismatch."),"sp-flag-status"));
      }
      const multiple=x.words.flatMap(row=>flag?row.flag:[row.p]).filter(p=>p>0).length>1;
      host.append(table(flag?["Data word","Joint P(data, flag 0)","Joint P(data, flag 1)"]:["Data word","Probability if measured now"],
        x.words.map(row=>[row.word,...(flag?row.flag:[row.p]).map(p=>percent(p,multiple))]),
        "Simulator probabilities at this step, not shot counts. Values are rounded for display. No measurement has been applied in this replay."+(flag&&r.width>r.n+1?" Helper wires are summed out of this table.":"")));
    },{width:r.width,gates:walk.ops,bands:walk.phases.filter(s=>s.ops.length).map(s=>({from:s.start,to:s.end,label:labels[s.id],kind:s.id==="candidate"?"encode":s.id==="decode"?"test":"recover"})),
      decorate(board,j){
        board.querySelector('.sp-measure-column')?.remove();
        const col=el("div",undefined,"sp-measure-column");col.setAttribute("role","group");col.setAttribute("aria-label",r.measure);
        col.append(el("b","READOUT"));
        for(let q=0;q<r.width;q++){
          const row=el("span",measured(q)?undefined:"not read",measured(q)?"sp-meter":"sp-not-read");
          if(measured(q)){
            const label="Measure q"+q+" in Z";
            row.title=label;row.setAttribute("role","img");row.setAttribute("aria-label",label);
            const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
            svg.setAttribute("viewBox","0 0 40 34");svg.setAttribute("aria-hidden","true");
            for(const [tag,attrs] of [["path",{d:"M5 26 A15 15 0 0 1 35 26",class:"sp-dial-arc"}],
              ["path",{d:"M5 26 H35",class:"sp-dial-base"}],
              ["path",{d:"M20 26 L29 10",class:"sp-dial-needle"}],
              ["circle",{cx:20,cy:26,r:2.2,class:"sp-dial-pivot"}]]){
              const shape=document.createElementNS("http://www.w3.org/2000/svg",tag);
              for(const [key,value] of Object.entries(attrs))shape.setAttribute(key,value);
              svg.append(shape);
            }
            row.append(svg);
          }
          row.style.setProperty("--q",q);col.append(row);
        }
        col.dataset.ready=j===walk.ops.length;board.querySelector('.ke-track').append(col);
      }});
    readout.tabIndex=-1;
    readout.append(el("h4","At the measurement dials: what counts as pass?"),el("p",r.measure),
      el("p",flag?"The sampled result is one flag bit per fresh preparation, not the data word. A 0 does not mean every data qubit is now |0⟩; it means the decoded condition passed.":"For the full-state condition, word "+"0".repeat(r.n)+" passes; any other word reports a mismatch. For a selected-wire condition, only that wire's decoded bit decides."),
      el("p","For this candidate, the computed per-shot pass probability is "+percent(1-r.rates[1],r.rates[1])+" and the mismatch probability is "+percent(r.rates[1])+". In the completed run above: "+(r.shots-r.counts[1])+" passing shots and "+r.counts[1]+" mismatches out of "+r.shots+" fresh preparations. Moving this replay does not resample those shots."),
      el("p","One passing shot is not proof of equality. One mismatch rejects the selected condition in this ideal simulation; all shots passing gives the finite-sample bound explained in the introduction.","sp-note"));
    box.append(player,readout);return box;
  }
  const gateText=op=>op?prettyOp(op):"hold";
  const points=v=>v>0&&v<1e-4?Number((100*v).toPrecision(6)):
    v>.9999&&v<1?100*v:Number((100*v).toFixed(2));
  const percent=(p,other=0)=>p>=1&&other?">99.99% (rounded)":points(p)+"%";
  function stepList(steps){
    const list=el("ol");
    for(const [verb,...lines] of steps){
      const item=el("li");item.append(el("strong",verb)," ",...lines.map(line=>{const span=el("span");QuantumMath.setText(span,line);return span;}));list.append(item);
    }
    return list;
  }
  function runSteps(r){
    const seq=ops=>!ops.length?"no gates":(ops.length<=8?ops.map(prettyOp):
      [...ops.slice(0,3).map(prettyOp),"… "+(ops.length-5)+" more …",...ops.slice(-2).map(prettyOp)]).join(" → ");
    const prep=["Prepare fresh copies","Reference: "+seq(r.prefixes[0]),"Candidate: "+seq(r.prefixes[1])];
    if(r.joint)return [prep,["Read every data wire in "+r.basis,r.basis==="Z"?(r.n===1?"Measure the wire directly in Z.":"Measure all "+r.n+" wires directly in Z."):"Apply H to every wire, then measure in Z. A 1 represents the minus outcome in X."],
      ["Compare whole distributions","Repeat for "+plural(r.shots,"shot")+" per circuit. Compare how often the candidate gives each word with the exact reference distribution."]];
    if(r.method==="statistical")return [prep,["Read q"+r.wire+" in "+r.basis,r.basis==="Z"?"Measure directly in Z.":"Apply H to q"+r.wire+", then measure in Z. A 1 represents the minus outcome in X."],
      ["Count the ones","Repeat for "+plural(r.shots,"shot")+" per circuit. Compare the candidate fraction of ones with the reference prediction of "+percent(r.rates[0])+"."]];
    const decode=["Undo the reference",seq(r.blocks[0].ops)];
    if(r.method==="projection")return [prep,decode,["Read the decoded data",r.measure.replace(": any nonzero word rejects.",". Only an all-zero word passes.")]];
    return [prep,["Decode and mark the flag","Undo: "+seq(r.blocks[0].ops),"Mark q"+r.n+": "+seq(r.blocks[1].ops)],
      ["Restore and read","Restore: "+seq(r.blocks[2].ops),r.measure]];
  }
  function outcomeChart(r){
    const stat=r.method==="statistical",full=r.joint||(r.method==="projection"&&r.property==="target");
    const chart=el("div",undefined,"sp-outcome-chart"),t=el("table"),head=el("thead"),tr=el("tr"),body=el("tbody");
    chart.setAttribute("aria-label",checks[r.method].name+": measured outcomes");
    chart.append(t);t.append(el("caption","Measured outcomes · "+plural(r.shots,"fresh preparation")+" per circuit"),head,body);
    for(const label of [r.joint?"Recorded word":full?"Decoded word":r.method==="ancilla"?"Flag bit":"Measured bit","Reference","Candidate"]){
      const th=el("th",label);th.scope="col";tr.append(th);
    }
    head.append(tr);
    let rows=r.outcomes;
    if(rows.length>6){
      const sum=(list,k)=>list.reduce((n,e)=>n+e.counts[k],0),byCount=(a,b)=>b.counts[0]+b.counts[1]-a.counts[0]-a.counts[1];
      // A projection keeps the passing word first; a distribution check has no passing word.
      const lead=r.joint?[]:[rows[0]],rest=(r.joint?[...rows]:rows.slice(1)).sort(byCount),keep=r.joint?5:4;
      rows=[...lead,...rest.slice(0,keep),{label:r.joint?"Other words":"Other nonzero",counts:[0,1].map(k=>sum(rest.slice(keep),k))}];
    }
    rows.forEach(({label,counts},i)=>{
      const row=el("tr"),name=el("th",label);name.scope="row";
      if(!r.joint)name.append(el("small",stat?(r.basis==="X"?(i?"minus":"plus"):(i?"one":"zero")):(i?"fail":"pass")));
      row.append(name);
      for(const count of counts){
        const fraction=count/r.shots,cell=el("td",count+" / "+r.shots+" · "+percent(fraction)),bar=el("span",undefined,"sp-shot-bar"),ink=el("i");
        bar.setAttribute("aria-hidden","true");ink.style.width=100*fraction+"%";bar.append(ink);cell.append(bar);row.append(cell);
      }
      body.append(row);
    });
    return chart;
  }
  const kinds={
    classical:"A classical-state assertion: the reference predicts a single readout outcome at the simulator's precision.",
    superposition:"A superposition assertion: the reference predicts equal odds for the readout outcomes within numerical tolerance.",
    entanglement:"An entanglement assertion: in the reference the results on different wires are correlated. It checks that correlation in one basis; correlation alone does not prove entanglement.",
    distribution:"A distribution assertion: the reference predicts unequal odds for this readout.",
    state:"A state assertion: the candidate must be the reference state itself, checked by a projection onto it.",
    wire:"A one-wire assertion: after the reference is undone, only the selected wire must read 0. The candidate may differ from the reference on the other wires."
  };
  function referenceReadout(r){
    if(r.joint)return r.reference;
    // The one-wire sampler rounds probabilities close to 0 or 1. Keep the
    // pre-rounding branches available to explain the numerical approximation.
    const marginal=[0,0];
    r.reference.forEach((p,i)=>{marginal[(i>>r.wire)&1]+=p;});
    return marginal;
  }
  function conditionText(r,probabilities){
    if(r.kind!=="classical")return kinds[r.kind];
    const peak=probabilities.indexOf(Math.max(...probabilities));
    const rest=probabilities.reduce((sum,p,i)=>i===peak?sum:sum+p,0);
    if(!rest)return kinds.classical;
    if(!r.joint&&(r.rates[0]===0||r.rates[0]===1)){
      return "A classical-state assertion at the sampler's precision. The computed probability of "+(1-peak)+" is "+percent(rest)+" before rounding. The one-wire rule treats it as zero. This numerical approximation is not a guarantee of certainty.";
    }
    return "A nearly deterministic readout. The reference predicts "+r.outcomes[peak].label+" most often. The probability of any other result is "+percent(rest)+". The classical-state label uses a numerical tolerance of "+epsilon+" per outcome, not a guarantee of certainty.";
  }
  const verdicts={
    detected:["Detected","The states differ and the check flagged the candidate."],
    blind:["Missed: blind spot","The states differ, but this readout has no gap above the numerical tolerance."],
    "missed-threshold":["Missed: unreachable threshold","No sample from this candidate can exceed the tolerance with this shot budget."],
    "missed-sampling":["Missed in this sample","The states differ, but this run did not flag the candidate."],
    "false-alarm":["False alarm","The check flagged a candidate that its readout cannot distinguish from the reference."],
    consistent:["Consistent","The states agree within tolerance and the check did not flag. Evidence for this input, not a proof."]
  };
  const gapWithinRule=r=>r.outcome==="missed-sampling"&&r.method==="statistical"&&r.readoutGap<=r.radius;
  function verdictTitle(r){
    return gapWithinRule(r)?"Missed: gap within the shot tolerance":verdicts[r.outcome][0];
  }
  function verdictText(r){
    const title=verdictTitle(r),reason=verdicts[r.outcome][1];
    return title+". "+(r.outcome==="false-alarm"&&r.readoutGap>0?
      "The check flagged a candidate whose readout gap is within numerical tolerance.":reason);
  }
  function shotAdvice(r){
    const gap=r.readoutGap,below=shots=>toleranceFor(r.n,shots,r.joint)<gap;
    const describe=x=>r.joint?fmt(x):plural(points(x),"percentage point");
    const reason="The exact gap ("+describe(gap)+") "+(gap===r.radius?"equals":"is below")+" the tolerance ("+describe(r.radius)+") for "+plural(r.shots,"shot")+". ";
    let low=r.shots+1,high=8192;
    if(!below(high))return reason+"Even the limit of 8192 shots per side cannot bring the tolerance below this gap. Try another readout.";
    while(low<high){
      const mid=Math.floor((low+high)/2);
      if(below(mid))high=mid;else low=mid+1;
    }
    return reason+"Increase Shots per side to at least "+low+" to bring the tolerance below the gap. This still does not guarantee detection.";
  }
  // A rounded percentage point or probability must not reverse the strict comparison.
  function closeThreshold(r){
    return r?.method==="statistical"&&[r.observedGap,r.bounds.min,r.bounds.max].some(x=>Math.abs(x-r.radius)<1e-4);
  }
  // An attainable binomial tail may underflow. Neither that nor a rounded
  // probability of one is a guarantee; empirical counts are reported separately.
  function computedRate(p){
    return p===0?"<0.01% (below numerical precision)":percent(p,true);
  }
  function matchingRate(r){
    const p=r.rates[0];
    return p>0&&p<1&&Math.max(p,1-p)>r.radius?computedRate(r.falseAlarm):"0%";
  }
  function flagRate(r){
    if(r.blocked)return "0% (threshold unreachable)";
    if(r.guaranteed)return "100% (guaranteed for this input)";
    if(r.estimateRuns)return percent(r.detectProb)+" of "+r.estimateRuns+" simulated runs";
    if(r.method!=="statistical"&&(r.readoutGap===0||r.readoutGap===1))return percent(r.detectProb)+" of runs";
    return computedRate(r.detectProb)+" of runs";
  }
  function powerNote(r){
    const budget="With "+plural(r.shots,"shot")+", ",num=closeThreshold(r)?String:fmt;
    if(r.blocked){
      const limit=r.radius>=1?"no probability gap can exceed 1":"this candidate's gap is at most "+num(r.bounds.max);
      return budget+limit+". The rule requires a gap strictly above "+num(r.radius)+", so the flag probability is 0%.";
    }
    if(r.guaranteed){
      const limit=r.bounds.min===r.bounds.max?"always ":"at least ";
      return budget+"the gap is "+limit+num(r.bounds.min)+", above "+num(r.radius)+". Detection is guaranteed (100%) for this input and readout. Other settings can give different results.";
    }
    return budget+"this check flags this candidate in "+flagRate(r)+".";
  }
  function assertionView(out,r,guess=""){
    const stat=r.method==="statistical",flag=r.method==="ancilla",full=r.property==="target",joint=r.joint;
    const obs=r.counts[1]/r.shots,decision=el("div",undefined,"sp-check-verdict"+(r.flagged?" sp-check-reject":""));
    const close=closeThreshold(r),num=close?String:fmt,pp=close?v=>100*v:points;
    decision.dataset.decision=r.flagged?"flagged":"not-flagged";decision.dataset.outcome=r.outcome;
    decision.append(el("small",checks[r.method].name+" · What the results mean"),el("h4",r.flagged?"Flagged":"Not flagged"));
    if(joint){
      decision.append(el("p","Over "+plural(r.shots,"shot")+", the candidate's recorded words differ from the reference distribution by a total variation distance of "+num(r.observedGap)+", "+(r.flagged?"above":"within")+" the tolerance of "+num(r.radius)+" for "+(1<<r.n)+" possible words."));
    }else if(stat){
      const gap=close?num(r.observedGap):plural(pp(r.observedGap),"percentage point");
      const tolerance=close?num(r.radius):pp(r.radius)+" percentage points (probability difference "+num(r.radius)+")";
      decision.append(el("p","In the candidate, q"+r.wire+" read 1 in "+r.counts[1]+" of "+plural(r.shots,"shot")+" ("+pp(obs)+"%). The reference predicts "+pp(r.rates[0])+"%. The gap is "+gap+", "+(r.flagged?"above":"within")+" the tolerance of "+tolerance+"."));
    }else{
      decision.append(el("p","Successful shots: "+(r.shots-r.counts[1])+" / "+r.shots+". "+plural(r.counts[1],"candidate shot")+" ("+percent(obs)+") "+(flag?"raised flag 1":"failed the decoded-zero check")+". One failure is enough to flag this run."));
    }
    if(guess)decision.append(el("p","You guessed that the check would "+(guess==="flag"?"fail (flag the candidate)":"pass (no flag)")+". "+
      ((guess==="flag")===r.flagged?"That is what happened.":"The run went the other way: the three questions below say why."),"sp-guess"));
    decision.append(el("p",verdictText(r)+" A simulator can say this; on hardware you would only know “"+(r.flagged?"flagged":"not flagged")+"”.","sp-verdict-limit"));

    // Three questions every assertion must answer, always visible.
    const three=el("div",undefined,"sp-three");three.append(el("h4","Three questions to ask of every check"));
    const card=(title,...lines)=>{const d=el("section");d.append(el("h5",title),...lines.map(text=>el("p",text)));three.append(d);return d;};
    // Equal odds also come from a mixed wire, such as one half of a Bell pair. The programs are pure,
    // so a wire whose arrow is shorter than 1 is entangled with the rest of the register.
    const arrow=Math.hypot(...r.states[0].bloch);
    const mixed=r.kind==="superposition"&&!joint&&arrow<1-1e-9?" Equal odds alone do not show a superposition. Here q"+r.wire+" of the reference is entangled with "+
      (r.n===2?"the other wire":"other wires")+": their results are linked. On its own, q"+r.wire+" is "+
      (arrow<1e-9?"maximally mixed: it reads 50/50 in every basis, and its arrow on the sphere has length 0":"partly mixed: its arrow on the sphere has length "+fmt(arrow)+", not 1")+
      ". Such a mixed wire gives the same counts.":"";
    const reference=stat?referenceReadout(r):null;
    card("1 · Which condition was checked?",conditionText(r,reference)+mixed,
      joint?"Rule: flag if the distance between the recorded distribution and the reference distribution exceeds "+num(r.radius)+" ("+plural(r.shots,"shot")+", "+(1<<r.n)+" possible words).":
      stat?"Rule: flag if |fraction of ones − "+pp(r.rates[0])+"%| exceeds "+pp(r.radius)+" percentage points (probability difference "+num(r.radius)+"). The "+pp(r.rates[0])+"% is the reference value used by the sampler.":
      full?(flag?"Rule: undo the reference preparation, set the spare flag to 1 unless the decoded word is all zeros, restore the data, read only the flag. Flag 0 passes.":
        "Rule: undo the reference preparation and read every data wire. Only the all-zero word passes. P(pass) = |⟨reference|candidate⟩|², the squared overlap of the two states, which this site calls the fidelity."):
      // With one data wire there are no other wires to leave unchecked.
      "Rule: undo the reference preparation and "+(flag?"copy decoded q"+r.wire+" to the flag.":"read decoded q"+r.wire+".")+(r.n>1?" Only decoded q"+r.wire+" must be zero; other wires may differ.":""));
    const power=powerNote(r);
    const miss={
      detected:[(r.guaranteed?"No. ":"Not this time. ")+power,"A flag says the condition failed for this input. It does not say which gate is wrong."],
      blind:["Yes. The simulator sees different states (fidelity "+stateFidelity(r)+"). "+
          (joint?"The distribution distance is "+fmt(r.readoutGap):stat?(r.rates[1]===0||r.rates[1]===1?"The candidate rate at sampler precision is ":"The exact candidate rate is ")+percent(r.rates[1])+"; the probability gap is "+fmt(r.readoutGap):
            "The computed failure probability is "+fmt(r.readoutGap))+", within the numerical tolerance of "+epsilon+".",
        (stat&&r.readoutGap>0?"The computed gap is small, not zero.":"More shots cannot reveal a difference if the probabilities match exactly.")+" Try another basis, more wires together, or a projection onto the reference.",
        power],
      "missed-threshold":["Yes, every time. "+power,"Repeating with the same settings cannot help. Increase the shot count to lower the threshold."],
      "missed-sampling":["Yes. "+(stat?"The exact failure signal is "+(joint?"a distance of "+fmt(r.exactGap):plural(points(r.readoutGap),"percentage point")):
          "The computed failure probability is "+fmt(r.rates[1])+" per shot")+". "+power,
        gapWithinRule(r)?shotAdvice(r):"A different sample can give a different result. More shots can reduce this kind of miss."],
      "false-alarm":["The sampled check flagged even though the readout probabilities agree within the numerical tolerance of "+epsilon+"."],
      consistent:["The simulator finds no state difference above the numerical tolerance for this input (trace distance "+fmt(r.traceDistance)+").",
        stat?(r.blocked?power+" ":"")+"Other inputs and other bases are untested.":"No observed failure is still not a proof. With "+plural(r.shots,"clean shot")+", the one-sided 95% upper bound on the failure probability is "+percent(1-0.05**(1/r.shots))+"."]
    }[r.outcome];
    card("2 · Could it miss the fault?",...miss,...(joint?["False alarms for a matching candidate: "+percent(r.falseAlarm)+" of "+r.estimateRuns+" simulated runs (true probability at most 5% by construction)."]:
      stat?["False-alarm probability for a matching candidate: "+matchingRate(r)+" (at most 5% by construction)."]:[]));
    const [keptRef,keptCand]=r.retainedBoth,untouched=keptRef>1-epsilon&&keptCand>1-epsilon;
    const split=stat&&reference.filter(p=>p>0).length>1||!joint&&r.rates.some(p=>p>0&&p<1);
    card("3 · What did reading do to the state?",
      untouched&&(split||keptRef<1||keptCand<1||r.differs&&!r.visible&&full&&!stat)?"Both retained fidelities are within "+epsilon+" of 1. A small disturbance can fall below this tolerance.":
      untouched?(r.method==="projection"?"Nothing here, once the reference preparation is applied again after the reading: both programs then come out unchanged (fidelity 1). With that restoring step the check can sit in the middle of a program.":
        stat?"At the simulator's precision, both programs have a single readout outcome and retain fidelity 1. "+
          "Only for that reason can this check sit in the middle of these programs. A state with more than one possible outcome would be changed, and the check would have to be the last step or run on separate copies.":
        "Nothing here: both programs come out of the check unchanged (fidelity 1). Such a check can sit in the middle of a program."):
        "It changed the state. After the reading, with the outcome forgotten, the reference keeps a fidelity of "+fmt(keptRef)+" to itself and the candidate "+fmt(keptCand)+"."+
        (keptRef<1-1e-9?" This check damages even a correct program: the reference at the checkpoint can give more than one outcome. It must be the last step or run on separate copies.":""),
      joint?"Measuring every wire leaves one definite word and removes all coherence between words.":
      stat?"Measuring one wire removes coherence between its two readout branches.":
      flag?"Only the flag was read: states within the same branch can still interfere, but coherence between pass and fail is lost.":
      full?"Reading every decoded bit distinguishes different failing words, too. It can disturb more than a pass/fail-only projection.":"Only the chosen decoded bit was read"+(r.n>1?", not the full word.":"."));

    // Verdict against ground truth.
    const truth=el("details",undefined,"sp-truth"),grid=el("table");truth.dataset.outcome=r.outcome;
    const belowCutoff=r.outcome==="detected"&&!r.differs;
    truth.append(el("summary","Was the check result correct?"),el("p","The simulator compares complete states independently of the sampled assertion. Trace distance is the largest difference in the probability of an event over all possible measurements of the two states. Trace distance: "+fmt(r.traceDistance)+". Numerical tolerance: "+epsilon+". This run: "+
      (r.differs?"the states differ. "+(r.flagged?"The check raised an alarm.":"The check did not raise an alarm, so it missed the difference."):
        belowCutoff?"the state difference is within tolerance, but a decoded failure is impossible for the ideal reference. The check detected a small difference.":
        "the states agree within tolerance for this input. "+(r.flagged?"The check raised a false alarm.":"The check correctly raised no alarm."))));
    grid.append(el("caption","Rows: the statevector comparison, ignoring global phase. Columns: the sampled check's decision. The highlighted cell is this run."));
    const hr=el("tr");for(const text of ["Simulator's exact comparison","Alarm raised","No alarm"]){const th=el("th",text);th.scope="col";hr.append(th);}
    const thead=el("thead");thead.append(hr);const tb=el("tbody");grid.append(thead,tb);
    for(const [differs,label,alarm,quiet] of [[true,"States differ","Difference detected","Difference missed"],[false,"States agree within tolerance","False alarm","Correct: no alarm"]]){
      const row=el("tr"),th=el("th",label);th.scope="row";row.append(th);
      for(const flagged of [true,false]){
        // A false alarm for this readout is possible even when the full states differ.
        const here=differs===r.differs&&flagged===r.flagged;
        let text=flagged?alarm:quiet;
        if(here&&differs&&!flagged)text=verdictTitle(r);
        if(here&&differs&&r.outcome==="false-alarm")text="Flagged by accident";
        if(here&&belowCutoff)text="Detected below tolerance";
        const td=el("td",text+(here?" ← this run":""));
        if(here)td.setAttribute("aria-current","true");row.append(td);
      }
      tb.append(row);
    }
    truth.append(grid,el("p","On real hardware the full statevector is not directly available, so this exact cross-check is a simulator teaching aid. A statistical check intentionally tests only the selected measurement distribution; it can pass while the full quantum states differ.","sp-note"));
    out.append(decision,outcomeChart(r),three,truth);
  }
  // The same pair under every check: what each reads, sees, costs and disturbs.
  function comparisonTable(rows,current,shots){
    const box=el("details",undefined,"sp-compare"),names={statistical:"Statistical, one wire",register:"Statistical, all wires",projection:"Projection",ancilla:"Ancilla flag"};
    const t=table(["Check","Reads","Readout differs?","Flags with "+plural(shots,"shot"),"State kept: reference / candidate","Extra gates / wires"],
      // A blind spot needs a difference: when the two states are the same, there is no fault to see.
      rows.map(x=>[names[x.method==="statistical"&&x.scope==="register"?"register":x.method]+(x===current?" ← this run":""),x.reads,x.visible?"Yes":x.readoutGap>0?"Within tolerance":!x.differs?"No difference to see":"No: blind spot",
        flagRate(x),
        fmt(x.retainedBoth[0])+" / "+fmt(x.retainedBoth[1]),x.gates+" / "+x.extraWires]),
      "Readout differences use a numerical tolerance of "+epsilon+", not the shot threshold. State kept is each program's fidelity to its own state before the check, not to the other program. Different readout probabilities do not guarantee a flag. The all-wires flag rate is the share of simulated runs that flagged unless the threshold alone determines the result. Projection and ancilla use the exact reference state as their condition.");
    box.append(el("summary","Compare every kind of check on these two programs"),t,el("p",
      "Reading one wire can leave the state unchanged even when reading all wires would disturb it, but it misses correlations. "+
      "For the same all-zero condition after undoing the reference, measuring only the flag can disturb the state less than reading every decoded wire: the flag does not distinguish different failing words. "+
      "The flag costs extra gates and qubits. Its gate count includes restoring the data basis; the projection leaves the data decoded, so continuing the program costs the reference gates once more.","sp-note"));
    return box;
  }
  function assertionDetails(out,r){
    const stat=r.method==="statistical",flag=r.method==="ancilla",full=r.property==="target";
    const detail=el("section",undefined,"sp-check-more");
    detail.append(el("h4","Numbers for this run"));
    const limits=el("div",undefined,"sp-check-notes");
    const fact=(label,text)=>{const d=el("div");d.append(el("strong",label),el("p",text));limits.append(d);};
    if(stat){
      const threshold=closeThreshold(r)?String(r.radius):fmt(r.radius);
      fact("Threshold applied",r.joint?"With "+plural(r.shots,"shot")+" and "+(1<<r.n)+" possible bit strings, flag if TVD > "+threshold+". The formula is introduced in step 1.":
        "With "+plural(r.shots,"shot")+", flag if the probability difference > "+threshold+" (about "+points(r.radius)+" percentage points). The formula is introduced in step 1.");
    }else{
      const d=r.decoded,word=(x,k)=>x.peak+" ("+percent(x.peakP,r.rates[k]>0&&r.rates[k]<1)+")";
      fact("What was decoded?","Predicted data word after the inverse (most likely): reference "+word(d[0],0)+", candidate "+word(d[1],1)+". "+(r.n>1?"Read left to right: q0, q1, ... . ":"")+(full?"Only all zeros pass.":"Only decoded q"+r.wire+" must be zero"+(r.n>1?"; other wires may differ.":"."))+(flag?" The chart measures the flag, not these words.":""));
      fact("Zero-failure bound",r.flagged?"This run contains a failure, so the zero-failure bound introduced in step 1 does not apply to this run.":"Zero failures in "+r.shots+" shots: the one-sided 95% upper bound on failure probability per shot is "+percent(1-0.05**(1/r.shots))+". See step 1 for the derivation and assumptions.");
    }
    fact("State kept after the reading","With the outcome forgotten and the basis restored, fidelity to the unchecked candidate is "+fmt(r.retained)+". Exactly 1 means unchanged, not necessarily correct. A displayed 1 can also result from rounding.");
    detail.append(limits);out.append(detail);
    if(!stat)out.append(checkerReplay(r));
    else{
    const replay=el("details",undefined,"sp-check-replay");replay.open=false;
    replay.append(el("summary",r.gates.length?"Replay the checker · "+plural(r.gates.length,"gate"):"Direct readout · no checker gates to replay"));
    if(r.gates.length)replay.append(scrubber(r.gates.length,0,"Checker gate",(host,j)=>{
      let end=0;const block=r.blocks.find(b=>(end+=b.ops.length)>=j);
      const x=r.step(j);host.className="sp-inspector";host.append(el("strong",j===0?"Candidate before the checker":block.name+" · "+prettyOp(r.gates[j-1])),
        el("span","q"+r.wire+" XYZ ("+x.bloch.map(fmt).join(", ")+")"+(x.flag===null?"":" · Flag P(1) "+fmt(x.flag))));
    },r));
    replay.append(el("p","Readout: "+r.measure));out.append(replay);
    }
    const states=el("details");states.append(el("summary","Inspect the two states before measurement"),el("h4","Before the check · full-state fidelity "+stateFidelity(r)+" · trace distance "+fmt(r.traceDistance)));stateCards(states,r.states,r.wire);out.append(states);
  }
  // Secondary evidence: closed at first, and kept open or closed while the reader steps.
  function inspect(host,title,fill,memory){
    const d=el("details",undefined,"sp-inspect");d.open=!!memory?.open;d.append(el("summary",title));
    if(memory)d.ontoggle=()=>{memory.open=d.open;};fill(d);host.append(d);return d;
  }
  function vectorPair(host,row,basis){
    const {vectors,n}=row;
    const cards=el("div",undefined,"sp-state-pair");
    vectors.forEach((v,k)=>{const c=el("section");c.append(el("h4",k?"Actual: candidate":"Expected: reference"),StateLessons.stateDisplay(v,n));cards.append(c);});host.append(cards);
    host.append(table(["Outcome (q0 first)","Expected probability","Actual probability","Absolute difference"],probabilityRows(row),
      "Exact "+basis+"-basis probabilities, not sampled frequencies. TVD is half the sum in the last column."));
  }
  function probabilityRows({n,probabilities,gaps}){
    return gaps.map((gap,i)=>{
      const values=probabilities.map(p=>{
        if(p[i]>.9999){
          const tail=p.reduce((s,x,j)=>i===j?s:s+x,0);
          if(tail>0)return "1 - "+fmt(tail);
        }
        return fmt(p[i]);
      });
      const showRaw=values[0]===values[1]&&gap>epsilon;
      return [sim.display.bits(i,n),...(showRaw?probabilities.map(p=>String(p[i])):values),fmt(gap)];
    });
  }
  function debugView(out,r,a,b,wire,basis,repair){
    const first=i=>i===null?"None":"Gate "+i;
    metrics(out,signal("First state difference",first(r.firstState),"Trace distance or readout TVD > "+epsilon,r.firstState!==null),
      signal("First "+basis+" histogram difference",first(r.firstDist),"All wires in "+basis+": TVD > "+epsilon,r.firstDist!==null));
    const diagnosis=el("section",undefined,"sp-diagnosis"),k=r.firstState,final=r.rows.at(-1);
    diagnosis.dataset.debugDiagnosis="";
    diagnosis.append(el("h4",k===null?"No state mismatch on this input":"Investigate gate "+k));
    if(k!==null){
      const row=r.rows[k];
      diagnosis.append(stepList([["Before gate "+k,"The states agree within tolerance through step "+(k-1)+" (fidelity "+stateFidelity(r.rows[k-1])+")."],
        ["Compare this instruction","Reference: "+gateText(a.ops[k-1])+". Candidate: "+gateText(b.ops[k-1])+". The trace distance is "+fmt(row.traceDistance)+" and the fidelity is "+stateFidelity(row)+"."],
        ["Check what a measurement would reveal",row.tv<=epsilon?"The "+basis+" probabilities still agree here within tolerance. Equal probabilities do not imply equal phases. Switch basis or inspect the statevectors below.":"The "+basis+" probabilities already differ here (TVD "+fmt(row.tv)+"); inspect which outcomes changed below."],
        ["Correct and rerun",!final.differs?"The final states agree again within tolerance. This intermediate difference is not evidence of an incorrect final output; different decompositions or canceling gates can do this.":"Check whether this gate should match the reference. Replace only that instruction, then trace again to see whether another difference remains."]]));
      const aligned=a.ops.length===b.ops.length&&a.ops.every((op,i)=>op.q.join()===b.ops[i].q.join());
      if(aligned&&final.differs&&repair){const fix=action("Replace candidate gate "+k+" with reference gate "+k+" and retrace",()=>repair(k-1));fix.dataset.debugRepair="";diagnosis.append(fix,el("p","Only this gate and its angle are replaced. Other candidate gates are kept. This is a proposed correction for aligned circuits, not an automatic proof of the intended specification.","sp-note"));}
      else if(!aligned)diagnosis.append(el("p","The gate positions or operand wires do not align. No automatic replacement is offered: edit the candidate above and trace again."));
    }else diagnosis.append(el("p","Every checkpoint agrees within tolerance for this input, ignoring global phase. Try other inputs here, or test the pair in Mutation testing, before concluding that the circuits implement the same operation."));
    diagnosis.append(el("p","For pure states, trace distance is the square root of 1 minus fidelity. We compute it from amplitudes because fidelity can round to 1. Readout TVD cannot exceed trace distance in exact arithmetic, so either value above the cutoff shows a difference.","sp-note"));
    out.append(diagnosis);
    const walk=scrubber(r.rows.length-1,k??r.rows.length-1,"Gate",(v,j)=>{
      const row=r.rows[j];v.append(el("h4",j?"After gate "+j:"Prepared input (before any program gate)"),el("p","Reference: "+(j?gateText(a.ops[j-1]):"input")+". Candidate: "+(j?gateText(b.ops[j-1]):"input")+". State fidelity = "+stateFidelity(row)+"; trace distance = "+fmt(row.traceDistance)+"; "+basis+" TVD = "+fmt(row.tv)+"."));
      const local=el("section");local.dataset.debugWire=wire;
      local.append(el("h4","Inspect q"+wire+" at step "+j),
        table(["Program","Bloch X","Bloch Y","Bloch Z","P(1) in "+basis],row.states.map((s,i)=>{
          const part=bit=>row.probabilities[i].reduce((sum,p,j)=>sum+(((j>>wire)&1)===bit?p:0),0),one=part(0)===0?1:part(1);
          return [i?"Candidate":"Reference",...s.bloch.map(fmt),fmt(one)];
        }),"Local state of q"+wire+" before measurement. Matching individual wires need not imply matching correlations. The two first-difference tests use the full register."));
      v.append(local);
      vectorPair(v,row,basis);
    });
    out.append(el("h4","Inspect the step before, at, and after the mismatch"),walk);
    const history=table(["Step","Reference instruction","Candidate instruction","State fidelity","Trace distance","State comparison",basis+" TVD"],r.rows.map(row=>[row.stop,row.stop?gateText(a.ops[row.stop-1]):"Input",row.stop?gateText(b.ops[row.stop-1]):"Input",stateFidelity(row),fmt(row.traceDistance),row.differs?"Different":"Within tolerance",fmt(row.tv)]),"Execution trace. Select a step to show its complete states above.");
    history.querySelectorAll("tbody tr").forEach((tr,i)=>{const cell=tr.cells[0];cell.replaceChildren(action("Step "+i,()=>walk.setStep(i)));});out.append(history);
    out.append(el("p","This compares equal gate indices, not necessarily equivalent algorithmic stages. The paired editors share gate positions and operand wires. Exact states come from simulation, not from a single hardware measurement. A mismatch locates a symptom; confirm the specification before changing a gate.","sp-note"));
  }
  function testsView(out,rows,{criterion="distribution",basis="Z",mutation=false}={}){
    const verdict=testVerdict(rows,criterion),state=criterion==="state",rule=state?"Full final state":"Final "+basis+" measurement distribution";
    metrics(out,signal("Failed tests",verdict.count+" / "+rows.length,rule,verdict.detected));
    const decision=el("section",undefined,"sp-check-verdict"+(verdict.detected?" sp-check-reject":""));decision.dataset.testVerdict="";
    decision.append(el("h4",mutation?(verdict.detected?"Mutant detected (killed)":"Mutant not detected (survived)"):(verdict.detected?"Final-output test failed":"Final-output test passed")),
      el("p",mutation?(verdict.detected?"At least one input failed the selected check. The tests detected this deliberate circuit change.":"Every selected input passed this check. The change may be equivalent, or the inputs / measurement basis may miss it. A surviving mutant is not automatically a correct program."):
        (verdict.detected?"The candidate differs from the reference under the selected rule for at least one input.":"Only the selected outputs and inputs passed. This is not a proof of circuit equivalence.")),
      el("p","Checked: "+rule+". Both complete circuits were executed; no intermediate gates were checked."));out.append(decision);
    out.append(el("h4","Test report: one row per input"),mathParagraph(state?
      String.raw`Pass when \(1-F\leq10^{-9}\). This compares complex amplitudes including relative phase, up to a global phase. It requires simulator state access, not measurement counts.`:
      String.raw`Pass when \(\operatorname{TVD}(p_{\rm ref},p_{\rm candidate})\leq10^{-9}\). Both distributions are final exact simulator probabilities, not sampled frequencies. The tolerance only allows floating-point roundoff.`,""));
    const walk=scrubber(rows.length-1,Math.max(0,verdict.failed.indexOf(true)),"Test index (starts at 0)",(v,i)=>{
      const row=rows[i],bad=verdict.failed[i];
      v.append(el("h4","Test "+(i+1)+": prepare input "+row.input),stepList([
        ["Prepare the same input","Read symbols left to right as q0, q1, ... . + and - are superpositions; r means +i and l means -i."],
        ["Run both complete circuits","The reference defines the expected final output. The candidate produces the actual final output."],
        ["Compare "+(state?"the final quantum states":"the final "+basis+" distributions"),
          (bad?"FAILED: ":"PASSED: ")+(state?"1 - fidelity = ":"TVD = ")+fmt(verdict.errors[i])+(bad?" > ":" ≤ ")+"\\(10^{-9}\\)."]]));
      if(state){
        vectorPair(v,row,basis);
        v.append(el("p","The probability table is supplementary; only state fidelity determines this run's verdict.","sp-note"));
      }else{
        const p=row.probabilities;
        const distribution=table(["Final outcome (q0 first)","Reference probability","Candidate probability","Absolute difference"],probabilityRows(row),"Final "+basis+" distribution. Blue: reference. Red: candidate. No shots were sampled.");
        distribution.setAttribute("aria-label","Final "+basis+" measurement distribution");
        distribution.classList.add("sp-outcome-chart");distribution.dataset.finalDistribution="";
        distribution.querySelectorAll("tbody tr").forEach((tr,j)=>[0,1].forEach(k=>{const bar=el("span",undefined,"sp-shot-bar"),fill=el("i");bar.setAttribute("aria-hidden","true");fill.style.width=(100*p[k][j])+"%";if(k)fill.style.background="var(--sp-red)";bar.append(fill);tr.cells[k+1].append(bar);}));
        v.append(distribution);
        if(basis==="X")v.append(el("p","X readout: 0 means the + outcome and 1 means the - outcome. It is implemented by an H on every wire immediately before Z measurement, on a freshly prepared output.","sp-note"));
        inspect(v,"Optional: inspect the final statevectors (not used for this verdict)",d=>{
          vectorPair(d,row,basis);d.append(el("p","Full-state fidelity = "+stateFidelity(row)+"; 1 - fidelity = "+fmt(row.traceDistance**2)+". This diagnostic does not change the selected distribution-test verdict."));
        });
      }
    });
    const results=table(["Test input",state?"1 - final-state fidelity":"Final "+basis+" TVD","Selected test"],rows.map((r,i)=>[r.input,fmt(verdict.errors[i]),verdict.failed[i]?"FAIL":"PASS"]),"One pass/fail rule per run. Select an input to inspect its final output.");
    results.querySelectorAll("tbody tr").forEach((tr,i)=>tr.cells[0].replaceChildren(action(rows[i].input,()=>walk.setStep(i))));out.append(results,walk,
      el("p","Exact probabilities describe an ideal infinite-shot distribution. To test finite-shot counts with a statistical tolerance, use Quantum assertions. To locate an intermediate deviation, use Quantum debugging.","sp-note"));
  }
  function performanceView(out,r){
    metrics(out,...r.sides.map((s,k)=>signal(k?"Candidate":"Reference",s.ms?timeText(s.ms,r.step/r.batch)+" ms":"Below timer resolution","Warmed median per simulated execution")),
      signal("Output fidelity",fmt(r.f),"For the prepared input",1-r.f>epsilon));
    out.append(table(["Program","Width","Gates","Depth","Vector bytes","q"+r.wire+" = 1 shots"],r.sides.map((s,k)=>[k?"Candidate":"Reference",r.n,s.gates,s.depth,s.bytes,s.ones+" / "+r.shots]),"Width is the number of qubits. Gate counts include input preparation. Depth allows disjoint gates in parallel. Shot counts are from the final timed execution, not pooled across all timing repetitions."),
      el("p","Three warm-ups per side; median of seven interleaved batches of "+r.batch+". Each run evolves one vector and samples the selected wire. Bytes cover one vector, not total process memory. These are browser times, not hardware times."+
        // A batch of B runs is timed as a whole, so a time per run is known to about one clock step divided by B.
        (r.step?" The browser clock moves in steps of "+timeText(r.step,r.step)+" ms. Each batch is timed as a whole, so a time per run is known only to about "+
          timeText(r.step,r.step)+" ms ÷ "+r.batch+" ≈ "+timeText(r.step/r.batch,r.step/r.batch)+" ms. Two times that differ by one or two such units can be timer noise.":""),"sp-note"));
    inspect(out,"Inspect the two output states",d=>stateCards(d,r.states,r.wire));
  }

  /* A concrete story at the top of each page, and its words defined in one line. */
  const scenarios={
    mutation:{story:"If a programmer accidentally uses X instead of H, would our tests notice? We introduce this edit deliberately and run the tests to find out. This evaluates the tests' ability to detect faults.",
      terms:[["Original / reference","the trusted circuit"],["Mutant","a deliberately changed copy"],["Killed","at least one selected test detected the change"],["Survived","the chosen tests did not detect the change"]]},
    assertions:{story:"You trust version A of a circuit. A teammate hands you version B. Before you use it, you write a check that fails if B behaves differently.",
      terms:[["Reference","the version you trust"],["Candidate","the version you are testing"],["Flagged","the check failed"]]},
    debugging:{story:"Our circuit uses an incorrect gate, so its quantum state differs from the expected state. Compare it with the intended circuit after each gate to find where the difference first appears.",
      terms:[["Reference","the intended circuit"],["Candidate","the circuit being checked"],["Gate k","the first k program gates after input preparation; step 0 is the prepared input"],["Fidelity","squared state overlap; values close to 1 can round to 1"]]},
    testing:{story:"We want to check whether the circuit uses the right gates and produces the expected output. A test prepares a chosen input, runs the circuit, and compares the result with the intended behavior.",
      terms:[["Reference","the intended circuit, which defines the expected result"],["Candidate","the circuit being tested"],["Test case","one input plus an expected final output and a comparison rule"]]},
    performance:{story:"A teammate proposes a different gate implementation with the same circuit structure. Before you merge it, you measure both versions on the same input and check that the output did not change.",
      terms:[["Width","the number of qubits"],["Depth","layers of gates that must run one after another"],["Fidelity","how alike the two outputs are: 1 means the same state"]]}
  };
  const codeLabel="Python-style pseudocode to show the idea. The page runs its own simulator, not this code.";
  const codeHelp={
    assertions:"run(circuit, shots) prepares a fresh copy per shot and measures\nall wires by default. With read=[wire], it measures only that wire\nand returns counts for that bit alone (keys \"0\" and \"1\").",
    debugging:"simulate runs the full input preparation, then the first k program gates.\nCounts here mean expected frequencies (TVD <= 1e-9 to match), not sampled counts.",
    testing:"final_state(circuit, input) runs the COMPLETE circuit on that input.\nfinal_distribution(circuit, input, basis) returns exact final probabilities, not counts.",
    performance:"benchmark(circuit) times repeated simulated runs and counts gates and layers."
  };
  const testMeaning="For a mutation (a deliberate bug), one FAILED line is the goal: the tests caught it. For an equivalent transformation, every line must say PASSED, and even then it is evidence for these inputs, not a proof.";
  const pyWord=w=>JSON.stringify(w);
  function pyCounts(entries,limit=6,show=String){
    const kept=entries.filter(([,c])=>c>0).sort((x,y)=>y[1]-x[1]),shown=kept.slice(0,limit).map(([w,c])=>pyWord(w)+": "+show(c));
    if(kept.length>limit)shown.push("…");
    return "{"+shown.join(", ")+"}";
  }
  const pyNum=v=>{const t=fmt(v);return /[.e]/.test(t)?t:t+".0";};
  const toleranceFor=(n,shots,joint)=>{const K=joint?1<<n:2;return Math.sqrt(Math.log((2**K-2)*20)/(2*shots));};
  const comment=(line,note,width=44)=>line.padEnd(width)+"  # "+note;
  const runner=(name,failure)=>name+(failure?" FAILED (AssertionError): "+failure:" PASSED");
  function notRun(label){return "# Not run yet. Press “"+label+"” to fill in the measured numbers.";}
  /* The page's current check written as short test code. s holds the settings and
     the register width n; r is the result of the last run, or null before a run. */
  function assertionCode(s,r){
    const stat=s.method==="statistical",joint=stat&&s.scope==="register",flag=s.method==="ancilla",whole=s.property!=="wire";
    const fullWord=joint||(s.method==="projection"&&whole);
    const n=s.n,w=s.wire,shots=s.shots,cut=s.stop==null?"":"[:"+s.stop+"]",prep=s.input?"prepare("+pyWord(s.input)+") + ":"";
    const L=["# 1. Classical code: read the variable, compare, stop if it is wrong.","x = compute()","assert x == 0","",
      "# 2. The quantum version. A reading gives one bit string. Unless the",
      "#    outcome is certain it changes the state, so use fresh copies.",
      ...codeHelp.assertions.split("\n").map(x=>"#    "+x),...(fullWord&&n>1?["#    These teaching helpers use q0 first; reverse raw Qiskit count keys."]:[]),
      comment("reference = "+prep+"trusted_version()"+cut,"the version you trust"),
      comment("candidate = "+prep+"new_version()"+cut,"the version you are testing"),
      ...(s.input||cut?["# "+[s.input?"input "+s.input:"",cut?"checked after gate "+s.stop:""].filter(Boolean).join(", ")+"."]:[]),""];
    const shotLine="    shots = "+(Number.isInteger(shots)&&shots>0?shots:"N");
    const radius=Number.isInteger(shots)&&shots>0?toleranceFor(n,shots,joint):null;
    const num=closeThreshold(r)?String:pyNum;
    const tolerance=comment("    tolerance = "+(radius===null?"allowed_noise(shots)":num(radius)),
      radius>=1?"no gap can exceed 1; this test cannot flag":"allowed sampling noise; at most 5% false alarms");
    const xs=list=>list.map(q=>"H("+q+")").join(", ");
    const turn=s.basis==="X"?" + ["+xs(joint?Array.from({length:n},(_,q)=>q):[w])+"]":"";
    let name,failure=null,measured=null;
    if(joint){
      name="test_all_bits_match_reference";
      L.push("def "+name+"():",shotLine,
        comment("    counts = run(candidate"+turn+", shots)","every data bit"+(s.basis==="X"?", read in X":"")),
        comment("    expected = "+(r?pyCounts(r.outcomes.map((o,i)=>[o.label,r.reference[i]]),6,num):"exact_distribution(reference"+turn+")"),"computed shares from the trusted version"),
        tolerance,
        comment("    assert distance(counts, shots, expected) <= tolerance","total variation distance"));
      if(r){measured="counts = "+pyCounts(r.outcomes.map(o=>[o.label,o.counts[1]]))+", distance "+num(r.observedGap);
        if(r.flagged)failure="distance "+num(r.observedGap)+" > tolerance "+num(r.radius);}
    }else if(stat){
      name="test_q"+w+"_reads_like_reference";
      L.push("def "+name+"():",shotLine,
        comment("    counts = run(candidate"+turn+", shots, read=["+w+"])","read only q"+w+" in "+s.basis),
        comment('    ones = counts.get("1", 0)',"shots in which q"+w+" read 1"),
        comment("    expected = "+(r?num(r.rates[0]):"exact_p1(reference"+turn+", wire="+w+")"),"reference P(q"+w+" = 1) at sampler precision"),
        tolerance,
        "    assert abs(ones / shots - expected) <= tolerance");
      if(r){const obs=r.counts[1]/r.shots;measured="q"+w+" read 1 in "+r.counts[1]+" of "+plural(r.shots,"shot")+", so ones / shots = "+num(obs);
        if(r.flagged)failure="|"+num(obs)+" - "+num(r.rates[0])+"| = "+num(r.observedGap)+" > tolerance "+num(r.radius);}
    }else if(!flag){
      name=whole?"test_candidate_is_reference_state":"test_decoded_q"+w+"_is_zero";
      if(whole)L.push("# This example reads the whole decoded word. Other projection assertions","# read less, for example a single pass/fail bit.");
      L.push("def "+name+"():",shotLine,
        comment("    check = candidate + inverse(reference)","undo the trusted preparation"),
        ...(whole?[comment("    counts = run(check, shots)","read every data bit"),
          comment("    assert counts == {"+pyWord("0".repeat(n))+": shots}","only all zeros = the reference state")]:
          [comment("    counts = run(check, shots, read=["+w+"])","read only decoded q"+w),
          comment('    assert counts.get("1", 0) == 0',"only decoded q"+w+" must be 0")]));
      if(r){
        measured=whole?"counts = "+pyCounts(r.outcomes.map(o=>[o.label,o.counts[1]])):"decoded q"+w+" read 1 in "+r.counts[1]+" of "+plural(r.shots,"shot");
        if(r.flagged)failure=whole?r.counts[1]+" of "+plural(r.shots,"shot")+" decoded to a nonzero word":"decoded q"+w+" read 1 in "+r.counts[1]+" of "+plural(r.shots,"shot");
      }
    }else{
      name="test_flag_stays_zero";
      L.push("def "+name+"():",shotLine,
        comment("    check = (candidate + inverse(reference)","undo the trusted preparation"),
        comment("             + "+(whole?"flag_if_nonzero(flag="+n+")":"copy_bit("+w+", to="+n+")"),"extra qubit q"+n+" starts at 0, "+(whole?"becomes 1 on a mismatch":"copies decoded q"+w)),
        comment("             + reference)","put the data back"),
        comment("    counts = run(check, shots, read=["+n+"])","read only the flag qubit"),
        comment("    assert counts.get(\"1\", 0) == 0","flag 1 = mismatch found"));
      if(r){measured="flag counts = "+pyCounts(r.outcomes.map(o=>[o.label,o.counts[1]]));
        if(r.flagged)failure="flag read 1 in "+r.counts[1]+" of "+plural(r.shots,"shot");}
    }
    L.push("");
    if(!r){L.push(notRun(pages.assertions.run));return L.join("\n");}
    L.push("# Measured: "+measured+".","# Only a simulator also knows: "+verdictText(r));
    if(stat)L.push("# "+powerNote(r));
    if(gapWithinRule(r))L.push("# "+shotAdvice(r));
    L.push(runner(name,failure));
    return L.join("\n");
  }
  function debuggingCode(s,r){
    const steps=s.steps,input=s.input||"0".repeat(s.n);
    const L=["# Print debugging for circuits: run both versions on the same input,",
      "# compare after k program gates and report the first difference.",...codeHelp.debugging.split("\n").map(x=>"# "+x),"",
      "def first_difference(same, input="+pyWord(input)+"):",
      comment("    for k in range("+steps+" + 1):","k = 0 is the prepared input; "+plural(steps,"program gate")+" in the longer version"),
      "        a = simulate(prepare(input) + reference[:k])",
      "        b = simulate(prepare(input) + candidate[:k])",
      "        if not same(a, b):","            return k",
      comment("    return None","no difference above tolerance"),"",
      "def same_state(a, b):",
      comment("    d = trace_distance(a, b)","pure-state trace distance from amplitudes; ignores global phase"),
      "    return d <= 1e-9 and same_counts_in_"+s.basis+"(a, b)","",
      "def test_edit_changed_nothing():",
      "    first = first_difference(same_state)",
      comment("    print(\""+s.basis+" counts first differ after gate\", first_difference(same_counts_in_"+s.basis+"))","what a detector could see"),
      "    assert first is None, f\"states first differ after gate {first}\"",""];
    if(!r){L.push(notRun(pages.debugging.run));return L.join("\n");}
    const at=k=>k===null?"None":String(k);
    L.push("# Output:",s.basis+" counts first differ after gate "+at(r.firstDist),
      runner("test_edit_changed_nothing",r.firstState===null?null:"states first differ after gate "+r.firstState));
    return L.join("\n");
  }
  function testingCode(s,rows){
    const state=s.criterion==="state",basis=s.basis||"Z",name=state?"test_same_state":"test_final_distribution";
    const L=["# One test per input, like pytest.mark.parametrize.",...codeHelp.testing.split("\n").map(x=>"# "+x),
      "inputs = ["+s.words.map(pyWord).join(", ")+"]"+(s.n>1?"   # q0 is the first symbol":""),"",
      "@parametrize(\"x\", inputs)","def "+name+"(x):",
      ...(state?["    a = final_state(reference, x)","    b = final_state(candidate, x)",
        comment("    assert 1 - fidelity(a, b) <= 1e-9","simulator-only state check")]:[
        "    p = final_distribution(reference, x, basis="+pyWord(basis)+")",
        "    q = final_distribution(candidate, x, basis="+pyWord(basis)+")",
        "    tvd = sum(abs(p[word] - q[word]) for word in p) / 2",
        comment("    assert tvd <= 1e-9","roundoff tolerance, NOT sampling tolerance")]),""];
    if(!rows){L.push(notRun(s.mutation?pages.mutation.run:pages.testing.run));return L.join("\n");}
    const verdict=testVerdict(rows,state?"state":"distribution");
    rows.forEach((r,i)=>{
      const label=state?"fidelity "+pyNum(r.f)+"; 1 - fidelity = ":"final "+basis+" TVD ";
      L.push(runner(name+"["+r.input+"]",verdict.failed[i]?label+pyNum(verdict.errors[i])+" > "+epsilon:null));
    });
    L.push([rows.length-verdict.count?rows.length-verdict.count+" passed":"",verdict.count?verdict.count+" failed":""].filter(Boolean).join(", "));
    if(s.mutation)L.push("# Mutant "+(verdict.detected?"KILLED: a selected test failed.":"SURVIVED these tests; equivalence has not been established."));
    return L.join("\n");
  }
  function performanceCode(s,r){
    const opts="input="+pyWord(s.input||"0".repeat(s.n))+", shots="+(Number.isInteger(s.shots)&&s.shots>0?s.shots:"N");
    const L=["# A small benchmark report, then the check a code reviewer would write.","# "+codeHelp.performance,
      comment("ref = benchmark(reference, "+opts+")","width, depth, gates, median time"),
      "cand = benchmark(candidate, "+opts+")","",
      "def test_rewrite_is_safe():",
      comment("    assert fidelity(ref.output, cand.output) >= 1 - 1e-9","same output"),
      comment("    assert cand.gates <= ref.gates and cand.depth <= ref.depth","not larger"),
      "    # Time is reported, not asserted: browser timings vary from run to run.",""];
    if(!r){L.push(notRun(pages.performance.run));return L.join("\n");}
    const cols=["","width","depth","gates","median ms"],pad=(c,i)=>i?String(c).padStart(cols[i].length+2):String(c).padEnd(10);
    L.push("# Report "+"(gate counts include the input preparation)","# "+cols.map(pad).join(""));
    r.sides.forEach((x,k)=>L.push("# "+[k?"candidate":"reference",r.n,x.depth,x.gates,x.ms?timeText(x.ms,r.step/r.batch):"< timer"].map(pad).join("")));
    L.push("# output fidelity: "+pyNum(r.f));
    const [a,b]=r.sides,failure=1-r.f>epsilon?"outputs differ (fidelity "+pyNum(r.f)+")":
      b.gates>a.gates||b.depth>a.depth?"candidate has "+plural(b.gates,"gate")+" and depth "+b.depth+"; reference "+plural(a.gates,"gate")+" and depth "+a.depth:null;
    L.push(runner("test_rewrite_is_safe",failure));
    return L.join("\n");
  }
  function checkCode(key,s,r=null){
    if(key==="assertions")return assertionCode(s,r);
    if(key==="debugging")return debuggingCode(s,r);
    if(key==="testing"||key==="mutation")return testingCode({...s,mutation:key==="mutation"},r);
    if(key==="performance")return performanceCode(s,r);
    throw Error("Unknown software practice lesson.");
  }
  function suiteWords(suite,n,custom=""){
    if(suite==="custom")return custom.split(",").map(v=>v.trim());
    if(suite==="basis")return Array.from({length:2**n},(_,i)=>i.toString(2).padStart(n,"0"));
    const zero="0".repeat(n);
    // One superposed wire at a time cannot see a controlled phase such as CZ: add + on every wire.
    return [...new Set([zero,"1".repeat(n),...["1","+","-","r","l"].flatMap(x=>Array.from({length:n},(_,j)=>zero.slice(0,j)+x+zero.slice(j+1))),"+".repeat(n)])];
  }

  function story(key){
    const box=el("div",undefined,"sp-story"),legend=el("p",undefined,"sp-legend");box.dataset.story=key;
    scenarios[key].terms.forEach(([term,meaning],i)=>legend.append(...(i?[" "]:[]),el("b",term)," = "+meaning+"."));
    box.append(el("p",scenarios[key].story,"sp-scenario"),legend);return box;
  }
  function performanceLesson(){
    const panel=el("div",undefined,"sp-calculations"),f=el("section"),t=el("section");
    const code=source=>{const pre=el("pre"),c=el("code",source);pre.tabIndex=0;pre.append(c);return pre;};
    const fOutput=el("pre"),tOutput=el("pre"),terms=el("div"),rounds=el("div");
    fOutput.dataset.fidelityOutput="";tOutput.dataset.timingOutput="";rounds.dataset.timingRounds="";
    f.append(el("p","01 / Verify the output","sp-kicker"),el("h4","Fidelity: calculate the overlap"),
      el("p","Let ψ be the reference output and φ the candidate output. Both are normalized pure states. Conjugate each reference amplitude, multiply by the candidate amplitude, add, then square the magnitude."),
      el("p","F(|ψ⟩, |φ⟩) = |⟨ψ|φ⟩|² = |Σᵢ ψᵢ* φᵢ|² = (Re s)² + (Im s)²","sp-math"),
      el("p","F = 1 means the same state up to global phase; F = 0 means orthogonal states. This is squared state fidelity, not histogram similarity. It uses exact simulated amplitudes, not the shot counts. One input does not prove circuit equivalence.","sp-note"),
      el("h5","The JavaScript function used on this page"),
      code("// a and b: [real0, imag0, real1, imag1, ...]\n// Normalize states first; clamp only removes floating-point roundoff.\nconst clamp = "+clamp.toString()+";\n"+fidelity.toString()),
      el("h5","Output for your two circuits"),fOutput);
    const detail=el("details");detail.append(el("summary","Every amplitude and conjugate product"),terms);f.append(detail);
    t.append(el("p","02 / Measure the work","sp-kicker"),el("h4","Running time: repeat, then take the median"),
      el("p","Warm up each program three times. Measure seven batches per program, alternating which program runs first. Divide a batch duration by its execution count B, sort the seven per-run durations, and take the fourth value."),
      el("p","tᵣ = (performance.now() at end − performance.now() at start) / B\nreported time = median(t₁, …, t₇)","sp-math"),
      el("p","One timed execution evolves the full prepared statevector and draws the requested number of shots on the observed wire. It excludes plotting, fidelity calculation, compilation, network calls and QPU execution. Browser load and timer precision affect this measurement.","sp-note"),
      el("h5","The timing function used on this page"),code(timeBatches.toString()),
      el("p","run(0) executes the reference; run(1) executes the candidate. The timed callback calls sim.evolve(n, gates), then samples the observed wire with draws(probabilityOfOne, shots, random).","sp-note"),
      el("h5","Printed timing results"),tOutput,rounds);
    panel.append(f,t);
    function show(r){
      terms.replaceChildren();rounds.replaceChildren();
      if(!r){fOutput.textContent=tOutput.textContent="Not run. Run the experiment above to calculate fresh results.";return;}
      const num=x=>Number(x.toPrecision(10)).toString(),o=r.overlap;
      fOutput.textContent="s = ⟨ψ|φ⟩ = ("+num(o.re)+") + i ("+num(o.im)+")\nF = ("+num(o.re)+")² + ("+num(o.im)+")²\n  = "+num(o.raw)+"\nstate_fidelity = "+num(r.f);
      terms.append(table(["Basis (q0 first)","Reference ψᵢ","Candidate φᵢ","ψᵢ* φᵢ"],o.terms.map(t=>[sim.display.bits(t.basis,r.n),sim.format.complex(...t.a),sim.format.complex(...t.b),sim.format.complex(t.real,t.imag)]),"Common amplitudes use exact-looking fractions or radicals within floating-point tolerance; ≈ marks rounded values."));
      // A batch duration resolves one clock step; a time per run, one step divided by B.
      const below="0 (below timer resolution)",batchMs=x=>x?timeText(x,r.step):below,ms=x=>x?timeText(x,r.step/r.batch):below;
      tOutput.textContent="Warm-ups per program: 3\nMeasured batches per program: 7\nExecutions per batch B: "+r.batch+"\nShots per execution: "+r.shots+"\n"+
        (r.step?"Clock step seen in this browser: "+timeText(r.step,r.step)+" ms, so a time per run is shown only to about that step / B\n":"")+
        r.sides.map((s,k)=>(k?"Candidate":"Reference")+" ms/run: ["+s.times.map(ms).join(", ")+"]\nSorted: ["+[...s.times].sort((a,b)=>a-b).map(ms).join(", ")+"]\nMedian (4th sorted value): "+ms(s.ms)+" ms").join("\n");
      rounds.append(table(["Round","Order","Ref batch ms","Candidate batch ms","Ref ms/run","Candidate ms/run"],Array.from({length:7},(_,i)=>[i+1,i%2?"Candidate first":"Reference first",batchMs(r.sides[0].durations[i]),batchMs(r.sides[1].durations[i]),ms(r.sides[0].times[i]),ms(r.sides[1].times[i])]),
        "Measured durations, not estimated or prerecorded."+(r.step?" Batch times are rounded to the "+timeText(r.step,r.step)+" ms clock step, times per run to about that step ÷ B.":"")));
    }
    show();return {panel,show};
  }
  function codePanel(key){
    const panel=el("section",undefined,"sp-code"),pre=el("pre"),text=el("code");panel.dataset.code=key;
    const calculation=key==="performance"?performanceLesson():null,example=calculation?el("details"):panel;
    if(calculation){panel.append(calculation.panel,example);example.append(el("summary","Optional regression check (Python-style pseudocode)"));}
    example.append(el("h4","The check as code"),el("p",codeLabel,"sp-note"));pre.append(text);pre.tabIndex=0;
    pre.setAttribute("aria-label","The check as code");pre.dataset.checkCode="";example.append(pre);
    if(key==="mutation")panel.append(el("p",testMeaning,"sp-note"));
    function show(source,ran,result){
      text.replaceChildren();panel.dataset.state=ran?"ran":"not-run";
      calculation?.show(result);
      source.split("\n").forEach((line,i)=>{
        const result=/ (PASSED|FAILED)( |$)/.test(line)&&!line.startsWith("#");
        text.append(...(i?["\n"]:[]),result?el("span",line,line.includes(" FAILED")?"sp-code-fail":"sp-code-pass"):line);
      });
    }
    return {panel,show};
  }
  function mutationIntroduction(){
    const intro=el("section",undefined,"sp-diagnosis");intro.dataset.mutationIntroduction="";
    intro.append(el("h3","Mutation testing: test the tests"),
      el("p","A mutation is a deliberate small edit, such as replacing H with X or changing a rotation angle. The edited circuit is the mutant. Run your existing tests on it to find out whether they notice the change."),
      stepList([["Keep the original","Use a trusted reference circuit and tests whose expected results are known. A reference supplied here defines the expected outputs; this page cannot certify that your reference is correct."],
        ["Change one thing","Create a separate mutant. Compare the original and changed gates in the two circuit editors below."],
        ["Run the same tests","Choose inputs and a comparison rule. A failing test detects (kills) this mutant. If all pass, it survives these tests. Review survivors: some edits are genuinely equivalent; others expose a gap in the tests."]]),
      el("h4","The detection method in this lesson"),
      el("p","The default test below compares FINAL measurement distributions using TVD. Mutation testing is the experiment (change a gate and see whether a test catches it); final-output comparison is the detection method, not a second kind of mutation. You can also compare two circuits without generating a deliberate mutation."),
      el("h4","After the final-output test"));
    const roles=[
      ["assertions","Quantum assertions","Does a condition hold here?","Place a check at a chosen checkpoint. It can detect a mutant, but can also check a real program without deliberately changing it."],
      ["debugging","Quantum debugging","Where does the wrong behavior begin?","After finding a mismatch, compare execution steps to investigate the first deviation. This locates a symptom; it does not generate mutants."],
      ["qmon","QMon","What can we read during execution?","Find separable checkpoints, trace their preparation, then measure, reset and replay. Its reads can support fault detection; monitoring is not itself mutation generation."]
    ];
    const cards=el("div",undefined,"sp-method-cards");
    for(const [key,title,question,body] of roles){const card=el("section",undefined,"sp-diagnosis"),link=el("a",title);link.href="#lab="+key;card.append(link,el("h4",question),el("p",body));cards.append(card);}
    intro.append(cards,el("p","These are related activities, not competing names for mutation testing. This exercise tests one mutant at a time; it does not report a mutation score for a campaign or automatically prove that a surviving mutant is equivalent.","sp-note"));return intro;
  }
  function programLines(programs){
    return programs.map((p,i)=>(i?"Candidate":"Reference")+": "+plural(p.n,"qubit")+"; "+
      (p.ops.map(prettyOp).join("; ")||"no gates"));
  }
  function experimentNotes(key,programs,s,r,status,step){
    const lines=programLines(programs);
    if(key==="mutation"){
      const metric=s.criterion==="state"?"1 - fidelity":s.basis+" TVD";
      lines.push("Inputs: "+s.words.join(", ")+". Final "+metric+" must be <= "+epsilon+".");
      if(r){
        const verdict=testVerdict(r,s.criterion);
        lines.push("Mutant "+(verdict.detected?"killed":"survived")+": "+verdict.count+" / "+r.length+" tests failed.",
          ...r.map((row,i)=>row.input+": "+(verdict.failed[i]?"FAILED":"PASSED")+", "+metric+" = "+fmt(verdict.errors[i])));
      }
    }else{
      lines.push("Input (q0 first): "+(s.input||"0".repeat(s.n))+". Inspect q"+s.wire+".");
      if(key==="debugging"){
        lines.push("Readout: all wires in "+s.basis+". Difference threshold: "+epsilon+".");
        if(r){
          const at=k=>k===null?"none":"gate "+k;
          const report=row=>"Step "+row.stop+": fidelity = "+stateFidelity(row)+", trace distance = "+fmt(row.traceDistance)+", "+s.basis+" TVD = "+fmt(row.tv)+".";
          lines.push("First state difference: "+at(r.firstState)+". First histogram difference: "+at(r.firstDist)+".");
          if(r.rows[step]&&step!==r.rows.length-1)lines.push(report(r.rows[step]));
          lines.push("Final "+(r.rows.at(-1).differs?"mismatch":"match within tolerance")+". "+report(r.rows.at(-1)));
        }
      }else{
        const stat=s.method==="statistical",all=stat?s.scope==="register":s.property==="target";
        const scope=all?"whole register":(stat?"":"decoded ")+"q"+s.wire;
        const stop=s.stop??s.steps,checkpoint=stop?"after gate "+stop:"prepared input (step 0)";
        lines.push(checks[s.method].name+": "+scope+(stat?" in "+s.basis:"")+", "+checkpoint+", "+
          (s.shots==null?"shots not set":plural(s.shots,"shot")+" per side")+".");
        if(r){
          const num=closeThreshold(r)?String:fmt;
          lines.push((r.flagged?"Flagged":"Not flagged")+". "+verdictTitle(r)+".",
            ...["Reference","Candidate"].map((label,i)=>label+" counts: "+pyCounts(r.outcomes.map(o=>[o.label,o.counts[i]]),32)),
            ...(stat&&!r.joint?["Sampler P(1): reference "+num(r.rates[0])+", candidate "+num(r.rates[1])+"."]:[]),
            stat?"Observed "+(r.joint?"TVD":"gap")+" = "+num(r.observedGap)+", tolerance = "+num(r.radius)+", predicted gap = "+fmt(r.readoutGap)+".":
              "Candidate failures: "+r.counts[1]+" / "+r.shots+". Failure probability = "+fmt(r.rates[1])+". One failure flags the run.",
            "State fidelity = "+stateFidelity(r)+". Trace distance = "+fmt(r.traceDistance)+".");
        }
      }
    }
    if(!r)lines.push("No current result. "+status);
    return lines.join("\n");
  }
  function evidence(root){return pads.get(root)?.evidence?.()??"";}
  function render(root,key){
    if(!Object.hasOwn(pages,key))throw Error("Unknown software practice lesson.");
    if(typeof CircuitWorkbench==="undefined")throw Error("Load CircuitWorkbench before opening a software practice lesson.");
    pads.get(root)?.destroy();
    let records=sessions.get(root);if(!records){records=new Map();sessions.set(root,records);}
    const saved=name=>storage(name)||storage(name,null,1);
    const record=records.get(key)||{programs:saved(key)||(key==="mutation"&&saved("testing"))||starter(key),settings:{},legacyPrograms:storage(key+":unaligned-backup")};records.set(key,record);
    if(!alignedPrograms(record.programs)){
      const notice=el("article",undefined,"sp-lab sp-migration"),choices=el("div",undefined,"sp-actions");notice.dataset.pairMigration="";
      notice.append(el("h2","Your saved circuits need an alignment choice"),
        el("p","The paired editors now share the same qubit count, gate slots, ordered operand wires and column layout. Your saved pair does not match that structure. It has not been loaded, padded, or replaced."),
        el("p","Review the original circuits below. To continue, explicitly choose an aligned starting pair. The old storage entry stays unchanged; a backup is kept separately and new edits use paired storage."),savedPairDetails(record.programs));
      const choose=programs=>{
        record.legacyPrograms=record.programs;storage(key+":unaligned-backup",record.legacyPrograms);
        record.programs=programs.map(copyProgram);record.settings={};storage(key,record.programs);render(root,key);
      };
      choices.append(action("Use saved reference for both circuits",()=>choose([record.programs[0],record.programs[0]])),
        action("Reset both to aligned lesson example",()=>choose(starter(key))));
      notice.append(choices);root.replaceChildren(notice);return;
    }
    const asserting=key==="assertions",mutating=key==="mutation",suiteLesson=mutating||key==="testing";
    const page=el("article",undefined,"sp-lab"), lesson=pages[key], top=el("header",undefined,"sp-lead");
    const question=el("h2",lesson.why),purpose=el("p",lesson.how);
    top.append(el("span",lesson.tag,"sp-kicker"),story(key),question,purpose);
    if(!asserting){const tryIt=el("aside",undefined,"sp-try");tryIt.append(el("strong","Try this first"),el("span",lesson.try));top.append(tryIt);}
    const explain=asserting?section("01","Choose a method: why it works and how it is done"):null;
    const build=section(asserting?"02":"01",asserting?"The two programs":"Build the two programs"), twins=el("div",undefined,"sp-builders"),hosts=[];
    ["Reference","Candidate"].forEach((s,k)=>{
      const panel=el("section",undefined,"sp-builder"),head=el("header");
      const host=el("div",undefined,"sp-editor");host.dataset.editor=k?"candidate":"reference";hosts.push(host);
      head.append(el("b",k&&mutating?"Mutant":s),el("span",k?(mutating?"The deliberately changed copy":"The program under test"):"The intended behavior"));panel.append(head,host);twins.append(panel);
    });
    build.append(el("p","Paired structure: inserting, deleting, moving, rewiring, resizing or resetting either circuit changes both. To change only the candidate, select its gate, choose Replace gate with, and Apply changes. Replacements keep the same number and order of operand wires; Undo edit restores the pair together.","sp-pair-note"),twins);
    if(record.legacyPrograms){
      const archive=el("aside",undefined,"sp-migration-archive");
      archive.append(el("p","You chose a new aligned pair because the saved circuits were incompatible. The original pair is preserved below and in its previous storage entry."),savedPairDetails(record.legacyPrograms));build.prepend(archive);
    }
    const tools=el("div",undefined,"sp-actions"), method=section(asserting?"03":"02",asserting?"Set up the check and run it":"Choose the experiment"),form=el("form",undefined,"sp-form");
    const status=el("p",undefined,"sp-status"),out=el("div",undefined,"sp-results");
    status.setAttribute("role","status");out.dataset.evidence="";
    const evidence=section(asserting?"04":"03",asserting?"Read the result":"Read the evidence"),code=codePanel(key);evidence.append(status,out,code.panel);
    const comparison=asserting?section("05","Compare the three assertion methods"):null,comparisonResults=el("div",undefined,"sp-comparison-results");
    if(comparison)comparison.append(el("p","After working through one method, use this final comparison to choose a check for your own circuit. Statistical checks compare frequencies, projection checks undo the reference and read data, and ancilla checks put a condition onto a spare flag. The statistical family has both a one-wire and an all-wires variant."),comparisonResults);
    const jump=el("nav",undefined,"sp-jumps");jump.setAttribute("aria-label","Lesson sections");
    for(const [text,s] of asserting?[["1 Method",explain],["2 Programs",build],["3 Run",method],["4 Result",evidence],["5 Compare",comparison]]:[["01 Build",build],["02 Experiment",method],["03 Evidence",evidence]]){
      s.tabIndex=-1;jump.append(action(text,()=>{s.focus({preventScroll:true});s.scrollIntoView({block:"start"});}));
    }
    const guide=el("div",undefined,"sp-guide");guide.setAttribute("aria-live","polite");
    build.append(tools);
    if(asserting){
      // Top to bottom: method, programs, run, result. The steps of a run open the result section.
      guide.tabIndex=-1;guide.hidden=true;status.before(guide);method.append(form);top.append(jump);page.append(top,explain,build,method,evidence,comparison);
    }
    else {top.append(jump);method.append(guide,form);page.append(top,build,method,evidence);}
    page.append(sources(key));root.replaceChildren(page);
    const controls={};
    let paired,editors=[],disposed=false,guessed="",lastResult=null;
    const invalidate=()=>{
      out.replaceChildren();refreshCode(null);status.textContent=asserting?"No result yet for these circuits and settings. Press “Run the check” in step 3.":"Ready to run with the current circuits and settings.";
      if(asserting){comparisonResults.replaceChildren(el("p","Run a check in step 3 to compare the methods on these same two programs and settings."));refreshRules();}
      if(guide.dataset.live){delete guide.dataset.live;delete guide.dataset.topic;showControls();}
      const note=page.querySelector(".sp-load-note");if(note)note.textContent="";
    };
    function save(programs){
      if(disposed)return;
      record.programs=programs.map(p=>copyProgram(validate(p)));storage(key,record.programs);invalidate();
    }
    function current(){return paired.get().map(copyProgram);}
    function guard(fn){try{fn();}catch(err){invalidate();status.textContent=err.message;}}
    const onChange=()=>{for(const [name,c] of Object.entries(controls))record.settings[name]=c.value;showControls();invalidate();};
    function field(parent,name,label,opts,initial,type="text"){
      const wrap=el("label"),input=el(opts?"select":"input");input.name=name;
      if(opts){for(const [value,text] of opts){const o=el("option",text);o.value=value;input.append(o);}}
      else input.type=type;
      const remembered=record.settings[name];
      input.value=remembered!==undefined&&(!opts||opts.some(([value])=>value===remembered))?remembered:initial;
      wrap.append(el("span",label),input);parent.append(wrap);controls[name]=input;return input;
    }
    const menu=xs=>xs.map(x=>[x,x]);
    tools.append(action("Copy reference to candidate",()=>guard(()=>paired.copyReference())),
      action("Reset both to lesson example",()=>guard(()=>paired.set(asserting?workedPair(controls.method.value):starter(key)))));
    if(mutating){
      build.before(mutationIntroduction());
      const previous=saved("testing");
      if(previous)tools.append(action("Load circuits from former final-output page",()=>guard(()=>{
        if(alignedPrograms(previous))paired.set(previous.map(copyProgram));
        else{record.programs=previous;render(root,key);}
      })));
    }
    if(suiteLesson){
      const lesson=el("section",undefined,"sp-diagnosis");lesson.dataset.testingMethod="";
      const prose=text=>{const p=el("p");QuantumMath.setText(p,text);return p;};
      lesson.append(el("h3","What exactly does the final-output test compare?"),
        el("p","By default: the FINAL measurement distribution after executing every gate, for each chosen input. It is not a comparison after every gate, not a Bloch-vector comparison, and not a hidden fidelity test."),
        stepList([["Choose an input","For example, prepare |+⟩ on q0. Prepare that same input separately for the reference and candidate."],
          ["Run both circuits to the end","Get the final expected distribution from the reference and the final actual distribution from the candidate, in the same selected measurement basis."],
          ["Compare with TVD","Add the absolute probability difference for every possible output string, then divide by two. A gap above \\(10^{-9}\\) fails this exact-probability test."]]),
        prose(String.raw`\(\operatorname{TVD}(p,q)=\frac12\sum_x|p(x)-q(x)|.\) Zero means identical distributions in this basis; it does not prove that the full quantum states are identical.`),
        el("h4","Changing the input is not changing the measurement axis"),
        prose(String.raw`Input controls prepare \(|0\rangle,|1\rangle,|+\rangle,|-\rangle,|+i\rangle\) or \(|-i\rangle\) BEFORE the program. The readout basis is chosen AFTER the whole program. To compare Z and X readouts, run separate experiments on fresh preparations; do not measure the same copy twice.`),
        el("h4","Investigate the gate you actually choose"),
        el("p","Select a palette gate or a placed gate to open its purpose and matrix in the circuit workbench. For a rotation, change the angle to preview the new matrix; Apply changes updates a placed gate. Then run these circuits on the same inputs. A gate's effect depends on the input state and the later gates, so inspect the resulting distributions rather than assuming a fixed example."),
        el("h4","Optional, different check: full quantum state"),
        prose(String.raw`Select "Full final state (simulator only)" to compare \(F=|\langle\psi_{\rm ref}|\psi_{\rm candidate}\rangle|^2\) instead. It passes when \(1-F\leq10^{-9}\). This uses the complete simulated amplitudes and relative phases; it is NOT calculated from one measurement distribution.`),
        mathParagraph(String.raw`No shots are sampled on this page. The \(10^{-9}\) allowance is for numerical roundoff, not statistical uncertainty. For tests on finite-shot counts, choose the statistical method in Quantum assertions.`,"sp-note"));
      if(mutating)method.before(lesson);else build.before(lesson);
      twins.before(el("p","These are your programs, not a fixed state-preparation example. Choose 1–5 qubits and drag supported gates onto either circuit; structural edits are shared. Input preparations in step 2 are applied before these gates. For entangled inputs, prepend preparation gates once to add them to both programs, then leave those gates unchanged when mutating the candidate.","sp-note"));
      if(mutating){
      const mutations=el("div",undefined,"sp-mutations");
      mutations.append(el("h4","Create a replacement mutant with the same number of wires"),
        el("p","Use Copy reference to candidate for a fresh mutant. Select a gate in the Candidate editor, use its Replace gate with selector, and press Apply changes. For rotations, enter the new absolute angle in radians. Run the input suite again; changing either circuit clears previous results."),
        el("p","Mutation testing also includes gate insertion and deletion. Here you can replace a candidate gate with one that uses the same number of wires, or change a rotation angle. Inserting or removing a gate here changes both programs, so it is a structural edit, not a deletion or insertion mutant.","sp-note"));
      build.append(mutations);
      }
      const pick=field(tools,"pair","Worked pair",Object.keys(testingPairs).map(name=>[name,name]),Object.keys(testingPairs)[0]);
      const loadPair=action("Load pair and run",()=>guard(()=>{
        paired.set(testingPairs[pick.value].map(copyProgram));controls.suite.value="mixed";onChange();run();
      }));
      loadPair.dataset.pairLoad="";tools.append(loadPair);
    }
    if(key==="assertions"){
      field(form,"method","Check to run",Object.entries(checks).map(([id,c])=>[id,c.name]),"statistical");
      field(form,"property","Passing condition",[["target","Exact reference state"],["wire","Selected decoded wire is zero"]],"target");
      field(form,"scope","Statistical readout",[["wire","One wire"],["register","All data wires"]],"wire");
      // Step 1: three tabs; the chosen method is explained on its own.
      const choices=el("div",undefined,"sp-method-cards");choices.setAttribute("role","group");choices.setAttribute("aria-label","Assertion methods");
      Object.entries(checks).forEach(([id,c],i)=>{
        const btn=action("",()=>{controls.method.value=id;onChange();});
        btn.dataset.check=id;btn.append(el("b",String(i+1)),el("strong",c.name),el("span",c.tab));choices.append(btn);
      });
      const intro=el("p",undefined,"sp-note");
      intro.append("Classical code checks a value with ",el("code","assert x == 0"),". A quantum measurement gives one bit string and can disturb the state. Choose one of three checks: the panel below says why it works, how it is done, and what it can and cannot see.");
      explain.append(intro,choices,el("div",undefined,"sp-method-holder"));
      // Step 2: the example of the chosen method fills both circuits. Nothing runs yet.
      const setup=settings=>{for(const [k,v] of Object.entries({scope:"wire",wire:"0",basis:"Z",input:"",stop:"",property:"target",shots:"128",...settings}))controls[k].value=v;};
      const loadNote=el("p",undefined,"sp-load-note");loadNote.setAttribute("role","status");
      const loaded=text=>{loadNote.textContent=text+" The circuits below now hold the example. Next: step 3, “Run the check”.";};
      const examples=el("div",undefined,"sp-cases"),load=action("",()=>guard(()=>{
        const id=controls.method.value;setup({});paired.set(workedPair(id));onChange();loaded("Example loaded: "+checks[id].example+".");
      }));
      load.dataset.caseAction="fault";
      // A check that cannot see the fault: one wire of a Bell pair reads 50/50 with either sign.
      const miss=action("Load a case this check misses: one wire of a Bell pair with a sign error",()=>guard(()=>{
        setup({method:"statistical"});paired.set(workedPair("projection"));onChange();loaded("Miss example loaded.");
      }));
      miss.dataset.caseAction="miss";
      examples.append(load,miss);
      twins.before(el("div",undefined,"sp-example"),examples,loadNote,el("p","Loading an example replaces both circuits together. Build shared gate slots by dragging gates onto either circuit, then select a candidate gate to replace it. The Bell example explicitly includes RZ(0) in the reference and Z in the same candidate slot; no gates are silently added to your saved circuits.","sp-note"));
      // Step 3: an optional guess, in the words of a test that passes or fails.
      const guessBox=el("div",undefined,"sp-guess-pick");guessBox.setAttribute("role","group");guessBox.setAttribute("aria-label","Your guess before you run");
      guessBox.append(el("span","Your guess before you run (optional): will the check pass or fail?"));
      for(const [value,text] of [["flag","It will fail (the candidate is flagged)"],["pass","It will pass (no flag)"]]){
        const b=action(text,()=>{guessed=guessed===value?"":value;paintGuess();});b.dataset.guess=value;b.setAttribute("aria-pressed","false");guessBox.append(b);
      }
      form.append(guessBox);
      // After a result: the same check on a correct program, for comparison.
      const clean=action("Run the same check on a correct program (clean control)",()=>guard(()=>{
        paired.copyReference();run();revealEvidence();
      }));
      clean.dataset.caseAction="clean";
      const compare=el("div",undefined,"sp-cases sp-clean");compare.append(clean,el("small","This copies the reference into the candidate, so there is no fault to find, and runs the check again."));evidence.append(compare);
    }
    if(["assertions","debugging"].includes(key))field(form,"basis","Measurement basis",menu(["Z","X"]),"Z");
    if(!suiteLesson){
      const input=field(form,"input","Input (blank: all zero)",null,"");input.placeholder="e.g. +0";input.maxLength=5;
    }else{
      field(form,"criterion","What does this test compare?",[["distribution","Final measurement distribution (TVD)"],["state","Full final state (simulator only)"]],"distribution");
      field(form,"readout","Final measurement basis",menu(["Z","X"]),"Z");
      field(form,"suite","Inputs sent into both circuits (not measurement axes)",[["basis","All binary inputs (0 / 1)"],["mixed","Binary probes + phase-sensitive inputs (+, -, +i, -i)"],["custom","My input list"]],"basis");
      field(form,"words","Custom inputs, comma-separated",null,"0,1,+").placeholder="For two wires: 00,+0,0r";
    }
    const wire=field(form,"wire","Inspect wire",null,"0","number");wire.min=0;wire.max=maxQubits-1;
    if(suiteLesson)wire.parentElement.hidden=true;
    if(key==="assertions"){
      const stop=field(form,"stop","Check after gate (blank: final)",null,"","number");stop.min=0;stop.max=maxOps;
      form.append(action("Use reference cursor",()=>{stop.value=editors[0].getStep();onChange();}));
    }
    if(key==="performance"||key==="assertions"){
      const shots=field(form,"shots","Shots per side",null,"256","number");shots.min=1;shots.max=8192;shots.required=true;
    }
    const submit=el("button",lesson.run,"sp-run");submit.type="submit";form.append(submit);
    const guessing=form.querySelector(".sp-guess-pick");if(guessing)submit.before(guessing);
    method.append(el("p","Input and result strings read left to right: q0, q1, ... . Use 0, 1, +, -, r (|+i⟩), or l (|−i⟩).","sp-note"));
    function revealEvidence(){evidence.focus({preventScroll:true});evidence.scrollIntoView({block:"start",behavior:"instant"});}
    function paintGuess(){for(const b of form.querySelectorAll("[data-guess]"))b.setAttribute("aria-pressed",String(b.dataset.guess===guessed));}
    function showControls(){
      const topic=key==="assertions"?controls.method.value:key;
      const weak=asserting&&topic!=="statistical"&&controls.property.value==="wire";
      if(guide.dataset.topic!==topic||guide.dataset.weak!==String(weak)){
        const c=asserting?checks[topic]:null,[title,...steps]=c?[c.name,...c.steps]:guides[topic],list=stepList(steps);
        if(c){
          for(const btn of page.querySelectorAll("[data-check]"))btn.setAttribute("aria-pressed",String(btn.dataset.check===topic));
          page.querySelector(".sp-method-holder").replaceChildren(methodPanel(topic,weak));
          const example=page.querySelector(".sp-example"),lines=el("ol");
          for(const [verb,text] of c.steps){const li=el("li");li.append(el("strong",verb+". "),text);lines.append(li);}
          example.replaceChildren(el("h4",(weak?"Full-state example (loading resets the condition): ":"Example for the "+c.name.toLowerCase()+": ")+c.example),el("p",c.question+" "+c.why),lines);
          page.querySelector('[data-case-action="fault"]').textContent="Load the example: "+c.example;
          page.querySelector('[data-case-action="miss"]').hidden=topic!=="statistical";
          guide.replaceChildren();guide.hidden=true;
        }else guide.replaceChildren(el("h4",title),list);
        guide.dataset.topic=topic;guide.dataset.weak=String(weak);
      }
      if(key==="assertions"){
        const statistical=controls.method.value==="statistical";controls.basis.parentElement.hidden=!statistical;controls.property.parentElement.hidden=statistical;
        controls.scope.parentElement.hidden=!statistical;
        refreshRules();
      }
      if(suiteLesson){controls.words.parentElement.hidden=controls.suite.value!=="custom";controls.readout.parentElement.hidden=controls.criterion.value==="state";}
    }
    function refreshRules(){
      if(!asserting||!controls.method||!controls.shots)return;
      const holder=page.querySelector(".sp-rules-holder");if(!holder)return;
      const programs=editors.length===2?current():record.programs;
      holder.replaceChildren(methodRules(controls.method.value,{n:programs[0].n,shots:Number(controls.shots.value),joint:controls.scope.value==="register",property:controls.property.value}));
    }
    function whole(text){
      const n=Number(text);
      return text.trim()&&Number.isInteger(n)&&n>=0?n:null;
    }
    function numeric(input){
      const n=whole(input.value);
      if(n===null)throw Error("Enter a nonnegative whole number for "+input.name+".");
      return n;
    }
    const suiteBasis=()=>controls.criterion.value==="state"?"Z":controls.readout.value;
    function currentSettings(programs){
      const n=programs[0].n,value=name=>controls[name]?.value??"";
      return {n,input:value("input").trim(),wire:whole(value("wire"))??0,shots:whole(value("shots")),basis:suiteLesson?suiteBasis():(value("basis")||"Z"),criterion:value("criterion"),
        method:value("method"),scope:value("scope"),property:value("property"),stop:whole(value("stop")),
        steps:Math.max(...programs.map(p=>p.ops.length)),words:suiteLesson?suiteWords(value("suite"),n,value("words")):[]};
    }
    function snapshotNotes(){
      const programs=current(),step=out.querySelector('.sp-nav input[aria-label="Gate"]')?.valueAsNumber;
      return experimentNotes(key,programs,currentSettings(programs),lastResult,status.textContent,step);
    }
    // The code and the notes share the same result and invalidation path.
    function refreshCode(result){
      lastResult=result;
      const s=currentSettings(editors.length===2?current():record.programs);
      code.show(checkCode(key,s,result),!!result,result);
    }
    function run(){
      guard(()=>{
        const [a,b]=current(), w=suiteLesson?0:numeric(wire),input=controls.input?.value.trim()||"";
        pair(a,b);out.replaceChildren();
        if(key==="assertions"){
          const settings={input,wire:w,shots:numeric(controls.shots),basis:controls.basis.value,stop:controls.stop.value===""?undefined:numeric(controls.stop)};
          const r=checkPrograms(a,b,{...settings,method:controls.method.value,property:controls.property.value,scope:controls.scope.value});
          const predicted=guessed;guessed="";paintGuess();
          guide.dataset.live="true";guide.hidden=false;guide.replaceChildren(el("h4","Your check, step by step"),stepList(runSteps(r)));assertionView(out,r,predicted);
          const rows=compareChecks(a,b,settings),own=r.method!=="statistical"&&r.property!=="target"?null:rows.find(x=>x.method===r.method&&(r.method!=="statistical"||x.scope===r.scope));
          assertionDetails(out,r);refreshCode(r);
          const table=comparisonTable(rows,own,settings.shots);table.open=true;comparisonResults.replaceChildren(table);
        }else if(key==="debugging"){
      const basis=controls.basis.value,r=tracePrograms(a,b,{input,wire:w,basis});debugView(out,r,a,b,w,basis,index=>guard(()=>{
        const before=copyProgram(b);paired.replaceCandidate(repairGate(a,b,index));run();
        const note=el("div",undefined,"sp-diagnosis");note.dataset.debugRepairResult="";
        note.append(el("p","Replaced only candidate gate "+(index+1)+". The new trace below shows whether this input now matches or another mismatch remains."),action("Undo this correction and retrace",()=>guard(()=>{paired.replaceCandidate(before);run();})));out.prepend(note);
      }));refreshCode(r);
        }else if(suiteLesson){
          if(mutating&&a.ops.length===b.ops.length&&a.ops.every((op,i)=>{
            const other=b.ops[i];
            return op.g===other.g&&op.a===other.a&&op.q.join()===other.q.join();
          })){
            refreshCode();
            status.textContent="No mutation yet: the candidate equals the reference. "+(a.ops.length?"":"Add a gate to both circuits first. ")+"Replace a candidate gate or change its angle, then test.";
            return;
          }
          const words=suiteWords(controls.suite.value,a.n,controls.words.value);
          if(words.some(v=>!v))throw Error("Enter a nonempty word for every custom input.");
          const basis=suiteBasis(),criterion=controls.criterion.value;
          const rows=testPrograms(a,b,words,{wire:w,basis});testsView(out,rows,{basis,criterion,mutation:mutating});refreshCode(rows);
        }else{const r=measurePrograms(a,b,{input,wire:w,shots:numeric(controls.shots)});performanceView(out,r);refreshCode(r);}
        status.textContent="Current run · "+plural(a.n,"data wire")+" · reference "+plural(a.ops.length,"gate")+" / candidate "+plural(b.ops.length,"gate")+".";
      });
    }
    form.onsubmit=e=>{e.preventDefault();run();if(asserting)revealEvidence();};form.oninput=form.onchange=tools.onchange=onChange;
    let observer,fidelityWorkshop;
    function destroy(){
      if(disposed)return;disposed=true;observer?.disconnect();fidelityWorkshop?.destroy();paired?.destroy();pads.delete(root);
    }
    try{
      paired=CircuitWorkbench.mountPair(hosts,{programs:record.programs.map(copyProgram),titles:["Reference circuit","Candidate circuit"],maxQubits,maxOps,onChange:save});
      editors=paired.editors;
    }catch(err){destroy();throw err;}
    pads.set(root,{destroy,evidence:mutating||asserting||key==="debugging"?snapshotNotes:null});
    if(typeof MutationObserver!=="undefined"){
      observer=new MutationObserver(()=>{if(page.parentElement!==root)destroy();});observer.observe(root,{childList:true});
    }
    showControls();
    if(asserting||key==="performance")invalidate();else run();
    if(key==="performance"){
      const advanced=el("details",undefined,"fl-advanced"),main=el("div");
      advanced.append(el("summary","Advanced: benchmark two program versions and inspect their state overlap"),...page.childNodes);
      page.append(main,advanced);fidelityWorkshop=FidelityLesson.mount(main,root);
    }
  }
  return {render,evidence,roundoffBound,circuit,debug,suite,assertion,costs,workload,benchmark,
    inverse,checkPrograms,checkerWalkthrough,compareChecks,tracePrograms,repairGate,testPrograms,testVerdict,measurePrograms,fidelityReport,timeBatches,timerStep,timeText,injectChange,mutateProgram,testingPairs,workedPair,checkCode,suiteWords,scenarios,codeLabel,testMeaning,starter};
})();
if(typeof module!=="undefined" && module.exports)module.exports=SoftwarePractice;
