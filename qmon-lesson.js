"use strict";
const QMonLesson=(()=>{
  const K=typeof module!=="undefined"&&module.exports?require("./engine.js"):Ket;
  const S=typeof module!=="undefined"&&module.exports?require("./schmidt.js"):Schmidt;
  const checks=typeof module!=="undefined"&&module.exports?require("./software-practice.js"):SoftwarePractice;
  const tol=1e-9,copy=p=>({n:p.n,ops:p.ops.map(o=>({...o,q:[...o.q]}))});
  const clamp=x=>Math.max(0,Math.min(1,x));
  const purity=v=>(1+v.reduce((s,x)=>s+x*x,0))/2;
  function cone(ops,stop,q){
    const wires=new Set([q]),indices=[];
    for(let i=stop-1;i>=0;i--)if(ops[i].q.some(w=>wires.has(w))){indices.unshift(i);ops[i].q.forEach(w=>wires.add(w));}
    return {indices,wires:[...wires].sort((a,b)=>a-b)};
  }
  function pathTrace(ops,stop,wire){
    const visited=new Set(),included=new Set(),events=[];
    function visit(q,from){
      for(let i=from;i>=0;i--){
        if(!ops[i].q.includes(q))continue;
        const key=i+":"+q;if(visited.has(key))continue;visited.add(key);
        const others=ops[i].q.filter(w=>w!==q);
        events.push({source:i,wire:q,branches:others,first:!included.has(i)});included.add(i);
        others.forEach(w=>visit(w,i-1));
      }
    }
    visit(wire,stop-1);
    return {events,indices:[...included].sort((a,b)=>a-b)};
  }
  function expectedBasis(bloch){
    if(Math.abs(purity(bloch)-1)>tol)throw Error("The reference target is entangled at this checkpoint. Choose a checkpoint where this qubit is separable from every other program qubit.");
    const [x,y,z]=bloch;
    // Choose a phase convention with a large real component, avoiding division near a pole.
    const a=Math.sqrt(clamp((1+z)/2)),b=Math.sqrt(clamp((1-z)/2));
    const psi=z>=0?[a,0,x/(2*a),y/(2*a)]:[x/(2*b),-y/(2*b),b,0];
    const [ar,ai,br,bi]=psi;
    return {psi,matrix:[ar,-ai,br,-bi,-br,-bi,ar,ai]};
  }
  function applyMatrix(v,q,m){
    const out=v.slice(),bit=1<<q;
    for(let i=0;i<v.length/2;i++)if(!(i&bit)){
      const a=2*i,b=2*(i|bit),x=v[a],y=v[a+1],z=v[b],w=v[b+1];
      out[a]=m[0]*x-m[1]*y+m[2]*z-m[3]*w;out[a+1]=m[0]*y+m[1]*x+m[2]*w+m[3]*z;
      out[b]=m[4]*x-m[5]*y+m[6]*z-m[7]*w;out[b+1]=m[4]*y+m[5]*x+m[6]*w+m[7]*z;
    }return out;
  }
  // Sum both branches directly: (1 - Z) / 2 loses a rare 1 near the north pole,
  // and deriving P(0) from P(1) has the same problem near the south pole.
  function bitWeights(v,q){
    const weights=[0,0];
    for(let i=0;i<v.length/2;i++)weights[(i>>q)&1]+=v[2*i]**2+v[2*i+1]**2;
    return weights;
  }
  function measure(parts,q,label,afterRotation=false){
    const result=[];
    for(const part of parts){
      const weights=bitWeights(part.v,q);
      for(const [bit,p] of weights.entries()){
        // The inverse basis rotation can leave a machine-epsilon amplitude
        // on a cancelled branch. Never apply this cutoff to incoming Z data.
        if(p===0||afterRotation&&p<=Number.EPSILON**2)continue;
        const v=part.v.slice(),norm=Math.sqrt(p);
        for(let i=0;i<v.length/2;i++)for(let j=0;j<2;j++)v[2*i+j]=((i>>q)&1)===bit?v[2*i+j]/norm:0;
        result.push({...part,w:part.w*p,v,[label]:bit});
      }
    }
    return result;
  }
  function reset(parts,q,width){
    return measure(parts,q,"resetBit").map(part=>({...part,v:part.resetBit?K.evolve(width,[{g:"x",q:[q]}],part.v):part.v}));
  }
  // Sum branch weights in readout order 00, 01, 10, 11. Normalize before
  // computing either marginal so the displayed probabilities match sampling.
  function readDistribution(parts,first,second){
    const joint=[0,0,0,0];
    for(const s of parts)joint[2*s[first]+(s[second]??0)]+=s.w;
    const total=joint.reduce((sum,w)=>sum+w,0);
    if(!Number.isFinite(total)||total<=0)throw Error("Invalid QMon readout distribution.");
    for(let i=0;i<joint.length;i++)joint[i]/=total;
    return {joint,firstP:clamp(joint[2]+joint[3]),secondP:clamp(joint[1]+joint[3])};
  }
  function overlap(parts,expected,n){
    const d=1<<n;let sum=0;
    for(const part of parts)for(let scratch=0;scratch<part.v.length/(2*d);scratch++){
      let re=0,im=0;
      for(let i=0;i<d;i++){const j=2*(scratch*d+i),a=expected[2*i],b=expected[2*i+1],c=part.v[j],e=part.v[j+1];re+=a*c+b*e;im+=a*e-b*c;}
      sum+=part.w*(re*re+im*im);
    }return clamp(sum);
  }
  function local(parts,q){return parts.reduce((r,p)=>{const b=K.bloch(p.v,q);return r.map((x,i)=>x+p.w*b[i]);},[0,0,0]);}
  function plan(reference,candidate,{stop,wire}={}){
    for(const p of [reference,candidate]){if(!p||!Number.isInteger(p.n)||p.n<1||p.n>4||p.ops.length>64)throw Error("Use 1-4 program qubits and at most 64 gates in this single-checkpoint demonstration.");K.check(p.n,p.ops);}
    if(reference.n!==candidate.n||reference.ops.length!==candidate.ops.length||reference.ops.some((o,i)=>o.q.join()!==candidate.ops[i].q.join()))
      throw Error("Match the register widths, instruction count and operand wires. Gate types and angles may differ. This keeps the CUT replay aligned with the reference checkpoint plan.");
    if(!Number.isInteger(stop)||stop<1||stop>reference.ops.length)throw Error("Choose a checkpoint after an existing gate, numbered from 1.");
    if(!Number.isInteger(wire)||!reference.ops[stop-1].q.includes(wire))throw Error("Select a qubit acted on by the checkpoint gate.");
    const ref=K.evolve(reference.n,reference.ops.slice(0,stop)),certificate=S.split(ref,wire);
    if(!certificate.eligible)throw Error("The reference target is entangled here: its second Schmidt amplitude is nonzero ("+certificate.amplitudes[1].toExponential(5)+"). Choose a blue eligible point from the scan.");
    const bloch=K.bloch(ref,wire),basis=expectedBasis(bloch);
    const c=cone(reference.ops,stop,wire),mapping=new Map([[wire,wire]]),scratch=[];
    for(const q of c.wires)if(q!==wire){const a=reference.n+scratch.length;mapping.set(q,a);scratch.push(a);}
    return {stop,wire,n:reference.n,width:reference.n+scratch.length,ref,certificate,bloch,basis,cone:c,mapping,scratch,
      replay:c.indices.map(i=>({...candidate.ops[i],q:candidate.ops[i].q.map(q=>mapping.get(q))}))};
  }
  function simulate(reference,candidate,settings){
    const p=plan(reference,candidate,settings),incoming=K.evolve(p.n,candidate.ops.slice(0,p.stop)),whole=K.evolve(p.n,candidate.ops);
    const extended=new Float64Array(2*(1<<p.width));extended.set(incoming);
    let parts=[{w:1,v:extended}],stages=[];
    const evolve=ops=>{parts=parts.map(s=>({...s,v:K.evolve(p.width,ops,s.v)}));};
    const save=(title,explanation,ops=[],expected=incoming)=>{const b=local(parts,p.wire);stages.push({title,explanation,ops,bloch:b,purity:purity(b),fidelity:overlap(parts,expected,p.n)});};
    save("Incoming state","Run the CUT from the all-zero register up to this checkpoint. The first read samples this incoming target state.");
    parts=measure(parts,p.wire,"first");save("Read 1: measure Z","Record 0 or 1 on the original monitored wire. The state shown averages over the recorded branches; it is not a single selected shot.");
    parts=reset(parts,p.wire,p.width);save("Reset the target","Reset only the measured target to 0. Do not reset or reprepare the other original program wires.");
    evolve(p.replay);save("Replay 1: rebuild from the CUT","Replay the candidate's causal-cone gates and angles. Non-target cone wires use fresh ancillas; they do not reuse the original program wires.",p.replay);
    const reconstructed=local(parts,p.wire);
    parts=parts.map(s=>({...s,v:applyMatrix(s.v,p.wire,p.basis.matrix)}));save("Rotate to the expected-state basis","Apply Uq dagger, derived from the reference target state. A matching target becomes 0. This unitary is not a replacement preparation.");
    parts=measure(parts,p.wire,"second",true);save("Read 2: measure Z after the rotation","Record the second bit. A 1 rejects the expected one-qubit pure state in this ideal model. This read tests the state after replay 1, not necessarily the incoming state.");
    const reads=readDistribution(parts,"first","second");
    for(const q of [p.wire,...p.scratch])parts=reset(parts,q,p.width);
    save("Reset target and replay ancillas","All replay ancillas are reset before reuse. The original non-target program wires are still left alone.");
    evolve(p.replay);save("Replay 2: rebuild again","Use exactly the same CUT cone and wire mapping. Only now is the program ready to continue.",p.replay);
    const restored=overlap(parts,incoming,p.n);
    evolve(candidate.ops.slice(p.stop));save("Continue the original program","Execute the remaining candidate gates on the original program wires. The replay ancillas are not used by the tail.",candidate.ops.slice(p.stop),whole);
    const [zero,one]=bitWeights(p.ref,p.wire),total=zero+one;
    return {plan:p,stages,...reads,expectedFirst:one/total,expectedZero:zero/total,reconstructed,
      candidateCertificate:S.split(incoming,p.wire),candidatePurity:purity(K.bloch(incoming,p.wire)),restored,finalFidelity:overlap(parts,whole,p.n)};
  }
  function instrument(reference,candidate,settings){
    const p=plan(reference,candidate,settings),events=[];
    const add=(kind,phase,q,extra={})=>events.push({kind,phase,q:[...q],...extra});
    const gate=(op,phase,source)=>add("gate",phase,op.q,{op:{...op,q:[...op.q]},source});
    candidate.ops.slice(0,p.stop).forEach((op,i)=>gate(op,0,i));
    add("measure",1,[p.wire],{bit:0});add("reset",2,[p.wire]);
    p.replay.forEach((op,i)=>gate(op,3,p.cone.indices[i]));
    add("basis",4,[p.wire]);add("measure",5,[p.wire],{bit:1});
    [p.wire,...p.scratch].forEach(q=>add("reset",6,[q]));
    p.replay.forEach((op,i)=>gate(op,7,p.cone.indices[i]));
    candidate.ops.slice(p.stop).forEach((op,i)=>gate(op,8,p.stop+i));
    let parts=[{w:1,v:K.evolve(p.width,[])}];
    const frames=[],reads=[null,null];
    const save=()=>{const b=local(parts,p.wire);frames.push({bloch:b,purity:purity(b),reads:[...reads]});};
    save();
    for(const e of events){
      if(e.kind==="gate")parts=parts.map(s=>({...s,v:K.evolve(p.width,[e.op],s.v)}));
      else if(e.kind==="basis")parts=parts.map(s=>({...s,v:applyMatrix(s.v,p.wire,p.basis.matrix)}));
      else if(e.kind==="measure"){
        parts=measure(parts,p.wire,"ec"+e.bit,e.bit===1);
        const {firstP,secondP}=readDistribution(parts,"ec0","ec1");
        reads[0]=firstP;
        if(e.bit===1)reads[1]=secondP;
      }
      else parts=reset(parts,e.q[0],p.width);
      save();
    }
    return {plan:p,events,frames};
  }
  function binomialLogPValue(count,shots,p){
    if(p<=0)return count===0?0:-Infinity;
    if(p>=1)return count===shots?0:-Infinity;
    if(p>.5)return binomialLogPValue(shots-count,shots,1-p);
    const logs=[shots*Math.log1p(-p)],ratio=Math.log(p)-Math.log1p(-p);
    for(let k=0;k<shots;k++)logs.push(logs[k]+Math.log((shots-k)/(k+1))+ratio);
    // The observed mass is the largest included in the two-sided test (up to ties).
    // Scale by it before summing so even an unrepresentably small tail contributes at least 1.
    const observed=logs[count],limit=observed+1e-7;
    if(logs.every(v=>v<=limit))return 0; // The two-sided test includes every count.
    let scaled=0;
    for(const v of logs)if(v<=limit)scaled+=Math.exp(v-observed);
    return Math.min(0,observed+Math.log(scaled));
  }
  function binomialPValue(count,shots,p){
    return Math.exp(binomialLogPValue(count,shots,p));
  }
  const alpha=.05,logAlpha=Math.log(alpha);
  function fmt(x){
    const rounded=Number(x.toPrecision(7));
    return String(rounded===alpha||rounded===1&&x<1?x:rounded);
  }
  // A fidelity deficit is a probability, not a gate-amplitude error bound.
  function formatRetention(x,noise){
    if(x>=1)return "1";
    if(1-x<=2*Number.EPSILON&&noise!==0)return "1";
    // Gate roundoff alone can leave this much below an exact 1, and a real loss this small looks the same.
    return 1-x<=1e-13?"≈1":fmt(x);
  }
  // Display only: never round incoming probabilities before sampling or testing.
  function displayBound(reference,candidate,stop,tail=false){
    return checks.roundoffBound([...reference.ops.slice(0,stop),...(tail?candidate.ops:candidate.ops.slice(0,stop))]);
  }
  function formatLogPValue(logP){
    if(logP===-Infinity)return "0";
    if(logP===logAlpha)return String(alpha);
    if(logP>=Math.log(1e-6))return fmt(Math.exp(logP));
    const exponent=Math.floor(logP/Math.LN10);
    const mantissa=Number(Math.exp(logP-exponent*Math.LN10).toPrecision(7));
    return mantissa===10?"1e"+(exponent+1):mantissa+"e"+exponent;
  }
  function sample(report,shots,rng=Math.random){
    if(!Number.isInteger(shots)||shots<1||shots>8192)throw Error("Use 1-8192 whole shots.");
    const counts=[0,0,0,0],last=report.joint.findLastIndex(p=>p>0);
    for(let s=0;s<shots;s++){let x=rng(),i=0;while(i<last&&x>=report.joint[i])x-=report.joint[i++];counts[i]++;}
    const first=counts[2]+counts[3],second=counts[1]+counts[3];
    const logPValue=report.expectedZero<.5?binomialLogPValue(shots-first,shots,report.expectedZero):
      binomialLogPValue(first,shots,report.expectedFirst);
    return {shots,counts,first,second,pvalue:Math.exp(logPValue),logPValue,firstFlag:logPValue<logAlpha,secondFlag:second>0};
  }
  function compareAssertions(reference,candidate,settings,shots,random=Math.random){
    return ["statistical","projection","ancilla"].map(method=>({
      ...checks.checkPrograms(reference,candidate,
        {...settings,input:"",method,property:"target",scope:method==="statistical"?"wire":"register",basis:"Z",shots},random),
      // checkPrograms.scope describes statistical readout only, not the projector's scope.
      comparisonScope:method==="statistical"?"local-Z":"whole-register"
    }));
  }
  const examples={
    tracing:{label:"Trace a SWAP checkpoint",n:3,reference:[{g:"x",q:[0]},{g:"cx",q:[0,1]},{g:"h",q:[2]},{g:"h",q:[0]},{g:"swap",q:[1,2]},{g:"h",q:[1]},{g:"h",q:[2]}],candidate:[{g:"x",q:[0]},{g:"cx",q:[0,1]},{g:"h",q:[2]},{g:"h",q:[0]},{g:"swap",q:[1,2]},{g:"h",q:[1]},{g:"h",q:[2]}],stop:5,wire:1},
    phase:{label:"Phase error: Z counts miss it",n:1,reference:[{g:"h",q:[0]},{g:"rz",q:[0],a:0},{g:"h",q:[0]}],candidate:[{g:"h",q:[0]},{g:"rz",q:[0],a:Math.PI},{g:"h",q:[0]}],stop:2,wire:0},
    amplitude:{label:"Wrong rotation angle",n:1,reference:[{g:"ry",q:[0],a:.7},{g:"h",q:[0]}],candidate:[{g:"ry",q:[0],a:1.7},{g:"h",q:[0]}],stop:1,wire:0},
    replay:{label:"Replay with an ancilla",n:2,reference:[{g:"ry",q:[0],a:.9},{g:"cx",q:[0,1]},{g:"cx",q:[0,1]},{g:"h",q:[0]}],candidate:[{g:"ry",q:[0],a:.9},{g:"cx",q:[0,1]},{g:"cx",q:[0,1]},{g:"h",q:[0]}],stop:3,wire:0},
    unsafe:{label:"Fault creates entanglement",n:2,reference:[{g:"ry",q:[0],a:.9},{g:"cx",q:[0,1]},{g:"cx",q:[0,1]},{g:"h",q:[0]}],candidate:[{g:"ry",q:[0],a:.9},{g:"cx",q:[0,1]},{g:"cz",q:[0,1]},{g:"h",q:[0]}],stop:3,wire:0}
  };
  const memory=new WeakMap();
  function render(root){
    const first=examples.tracing,record=memory.get(root)||{programs:[{n:first.n,ops:first.reference},{n:first.n,ops:first.candidate}],stop:first.stop,wire:first.wire,shots:256};memory.set(root,record);
    const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
    const button=(label,fn)=>{const b=el("button",label);b.type="button";b.onclick=fn;return b;};
    const math=tex=>{const e=el("div",null,"qm-equation");e.append(QuantumMath.tex(tex,tex,true));return e;};
    const table=(heads,rows)=>{const box=el("div",null,"practice-table"),t=el("table"),head=el("tr"),body=el("tbody");heads.forEach(x=>head.append(el("th",x)));const th=el("thead");th.append(head);rows.forEach(row=>{const tr=el("tr");row.forEach(x=>tr.append(el("td",x)));body.append(tr);});t.append(th,body);box.append(t);return box;};
    const page=el("article",null,"sp-lab qm-read-lesson");page.dataset.qmonLesson="";root.replaceChildren(page);
    const section=(n,title)=>{const s=el("section",null,"sp-section");s.append(el("p",n,"sp-kicker"),el("h2",title));page.append(s);return s;};
    const intro=section("QMon / The idea","Find a safe place to read, then rebuild and continue");
    intro.append(el("p","A wrong gate can change an intermediate state before the final measurement reveals it. QMon inserts two reads at a selected checkpoint to inspect the target qubit. Measurement may disturb it, so each read is followed by reset and reconstruction from the circuit under test (CUT)."),
      el("p","First scan the REFERENCE circuit for every eligible gate-qubit point. Then select one point, trace its preparation, and insert the monitor into the candidate (CUT). All original and helper wires start at 0."));
    const workflow=el("ol",null,"qmon-workflow");
    ["Schmidt scan: find qubits separable from the rest.","Path trace: mark the earlier gates needed for reconstruction.","Instrument: add extra read bits, resets, helpers and replay gates.","Run: sample both read records and check whether the candidate was preserved."].forEach(x=>workflow.append(el("li",x)));intro.append(workflow);
    const build=section("01 / Design","Build the reference and the candidate"),presets=el("div",null,"sp-actions"),twins=el("div",null,"sp-builders"),hosts=[el("div"),el("div")];twins.append(...hosts);build.append(presets,twins);
    build.append(el("p","The left Reference feeds the live Schmidt scan and backward path below. The right Candidate (CUT) supplies every original and replayed gate, including its own angles. Add or remove gates in either circuit to update both. Replace a candidate gate with one using the same number of wires, or change its angle, without changing the reference. Reference edits restart the scan and clear the old checkpoint. After Reconstruct candidate, candidate-only edits automatically refresh a still-valid reconstruction and clear old shot results."));
    build.append(el("p","Export QASM saves the current Candidate with final measurements only. The monitor's intermediate reads, resets and replays are not part of that file."));
    const selection=section("02 / Schmidt scan","Find all eligible monitoring points"),scanBox=el("div"),actions=el("div",null,"sp-actions qmon-reconstruct-actions"),replay=button("Reconstruct candidate",()=>showReplay()),selectionStatus=el("p",null,"sp-status");
    const copyCandidate=()=>pair.copyReference();
    const repair=button("Copy reference into candidate",copyCandidate);repair.hidden=true;
    selectionStatus.id="qmon-reconstruct-status";selectionStatus.setAttribute("role","status");replay.setAttribute("aria-describedby",selectionStatus.id);
    replay.dataset.qmonReplay="";replay.disabled=true;replay.className="sp-run";actions.append(replay,repair,selectionStatus);selection.append(scanBox);
    const setup=section("03 / Reconstruct","Candidate (CUT) with QMon inserted"),planBox=el("div"),diagramBox=el("div");setup.hidden=true;setup.tabIndex=-1;
    const explanation=el("details",null,"qmon-details"),cards=el("div",null,"sp-state-pair");explanation.append(el("summary","Reconstruction, wire mapping and decision rules"),cards);
    const descriptions=[
      ["Read 1: computational basis","Measure the incoming target in Z. Compare its observed fraction of 1s with the reference probability. An incorrect rotation can change this fraction; a pure phase change can leave it unchanged.",String.raw`p_1(1)=\langle1|\rho_{\rm in}|1\rangle`],
      ["Read 2: expected-state basis","After replay 1, apply Uq dagger and measure Z. Uq prepares the expected reference state from 0, so its inverse sends a matching state back to 0. This basis depends on the expected state: it is not always X.",String.raw`U_q|0\rangle=|\psi_q\rangle,\quad p_2(1)=1-\langle\psi_q|\rho_{\rm replay}|\psi_q\rangle`]
    ];for(const [title,text,tex] of descriptions){const c=el("section");c.append(el("h3",title),el("p",text),math(tex));cards.append(c);}
    explanation.append(el("h3","What makes reconstruction safe?"),el("p","The reference passed the Schmidt test at this point. Matched replay uses the CUT's own gates, angles, operand roles and order. It runs on the original target plus fresh helper qubits, not on the other original wires."),planBox);
    setup.append(
      el("p","A faulty candidate can violate separability even if the reference checkpoint is valid. The experiment below allows this and reports the resulting disturbance. Reset and replay do not promise to preserve an entangled candidate. Repreparing a known circuit is not copying an unknown quantum state. The recorded read bits do not control later original program gates.","ml-caution"),
      diagramBox);
    const result=section("04 / Execute","Execute shots and compare all four methods"),form=el("form",null,"sp-form"),fields={};result.hidden=true;
    explanation.append(el("h3","How we decide from finite shots"),el("p","Read 1 uses a two-sided exact binomial test against the reference probability, with per-read significance 0.05; a deterministic reference flags any contrary bit. Read 2 flags any 1 because the ideal reference probability is exactly zero. No 1s in a finite sample is not proof of equality. Noise would require a calibrated decision rule; this demonstration is noise-free."));result.append(form);
    for(const [name,label,val] of [["shots","Shots per method",record.shots]]){const l=el("label"),c=el("input");c.type="number";c.name=name;c.value=val;c.step=1;c.min=1;c.required=true;c.max=8192;l.append(el("span",label),c);form.append(l);fields[name]=c;}
    const run=el("button","Execute shots: QMon + assertions","sp-run");run.type="submit";run.dataset.qmonExecute="";run.disabled=true;form.append(run);
    const status=el("p",null,"sp-status"),out=el("div");status.setAttribute("role","status");result.append(status,out);
    const continuation=el("div",null,"qmon-continuation");continuation.hidden=true;continuation.append(setup,result,explanation);
    const refs=section("05 / Implementation reference","Where this procedure comes from");
    refs.append(el("p","This teaching implementation scans every gate operand, then expands one selected monitor. It does not implement grouped monitors, resource-budget scheduling, noise experiments or published benchmarks."));
    for(const [label,url] of [["QMon paper: Mid-Circuit Measurement and Reset","https://arxiv.org/abs/2512.13422"],["Checkpoint selection: re-test after each gate (no permanent lock)","https://github.com/mooselab/quantum_monitoring/blob/main/src/fast_analysis.py"],["Direct singular-value separability test","https://github.com/mooselab/quantum_monitoring/blob/main/src/circuits_selection.py"],["Two-read checkpoint implementation","https://github.com/mooselab/quantum_monitoring/blob/main/src/rq3_two_read_checkpoint.py"]]){const a=el("a",label);a.href=url;a.target="_blank";a.rel="noopener noreferrer";const p=el("p");p.append(a);refs.append(p);}
    let pair,disposed=false,planReady=false,scanner,selectedRow=null,summary="";
    const read=()=>({stop:record.stop,wire:record.wire});
    const get=()=>pair?pair.get():record.programs.map(copy);
    function validateShots(){
      summary="";
      out.replaceChildren(el("p","No result for these settings. Run the experiment above."));
      if(!planReady)return;
      const shots=Number(fields.shots.value);
      run.disabled=!fields.shots.value.trim()||!Number.isInteger(shots)||shots<1||shots>8192;
      if(!run.disabled)record.shots=shots;
      status.textContent=run.disabled?"Use 1-8192 whole shots.":"Ready. Editing either circuit invalidates earlier results.";
    }
    function invalidate(){
      summary="";
      planReady=false;run.disabled=true;continuation.hidden=setup.hidden=result.hidden=true;out.replaceChildren();planBox.replaceChildren();diagramBox.replaceChildren();
    }
    function select(row){
      const stale=planReady;selectedRow=row;invalidate();replay.disabled=true;repair.hidden=true;
      selectionStatus.textContent="Select an eligible checkpoint in the reference circuit to reconstruct Candidate (CUT).";
      if(!row){record.stop=record.wire=NaN;return;}
      record.stop=row.stop;record.wire=row.wire;
      if(!row.eligible){selectionStatus.textContent="Not eligible: the reference target is entangled. No monitor is inserted. Select a blue eligible point.";return;}
      try{const [a,b]=get();plan(a,b,read());replay.disabled=false;selectionStatus.textContent=(stale?"Previous reconstruction and results cleared. ":"")+"Ready to reconstruct Candidate (CUT) at G"+row.stop+", q"+row.wire+" using its own gates and angles.";}
      catch(e){selectionStatus.textContent="Cannot reconstruct Candidate: "+e.message+" Edit the candidate to match, or copy the reference into it (replaces candidate edits).";repair.hidden=false;}
    }
    function showReplay({automatic=false}={}){
      if(replay.disabled||!selectedRow?.eligible)return;invalidate();
      try{
        const [a,b]=get(),p=plan(a,b,read());
        record.stop=p.stop;record.wire=p.wire;
        planBox.append(el("p","Selected: after G"+p.stop+" on q"+p.wire+". The reference target passes the separability check. The candidate is checked separately when run."),
          table(["Original cone wire","Replay wire","Role"],[...p.mapping].map(([q,a])=>["q"+q,"q"+a,q===p.wire?"Original monitored target":"Fresh replay ancilla"])),
          el("p","Replay source gates (1-based): "+p.cone.indices.map(i=>i+1).join(", ")+". Additional ancillas: "+p.scratch.length+". Both replays use the candidate's gates at these indices."));
        QMonDiagram.complete(diagramBox,a,b,read());
        continuation.hidden=setup.hidden=result.hidden=false;planReady=true;validateShots();
        selectionStatus.textContent=automatic?"Reconstruction updated from the current Candidate (CUT). Reference checkpoint and path unchanged; previous shot results cleared. Execute fresh shots below.":"Candidate reconstructed. Execute shots below the circuit to evaluate all four methods.";
        if(!automatic){setup.focus({preventScroll:true});setup.scrollIntoView({behavior:"smooth",block:"start"});}
      }catch(e){select(selectedRow);selectionStatus.textContent="Cannot reconstruct Candidate: "+e.message;}
    }
    function scan(){
      scanner?.destroy();scanner=SchmidtView.scanner(scanBox,get()[0],{onSelect:select,actions,continuation});
    }
    const phaseHint=el("p","At G2 q0, after RZ, the two states have the same Z probabilities. Read 2 checks the phase difference that read 1 misses. At G3 the final H turns the phase error into a bit flip, so Z counts catch it there.","sp-note");
    phaseHint.hidden=true;
    pair=CircuitWorkbench.mountPair(hosts,{programs:record.programs,titles:["Reference (expected)","Candidate (CUT)"],maxQubits:4,maxOps:64,onChange:(programs,change)=>{
      phaseHint.hidden=true;
      record.programs=programs.map(copy);
      // Reloading a preset starts a fresh scan even if only the candidate differed.
      if(change.referenceChanged||change.kind==="load"){
        scan();selectionStatus.textContent=(change.kind==="load"?"Both circuits replaced":"Reference changed")+": live scan updated; previous checkpoint, reconstruction and results cleared. Scan and select an eligible reference point, then Reconstruct candidate.";
      }else{
        // Preserve the user's explicit Replay choice, but never reuse its old circuit or evidence.
        const refresh=planReady;select(selectedRow);
        if(refresh&&!replay.disabled)showReplay({automatic:true});
      }
    }});
    presets.append(button("Copy reference into candidate",copyCandidate),button("Path trace",()=>{
      if(selectedRow?.eligible&&!replay.disabled){
        const point=scanBox.querySelector('[data-schmidt-checkpoint][aria-pressed="true"]');
        (point||selection).scrollIntoView({behavior:"smooth",block:"center",inline:"nearest"});
        return;
      }
      if(selectedRow&&!selectedRow.eligible)selectionStatus.textContent="Nothing to trace at G"+selectedRow.stop+" q"+selectedRow.wire+": the reference target is entangled there. Select a blue eligible point.";
      selection.scrollIntoView({behavior:"smooth",block:"start"});
    }));
    const loadExample=e=>{
      pair.set([{n:e.n,ops:e.reference},{n:e.n,ops:e.candidate}].map(copy));
      if(e===examples.phase){
        scanner.select(e.stop,e.wire);
        phaseHint.hidden=false;
        selectionStatus.textContent="Example loaded at G2 q0 (after RZ, before the final H). Reconstruct candidate, then Execute shots: QMon + assertions.";
      }
    };
    const restore=button("Restore default circuit",()=>loadExample(first));
    const restoreNote=el("small",'Restore replaces both circuits with "'+first.label+'".');
    restoreNote.id="qmon-restore-note";restore.setAttribute("aria-describedby",restoreNote.id);
    presets.append(restore,restoreNote);
    const examplesBox=el("details"),exampleButtons=el("div",null,"sp-actions");examplesBox.append(el("summary","Optional examples (replace both circuits)"),exampleButtons);build.append(examplesBox,phaseHint);
    for(const e of Object.values(examples).filter(e=>e!==first))exampleButtons.append(button(e.label,()=>loadExample(e)));
    // Shot edits must not rebuild earlier diagrams: their reflow can swallow the Run click on blur.
    form.oninput=form.onchange=validateShots;
    form.onsubmit=e=>{
      e.preventDefault();try{
        if(!planReady)throw Error("Select an eligible checkpoint and click Reconstruct candidate first.");
        const [a,b]=get(),r=simulate(a,b,read()),s=sample(r,Number(fields.shots.value));out.replaceChildren();
        const pValueText=formatLogPValue(s.logPValue);
        const bound=displayBound(a,b,r.plan.stop),wholeBound=displayBound(a,b,r.plan.stop,true),secondP=!s.second&&r.secondP<=bound**2?0:r.secondP;
        const settled=(x,noise=wholeBound)=>Math.abs(x)<=noise?"0":formatRetention(x,noise);
        const referenceP=r.expectedFirst===1&&r.expectedZero>0?"1 - "+fmt(r.expectedZero):fmt(r.expectedFirst);
        const details=el("details",null,"qmon-details");details.dataset.qmonResultDetails="";details.append(el("summary","Read counts, replay walkthrough and method details"));
        details.append(el("p","Each of the "+s.shots+" shots runs: original prefix, read 1, reset, replay 1, basis rotation, read 2, reset target and ancillas, replay 2, original tail. These are not independent Z/X experiments."),
          table(["Read","Reference P(1)","Candidate exact P(1)","Observed ones / shots","Decision"],[
            ["1: incoming Z",referenceP,fmt(r.firstP),s.first+" / "+s.shots,s.firstFlag?"FLAG: binomial p-value < 0.05":"Not flagged by read 1"],
            ["2: expected-state basis",0,fmt(secondP),s.second+" / "+s.shots,s.secondFlag?"FLAG: at least one 1":"Not flagged by read 2"]]),
          el("p","Read 1 exact two-sided binomial p-value = "+pValueText+". Read 2 no-failure bound after "+s.shots+" clean shots: failure probability <= "+fmt(1-Math.pow(.05,1/s.shots))+" at one-sided 95% confidence (only applicable when no failure is observed)."),
          table(["Read 1, read 2","Exact joint probability","Count","Frequency"],r.joint.map((p,i)=>[Math.floor(i/2)+", "+i%2,fmt(!s.counts[i]&&p<=bound**2?0:p),s.counts[i],fmt(s.counts[i]/s.shots)])));
        if(r.joint.some(p=>p>0&&p<=Math.max(bound,64*Number.EPSILON)**2)){
          const rule=bound===0
            ?"Here we keep small probabilities because a nearly special angle, a large angle or the combination of several rotations can make a rare outcome real."
            :"Here we display unobserved joint probabilities at or below "+fmt(bound**2)+" as zero.";
          details.append(el("p","A very small joint probability can come from floating-point roundoff, for example when two paths should cancel exactly. "+rule+" Read 1 keeps the incoming Z probabilities. Sampling uses the original probabilities.","sp-note"));
        }
        const preservation=el("div",null,"sp-diagnosis");preservation.dataset.qmonPreservation="";
        preservation.append(el("h3","Did monitoring change the program?"),el("p","Candidate target purity before reading: "+settled(r.candidatePurity)+". Full original-register fidelity after replay 2, compared with the unmonitored candidate checkpoint: "+settled(r.restored)+". After the remaining program: "+settled(r.finalFidelity)+"."),
          el("p",r.candidateCertificate.eligible?"The candidate target is numerically separable here. The reported fidelity measures reconstruction in this simulation; exact separability and matched replay are the ideal preservation conditions. A detected bug remains a bug: replay rebuilds the candidate, not the reference.":"The candidate target is entangled. The reference plan was valid, but the faulty candidate violates the preservation condition. Measurement destroys correlations; resetting and replaying only the target cannot restore those correlations with the original partners."));out.append(preservation);
        const buttons=el("div",null,"sp-actions"),stage=el("div",null,"sp-diagnosis");details.append(el("h3","Step through the two reads and replays"),buttons,stage);
        const show=i=>{
          const t=r.stages[i],noise=i===8?wholeBound:bound;
          stage.replaceChildren(el("h4",(i+1)+". "+t.title),el("p",t.explanation),
            el("p","Monitored q"+r.plan.wire+" ensemble Bloch vector: ("+t.bloch.map(x=>settled(x,noise)).join(", ")+"); "+("local purity = "+settled(t.purity,noise)).replace("= ≈","≈ ")+". This averages over measurement records, not a single collapsed shot."));
          if(i===4){const m=r.plan.basis.matrix;stage.append(math(String.raw`U_q^\dagger=\begin{pmatrix}`+[0,4].map(row=>[0,2].map(col=>QuantumMath.toLatex(QuantumMath.scalar(K.format.complex(m[row+col],m[row+col+1])))).join(" & ")).join(String.raw`\\`)+String.raw`\end{pmatrix}`));}
          if(t.ops.length){const board=el("div",null,"qmon-replay-board board");board.setAttribute("aria-label",t.title);stage.append(board);CircuitEditor.mount({root:board,palette:null,n:r.plan.width,ops:t.ops,step:t.ops.length,edit:false,onStep:()=>{}});}
          else if(i===1||i===5){const dial=el("div",null,"qm-read-dial");dial.innerHTML='<svg viewBox="0 0 64 48" role="img" aria-label="Z measurement"><path d="M8 38a24 24 0 0 1 48 0M32 38l16-23" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="32" cy="38" r="3" fill="currentColor"/></svg>';stage.append(dial,el("p","Measure the original target q"+r.plan.wire+" in Z and store this read's bit."));}
          for(const [j,b] of [...buttons.children].entries())b.setAttribute("aria-pressed",String(i===j));
        };
        r.stages.forEach((t,i)=>buttons.append(button((i+1)+". "+t.title,()=>show(i))));show(0);
        const checks=compareAssertions(a,b,read(),s.shots),compare=el("section",null,"qmon-comparison");compare.dataset.qmonComparison="";
        compare.append(el("h3","QMon and assertions at the same checkpoint"),el("p","Same reference and Candidate (CUT), after G"+r.plan.stop+" on q"+r.plan.wire+", with "+s.shots+" fresh candidate executions per method. No flag in finite shots is not proof of correctness."));
        const names={statistical:"Statistical assertion",projection:"Projection assertion",ancilla:"Ancilla assertion"};
        const comparisonRows=[
          ["QMon","Local QMon: q"+r.plan.wire+", two reads",s.first+" / "+s.shots+" ones in read 1 (p-value="+pValueText+"); "+s.second+" / "+s.shots+" failures in read 2",s.firstFlag||s.secondFlag?"Flagged":"Not flagged"],
          ...checks.map(c=>[names[c.method],c.comparisonScope==="local-Z"?"Local Z distribution: q"+c.wire:"Whole register",c.counts[1]+" / "+s.shots+(c.method==="statistical"?" ones":" failures"),c.flagged?"Flagged":"Not flagged"])
        ];
        compare.append(table(["Method","Check scope","Observed result","Decision this run"],comparisonRows));
        const assertionP=checks[0].rates[0];
        // Check the opposite branch directly: near 1, expectedFirst itself can round to 1.
        const cutoffApplied=(assertionP===0&&r.expectedFirst>0)||(assertionP===1&&r.expectedZero>0);
        const precisionNote=cutoffApplied?"Read 1 uses the unrounded reference P(1) = "+referenceP+". The statistical assertion uses P(1) = "+assertionP+" because it rounds probabilities within 1e-14 of 0 or 1 to that endpoint. This numerical cutoff is separate from the shot tolerance.":"";
        if(cutoffApplied){
          const note=el("p",precisionNote,"sp-note");note.dataset.qmonPrecision="";compare.append(note);
        }
        details.append(el("h3","Separate executions, scopes and costs"),el("p","All methods use all-zero input. Assertions run separately from the unchecked candidate checkpoint: they do not reuse QMon's measurement records or its disturbed output. QMon reads q"+r.plan.wire+" twice in one instrumented execution; projection and ancilla assertions check the full reference pure state. Their scopes and costs are different."),
          el("p","Statistical assertion reference P(1) = "+fmt(assertionP)+(cutoffApplied?" after rounding (before cutoff: "+referenceP+")":"")+"; tolerance = "+fmt(checks[0].radius)+"."),
          table(["Method","Inserted unitary gates / extra qubits","Candidate fidelity (outcomes forgotten)"],[
            ["QMon",(2*r.plan.replay.length+1)+" / "+r.plan.scratch.length+" (also 2 reads and "+(r.plan.scratch.length+2)+" resets)",settled(r.restored)+" after replay 2"],
            ...checks.map(c=>[names[c.method],c.gates.length+" / "+(c.width-c.n),settled(c.retained)+" after readout (basis restored)"])
          ]),el("p","Fidelity compares the full candidate register with itself before monitoring, averaging over outcomes; it does not mean the candidate is correct or guarantee preservation on each shot. For projection, the fidelity shown assumes restoring the data basis after measurement; continuing the circuit costs another reference-prefix execution, not included in the inserted gate count."),
          el("p","These counts are not a fair total-cost benchmark: they omit hardware decomposition, preparation, readout and reset costs. Each assertion also draws a separate reference sample, but its decision does not use those sampled reference counts. Equal candidate shots do not mean equal resources or equal properties checked."),
          el("p","A statistical assertion flags when the observed fraction differs from the reference by more than sqrt(ln(40)/(2N)). Projection and ancilla assertions flag any failure. QMon read 1 uses its binomial test instead. These are different decision rules, not a guaranteed ranking of methods. No flag in finitely many shots is not proof of correctness."));
        const link=el("a","How each assertion works");link.href="#lab=assertions";details.append(link);out.replaceChildren(compare,preservation,details);
        summary=[
          "Shots per method: "+s.shots+". Replay source gates: "+r.plan.cone.indices.map(i=>"G"+(i+1)).join(", "),
          "Read 1: reference P(1)="+referenceP+", candidate P(1)="+fmt(r.firstP)+", p-value="+pValueText+".",
          ...(cutoffApplied?[precisionNote]:[]),
          "Read 2: candidate P(1)="+fmt(secondP)+". Candidate fidelity after replay 2: "+settled(r.restored)+".",
          ...comparisonRows.map(row=>row.join(" | "))
        ].join("\n");
        status.textContent="Completed. Fresh QMon counts and three separately sampled assertion results are shown below.";
      }catch(err){summary="";status.textContent=err.message;out.replaceChildren();}
    };
    function evidence(){
      const describe=p=>p.n+(p.n===1?" qubit; ":" qubits; ")+(p.ops.map((op,i)=>
        "G"+(i+1)+" "+op.g.toUpperCase()+(op.a==null?"":"("+op.a+" rad)")+" "+op.q.map(q=>"q"+q).join(",")
      ).join("; ")||"no gates");
      const [a,b]=get();
      return ["Reference: "+describe(a),"Candidate (CUT): "+describe(b),
        selectedRow?"Checkpoint: after G"+record.stop+" on q"+record.wire+". "+(selectedRow.eligible?"Eligible.":"Not eligible."):"No checkpoint selected.",
        summary||(planReady?"Reconstructed. No result for these settings.":"No reconstruction or results yet.")
      ].join("\n");
    }
    scan();
    const observer=new MutationObserver(()=>{if(page.parentElement!==root&&!disposed){disposed=true;scanner?.destroy();pair.destroy();observer.disconnect();}});observer.observe(root,{childList:true});
    return {candidate:()=>get()[1],evidence};
  }
  return {cone,pathTrace,instrument,expectedBasis,applyMatrix,plan,simulate,sample,compareAssertions,binomialPValue,examples,displayBound,formatRetention,render};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=QMonLesson;
