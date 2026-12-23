"use strict";
const NoiseStudio=(()=>{
  const state=NoiseWorkspace.create();
  const snapshots=new WeakMap();
  function evidence(root){
    const page=root.querySelector('[data-noise-page]');
    return snapshots.get(page)?.()??"";
  }
  const {names,strength}=NoiseEngine;
  const notes={
    dephase:["What disappears?","Relative phase leaks away: X and Y shrink and Z stays the same, so nothing is pulled toward |0⟩. A Z reading can miss it, unless a later gate such as H turns X into Z.","After every touched-wire gate: x and y are multiplied by 1 − d, where d is the strength. This is the same channel as Random phase flip with p = d/2."],
    phase:["A random Z gate","With probability p, apply Z after a gate. A phase fault can hide from a Z detector; try reading X instead.","After every touched-wire gate: x and y are multiplied by 1 − 2p, so this is Phase damping with d = 2p. p stays below 0.5 so that 1 − 2p is positive."],
    depolar:["Less information in every direction","With probability p the channel replaces each touched qubit by a completely random (maximally mixed) state. X, Y and Z all shrink: the arrow moves toward the center of the sphere, not toward |0⟩.","Replacement probability p: ρ becomes (1 − p)ρ + pI/2 on each touched qubit, so x, y and z are multiplied by 1 − p."],
    t1:["The excited state loses energy","Each gate is followed by a waiting time. An excited qubit can relax toward |0⟩. Start with an X gate to make this visible.","At zero temperature the qubit only loses energy, never gains it: P(1) decays as exp(−time/T1). Relaxation alone gives T2 = 2T1."],
    t2:["Energy and phase decay on different clocks","T1, the relaxation time, controls how fast |1⟩ decays to |0⟩. T2, the dephasing time, controls how fast a superposition such as |+⟩ loses its phase. Both act during the configured wait after each touched-wire gate.","T2 already includes the phase lost through relaxation, so a physical memoryless (Markovian) channel requires T2 ≤ 2T1; the extra dephasing time Tφ obeys 1/Tφ = 1/T2 − 1/(2T1). Relaxation is at zero temperature: toward |0⟩ only."],
    readout:["The state is fine; the label is wrong","The detector flips each recorded bit with probability p. The state before measurement, its density matrix and its Bloch vector do not change.","Applied once at the final detector, after the chosen basis rotation; not after every gate. One symmetric flip rate is used here; real devices report separate rates for reading |0⟩ and |1⟩."]
  };
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  const fmt=v=>Number.isFinite(v)?Number(v.toPrecision(5)).toString():"—";
  const displayArrow=(v,step,ideal=v)=>v.map((x,i)=>Math.max(Math.abs(x),Math.abs(ideal[i]))<=NoiseEngine.amplitudeRoundoff(step)?0:x);
  const marginal=(ps,q,bit)=>ps.reduce((s,p,i)=>s+(((i>>q)&1)===bit?p:0),0);
  // In sentences a negative number takes a true minus sign, as in "3, −3, 1".
  const signed=v=>fmt(v).replace(/^-/,"−");
  const plural=(count,word)=>count+" "+word+(count===1?"":"s");
  function note(title,text,type="blue"){const s=el("section",null,"ns-note "+type);s.append(el("h3",title),el("p",text));return s;}
  function intro(root,key){
    const briefs={
      "noise-compare":["Build once. Change the environment.","A circuit that works ideally can drift when gates or detectors are noisy. Build your own experiment here, then take exactly this circuit and noise model into the other noise lessons."],
      "noise-channels":["Tell noise channels apart.","A Z histogram cannot reveal every error, because different channels damage different parts of a qubit's state. Here the same circuit goes through each channel in turn: one table shows which channels change Z, which change only X and Y, which change only the rest of the register, and which change only the recorded bit. The circuit starts from the module's shared experiment."],
      zne:["Estimate what zero noise would look like.","You cannot turn off real hardware noise. Zero-noise extrapolation (ZNE) instead repeats the same computation at stronger noise levels, fits the trend, and extends it back to zero."],
      pec:["Cancel bias with signed circuit runs.","Noise adds a bias: a systematic error in the average result that more shots do not remove. Probabilistic error cancellation (PEC) writes the inverse of the noise as a quasi-probability decomposition (QPD): a sum of correction circuits with positive and negative weights. Sample these circuits, keep their signs, and average. Negative weights make the average scatter more, so it needs more shots. This simulation knows the channel exactly and applies ideal corrections; on hardware the noise must first be learned, and the corrections are themselves noisy."]
    };
    const [title,body]=briefs[key],head=el("header",null,"ns-intro");head.append(el("h2",title),el("p",body));root.append(head);
    if(key==="zne"||key==="pec"){
      const cards=el("div",null,"ns-steps");
      const tasks=key==="zne"?[
        ["1 · Keep the problem fixed","Do not change the input, gates or measurement basis between runs. Only amplify the known noise."],
        ["2 · Count complete bitstrings","Choose your scale factors. At each scale, record the full register and divide each outcome count by the number of shots."],
        ["3 · Extrapolate each outcome","Fit each bitstring frequency at the chosen scales and evaluate at zero. Inspect raw signed estimates, then compare projected distributions with ideal using TVD."]
      ]:[
        ["1 · Describe each noisy channel","For this exercise the channel is known exactly. Write its inverse as a signed mix of Pauli corrections: do nothing, or apply X, Y or Z. On a device every correction must be an operation it can run."],
        ["2 · Sample a correction path","Choose corrections by absolute weight. Each shot carries the product of their signs and the overhead Γ."],
        ["3 · Compare full distributions","Count positive and negative paths for each bitstring. Compare ideal, noisy, ZNE and PEC at the same shot budget. A larger Γ means more uncertainty, not a better correction."]
      ];tasks.forEach(([a,b])=>cards.append(note(a,b)));root.append(cards);
    }
  }
  function render(root,key,service={online:false,backends:[]}){
    let cfg=state.get(key),dirty=false,runId=0,compareBox=null,workbench;
    let checkpoint=null,lastRun=null;
    const primary=key==="noise-compare",mitigation=key==="zne"||key==="pec";
    // T1 cannot excite the ground state. Reuse the ideal Z populations for display
    // only when every gate preserves it, never by testing how small a tail is.
    const staysGround=(program,noise)=>primary&&noise.kind==="t1"&&program.ops.every(({g,a})=>
      ["z","s","t","rz","cz","cp","cx","ccx","swap"].includes(g)||
      ((g==="rx"||g==="ry")&&Math.abs(a)<=8*Math.PI&&a%(2*Math.PI)===0));
    root.replaceChildren();const page=el("article",null,"noise-studio");page.dataset.noisePage=key;root.append(page);intro(page,key);
    const origin=el("div",null,"ns-origin"),originText=el("p"),reset=el("button","Use shared circuit and noise again");
    reset.type="button";origin.append(originText,reset);page.append(origin);
    function provenance(){
      cfg=state.get(key);
      originText.textContent=primary?"Shared experiment · Edits here update every noise lesson that is still following. Another lesson can replace this circuit only when you explicitly transfer it.":
        cfg.linked?"Following Compare executions · revision "+cfg.revision+". Editing below creates an independent experiment only on this page.":
        "Independent experiment · Your edits stay on this page. Compare executions and the other pages are unchanged.";
      origin.dataset.linked=cfg.linked;reset.hidden=primary||cfg.linked;
    }
    reset.onclick=()=>{state.follow(key);render(root,key,service);};provenance();
    const circuit=el("section",null,"ns-section"),builder=el("div");circuit.append(el("p","01 / Design","eyebrow"),el("h2","Build a circuit"),el("p","Start from |0…0⟩. Drag gate blocks directly onto a wire, between existing gates or at the end. The preview shows the insertion point. Every result below uses this same sequence."),builder);page.append(circuit);
    const settings=el("section",null,"ns-section"),form=el("form",null,"ns-controls"),inputs={};
    settings.append(el("p","02 / Environment","eyebrow"),el("h2","Design the noise model"));
    function field(name,label,type,value,opts){
      const wrap=el("label"),control=el(type==="select"?"select":"input");control.name=name;control.dataset.noiseControl=name;
      wrap.append(el("span",label),control);
      if(type==="select")for(const [v,t] of opts)control.add(new Option(t,v));else{control.type=type;control.step="any";control.required=true;}
      control.value=value;inputs[name]=control;form.append(wrap);return control;
    }
    field("kind","Channel","select",cfg.noise.kind,Object.entries(names));
    for(const [k,title] of Object.entries(NoiseEngine.fields))
      field(k,title,"number",cfg.noise[k]);
    const explanation=el("div",null,"ns-channel-explanation");settings.append(form,explanation);page.append(settings);
    function explain(){
      const k=inputs.kind.value,ranges=NoiseEngine.inputRanges(k);
      for(const key of ["p","time","t1","t2"]){
        const input=inputs[key],range=ranges[key];
        input.parentNode.hidden=input.disabled=!range;input.required=!!range;
        if(range)[input.min,input.max]=range;
      }
      if(ranges.p)inputs.p.parentNode.firstChild.textContent=strength[k];
      const [a,b,c]=notes[k];
      const scaling=k==="phase"&&mitigation?" A noise scale s stretches that factor to (1 − 2p)^s.":"";
      explanation.replaceChildren(note(a,b),note("Exact model used here",c+scaling,"white"));
    }
    explain();
    const preview=el("section",null,"ns-section"),qubit=el("select"),previewStatus=el("p"),previewResults=el("div");
    qubit.setAttribute("aria-label","Noise state wire");preview.append(el("p","03 / Inspect","eyebrow"),el("h2","Before the detector"),qubit,previewStatus,previewResults);page.append(preview);
    // Explore noise channels: the same circuit, checkpoint and wire under every channel, side by side.
    const lineup=key==="noise-channels"?{section:el("section",null,"ns-section ns-lineup"),caption:el("caption"),body:el("tbody"),summary:el("ul",null,"ns-lineup-summary")}:null;
    if(lineup){
      const box=el("div",null,"ns-table"),table=el("table"),row=el("tr");box.tabIndex=0;
      box.setAttribute("role","region");box.setAttribute("aria-label","Every channel on the same circuit");
      // No-break spaces keep "(X, Y, Z)" on one line.
      for(const h of ["Channel","Setting","Arrow (X,\u00a0Y,\u00a0Z)","Arrow length","Register purity","Z reading: P(1)"]){const th=el("th",h);th.scope="col";row.append(th);}
      const head=el("thead");head.append(row);table.append(lineup.caption,head,lineup.body);box.append(table);
      lineup.section.append(el("p","04 / Compare","eyebrow"),el("h2","Tell the channels apart"),
        el("p","The same circuit, checkpoint and wire as above go through each channel in turn. Each row uses the setting shown, taken from the noise model above: the strength for the flip, damping and depolarization channels, and the wait time, T1 and T2 for the two relaxation channels. Only the last column includes the detector: it is the chance to read 1 if this wire were read in Z here."),
        box,lineup.summary,el("p","Random phase flip with p is the same channel as Phase damping with d = 2p, so at the same number it removes twice as much of X and Y per gate.","ns-lineup-note"));
      page.append(lineup.section);
    }
    const execution=el("section",null,"ns-section"),execForm=el("form",null,"ns-controls"),runStatus=el("p"),results=el("div");
    runStatus.setAttribute("role","status");results.dataset.evidence="";
    execution.append(el("p",(lineup?"05":"04")+" / Execute","eyebrow"),el("h2",key==="pec"?"PEC: signed corrections, with a ZNE baseline":key==="zne"?"ZNE: extrapolate each output probability":"Compare measurement distributions"));
    function runField(name,label,value,type="number",opts=[]){
      const wrap=el("label"),c=el(type==="select"?"select":"input");wrap.append(el("span",label),c);
      c.name=name;c.dataset.noiseControl=name;if(type==="select")opts.forEach(([v,t])=>c.add(new Option(t,v)));else {c.type=type;c.required=true;}
      c.value=value;inputs[name]=c;execForm.append(wrap);return c;
    }
    runField("shots","Shots per method",cfg.shots).min=1;inputs.shots.max=8192;inputs.shots.step=1;
    runField("basis","Readout basis (all wires)",cfg.basis,"select",[["Z","Z · computational"],["X","X · plus / minus"],["Y","Y · +i / −i"]]);
    const fitLine=mitigation?el("p",null,"ns-fit"):null,weightsLesson=mitigation?el("div"):null;
    const baseline=key==="pec"?el("details",null,"ns-zne"):null;
    const baselineLesson=baseline?el("div"):null;
    const pecExample=baseline?el("div"):null;
    if(mitigation){
      runField("scales","Noise scales (comma separated)",cfg.scales.join(", "),"text");
      runField("degree","Extrapolation fit",cfg.degree,"select",[[1,"Linear"],[2,"Quadratic"]]);
      const scaleNote=note("Any noise scale of at least 1 works here","Enter 2–6 distinct factors of at least 1, for example 1, 1.5, 2.5. Each factor multiplies the channel's noise rate; the gates stay the same. On hardware, noise is often raised by gate folding: each gate is followed by its inverse and the gate again, which keeps the result but roughly triples that gate's noise. Folding every gate once gives about 3 times the noise and folding it twice about 5 times; with the unfolded circuit, that makes the scales 1, 3, 5.");
      if(baseline){
        const pecLesson=el("div",null,"ml-lesson");
        pecLesson.append(weightsLesson,execForm,pecExample);execution.append(pecLesson);
        const fields=el("fieldset",null,"ns-baseline");
        fields.append(el("legend","ZNE comparison only · not PEC parameters"),inputs.scales.parentElement,inputs.degree.parentElement);
        baseline.append(el("summary","Optional: ZNE comparison settings"),
          el("p","The same button runs a separate ZNE baseline. Its scales and fit do not change the PEC coefficients."),
          fields,fitLine,scaleNote,baselineLesson);
        execForm.append(baseline);
        inputs.scales.oninvalid=()=>{baseline.open=true;};
      }else execution.append(scaleNote);
    }
    const run=el("button",key==="pec"?"Run ideal, noisy, ZNE and PEC":key==="zne"?"Run ideal, noisy and ZNE":"Run ideal and noisy shots","primary");run.type="submit";execForm.append(run);
    if(!baseline)execution.append(execForm);
    if(key==="zne")execution.append(fitLine,weightsLesson);
    execution.append(runStatus,results);page.append(execution);
    const readScales=()=>inputs.scales.value.split(",").map(s=>s.trim()?Number(s.trim()):NaN);
    // Before a run: how strongly these fit weights can amplify shot noise.
    function fitWeights(){
      if(!fitLine)return;
      try{
        const scales=readScales(),degree=Number(inputs.degree.value),w=NoiseEngine.validateScales(scales,degree).weights,norm=w.reduce((s,x)=>s+Math.abs(x),0);
        const textbook=degree===2&&scales.length===3&&[1,2,3].every(s=>scales.includes(s));
        fitLine.textContent="Fit weights at zero noise: "+w.map(signed).join(", ")+". Their sizes add up to Σ|w| = "+fmt(norm)+": a worst-case error multiplier, not a measure of typical shot noise. For independent batches, the variance is the sum of the squared weights times the corresponding frequency variances."+
          (textbook?"":" For comparison, a quadratic fit through 1, 2, 3 uses the weights 3, −3, 1, so Σ|w| = 7.");
      }catch(e){fitLine.textContent="Fit weights: "+e.message;}
    }
    function explainWeights(report){
      if(!weightsLesson)return;
      baselineLesson?.replaceChildren();
      pecExample?.replaceChildren();
      try{MitigationLesson.render(weightsLesson,key,{program:cfg.program,noise:readNoise(),scales:readScales(),degree:Number(inputs.degree.value)},report,{baseline:baselineLesson,example:pecExample});}
      catch(e){weightsLesson.replaceChildren(el("p",e.message,"ml-caution"));}
    }
    const jumps=el("nav",null,"ns-jumps");jumps.setAttribute("aria-label","Noise experiment steps");
    for(const [name,target] of [["Build circuit",circuit],["Configure noise",settings],["Inspect state",preview],...(lineup?[["Tell channels apart",lineup.section]]:[]),["Run comparison",execution]]){
      const b=el("button",name);b.type="button";b.onclick=()=>target.scrollIntoView({block:"start"});jumps.append(b);
    }
    origin.after(jumps);
    const starter=el("details",null,"ns-starter"),loadExample=el("button","Load the guided Bell example");loadExample.type="button";
    starter.append(el("summary","First time here? Try a two-minute experiment"),
      note("Question: where do the extra outcomes come from?","An ideal Bell circuit produces only 00 and 11 in Z readout. If the noisy run produces 01 or 10, those are outcomes the ideal circuit would never produce."),
      el("p","1. Load the example: H on q0, then CX from q0 to q1.\n2. Keep Z readout and choose your number of shots. Predict the histogram, then run.\n3. Read the counts and TVD. Change only the noise strength and repeat."),
      loadExample,el("p","Loading replaces this page's circuit and noise model with a Bell pair and 6% depolarization. You can still drag gates to build a different experiment. Other noise pages follow only the shared Compare executions version."));
    loadExample.onclick=()=>{state.update(key,{program:{n:2,ops:[{g:"h",q:[0]},{g:"cx",q:[0,1]}]},noise:{...cfg.noise,kind:"depolar",p:.06},basis:"Z",wire:0});render(root,key,service);};
    jumps.after(starter);
    function wireOptions(){
      const q=Number(qubit.value)||cfg.wire;qubit.replaceChildren(...Array.from({length:cfg.program.n},(_,i)=>new Option("q"+i,i)));qubit.value=Math.min(q,cfg.program.n-1);
    }
    function invalidate(){++runId;lastRun=null;run.disabled=dirty;results.replaceChildren();pecExample?.replaceChildren();runStatus.textContent="Settings changed. Run again to collect new results.";if(compareBox){SimulatorPanel.close(compareBox);compareBox.remove();compareBox=null;}}
    function commit(change){cfg=state.update(key,change);provenance();invalidate();explainWeights();}
    function readNoise(){
      const v={...cfg.noise,kind:inputs.kind.value};
      const active=Object.keys(NoiseEngine.inputRanges(v.kind));
      for(const k of active){v[k]=Number(inputs[k].value);if(inputs[k].value.trim()===""||!Number.isFinite(v[k]))throw Error("Complete the numeric noise settings.");}
      return NoiseEngine.experimentNoise(v);
    }
    // Every channel at the current settings, for one wire at one checkpoint. Exact, never sampled.
    function showLineup(program,noise,q,step,data){
      const wire="q"+q,p1=ps=>marginal(ps,q,1),ideal=data.idealBloch[q],idealP1=p1(data.idealProbabilities);
      const groups={z:[],xy:[],linkZ:[],linkOther:[],record:[],none:[]},rows=[];
      const cells=(v,purity,read)=>{
        const arrow=displayArrow(v,step,ideal);
        return ["("+arrow.map(fmt).join(", ")+")",fmt(Math.hypot(...arrow)),fmt(purity),fmt(read)];
      };
      rows.push([["No noise (ideal)","—",...cells(ideal,1,idealP1)],false]);
      for(const [k,name] of Object.entries(names)){
        const setting=k==="t1"||k==="t2"?"wait "+noise.time+" µs, T1 = "+noise.t1+" µs"+(k==="t2"?", T2 = "+noise.t2+" µs":""):(k==="dephase"?"d = ":"p = ")+noise.p;
        let r;
        try{r=NoiseEngine.evaluate(program,{...noise,kind:k});}
        catch(e){rows.push([[name,setting,k==="t2"?"Not shown: this channel needs T2 ≤ 2 × T1.":k==="phase"||k==="readout"?"Not shown: this channel needs p < 0.5.":e.message],k===noise.kind]);continue;}
        const d=r.bloch[q].map((v,i)=>v-ideal[i]),read=p1(r.probabilities);
        // Readout flips change only the record, whatever this wire shows. A channel that leaves this wire's
        // arrow alone can still change the register (fidelity below 1): say whether its Z histogram shows it.
        const histogram=r.probabilities.some((v,i)=>Math.abs(v-data.idealProbabilities[i])>1e-9);
        groups[k==="readout"?(noise.p>0?"record":"none"):Math.abs(d[2])>1e-9?"z":Math.abs(d[0])>1e-9||Math.abs(d[1])>1e-9?"xy":
          r.fidelity<1-1e-9?(histogram?"linkZ":"linkOther"):"none"].push(name);
        rows.push([[name+(k===noise.kind?" (selected)":""),setting,...cells(r.bloch[q],r.purity,read)],k===noise.kind]);
      }
      lineup.caption.textContent=wire+" after gate "+step+" of "+cfg.program.ops.length+" · exact values, not sampled";
      lineup.body.replaceChildren(...rows.map(([values,selected])=>{
        const tr=el("tr");if(selected)tr.dataset.selected="true";
        values.forEach((v,i)=>{
          const c=el(i?"td":"th",i===1?null:v);if(!i)c.scope="row";if(values.length===3&&i===2)c.colSpan=4;
          // A setting such as "T1 = 80 µs" wraps only after a comma, never inside one value.
          if(i===1)v.split(", ").forEach((part,j,parts)=>{if(j)c.append(" ");c.append(el("span",part+(j<parts.length-1?",":""),"ns-keep"));});
          tr.append(c);
        });
        return tr;
      }));
      const say=[["z","Channels that change the Z part of "+wire+"'s arrow here, so a Z reading of "+wire+" can detect them: ","."],
        ["xy","Channels that change only the X and Y parts of "+wire+"'s arrow here, so a Z reading of "+wire+" cannot detect them: ",". Read X or Y instead."],
        ["linkZ","Channels that leave "+wire+"'s own arrow unchanged here but change the Z histogram of the whole register: ",". The damage is on the other wires or in their link with "+wire+"."],
        ["linkOther","Channels that leave "+wire+"'s own arrow and the Z histogram of the whole register unchanged here, yet still change the register state: ",". Try reading every wire in X or Y."],
        ["record","Channels that change only the recorded bits, not the state: ","."],["none","Channels with no change detected at this checkpoint (tolerance 1e-9): ","."]];
      lineup.summary.replaceChildren(...say.filter(([g])=>groups[g].length).map(([g,text,end])=>el("li",text+groups[g].join(", ")+end)));
    }
    function showState(){
      checkpoint=null;
      previewResults.replaceChildren();const step=workbench?workbench.getStep():cfg.program.ops.length;
      if(lineup){lineup.caption.textContent="";lineup.body.replaceChildren();lineup.summary.replaceChildren();}
      try{
        const noise=readNoise(),program={...cfg.program,ops:cfg.program.ops.slice(0,step)},data=NoiseEngine.evaluate(program,noise),q=Number(qubit.value);
        previewStatus.textContent="After gate "+step+" / "+cfg.program.ops.length+" · exact state, not sampled. Final execution below always runs the complete circuit.";
        const pair=el("div",null,"ns-pair"),iv=displayArrow(data.idealBloch[q],step),nv=displayArrow(data.bloch[q],step,iv);
        const populations=staysGround(program,noise)?data.idealProbabilities:data.stateProbabilities;
        for(const [name,v,ps] of [["Ideal",iv,data.idealProbabilities],["Configured noise",nv,populations]]){
          const figure=el("figure"),host=el("div"),[x,y]=v;
          // Sum premeasurement populations directly: a rounded Z of 1 can hide a tiny P(1).
          const real=fmt(x/2),imag=fmt(Math.abs(y/2));
          const entry=positive=>imag==="0"?real:real+(positive?" + ":" − ")+imag+"i";
          const rho="[ "+fmt(marginal(ps,q,0))+" , "+entry(y<0)+" ]\n"+
            "[ "+entry(y>0)+" , "+fmt(marginal(ps,q,1))+" ]";
          figure.append(el("figcaption",name),host,el("p","(X, Y, Z) = ("+v.map(fmt).join(", ")+")","ns-mono"),
            el("pre","Local density matrix\n"+rho,"ns-mono"));pair.append(figure);BlochPlot.draw(host,{vector:v,label:name+" q"+q});
        }
        // A short arrow has two possible causes. Say which one applies at this checkpoint.
        const ideal=Math.hypot(...iv),noisy=Math.hypot(...nv),wire="q"+q;
        const moved=Math.hypot(...nv.map((v,i)=>v-iv[i]))>1e-9,relax=noise.kind==="t1"||noise.kind==="t2";
        // One tolerance (1e-9) decides "length 1", "same length", "shorter" and "longer", and the lengths are
        // printed with enough digits to show the difference the sentence names (0.999992 and 0.999993, not 0.99999 twice).
        const same=Math.abs(noisy-ideal)<1e-9,linked=ideal<1-1e-9,digits=k=>v=>Number(v.toPrecision(k)).toString();
        let precision=5;
        while(precision<12&&((linked&&digits(precision)(ideal)==="1")||(!same&&digits(precision)(noisy)===digits(precision)(ideal))))precision++;
        const lengthText=digits(precision);
        // Longer than ideal means the wire shares less with the others (lower mutual information).
        // The other channels shrink an arrow on their own wire, so the cause was noise before a linking gate.
        const longer="The noisy arrow is longer ("+lengthText(noisy)+"): the noise weakened the link between "+wire+" and the other wires, so less of "+wire+"'s state is shared with them. "+
          (relax?"Relaxation also pulls a wire toward |0⟩ after each gate. ":names[noise.kind]+" never lengthens an arrow by itself; here it acted before a gate that links the wires. ")+
          "A longer arrow is not a better state.";
        const reading=el("p",(linked?"The ideal arrow of "+wire+" already has length "+lengthText(ideal)+": in this circuit "+wire+" is entangled with other wires, and that is not noise. ":
          "Without noise the arrow of "+wire+" has length 1. ")+
          (same?(moved?"The noisy arrow has the same length but points elsewhere: the channel moved the state of "+wire+" without mixing it more.":
            "The noisy arrow matches the ideal one, so "+wire+" alone does not show what the channel did at this checkpoint."):
           noisy<ideal?"The noisy arrow is shorter ("+lengthText(noisy)+"): that extra loss is what the noise channel did.":longer)+
          (cfg.program.n>1?" One wire never shows the whole register: use the purity and fidelity below.":""),"ns-reading");
        reading.dataset.reading="";
        previewResults.append(pair,reading,el("p","Register purity: "+fmt(data.purity)+" · fidelity to ideal state: "+fmt(data.fidelity),"ns-result-line"));
        if(noise.kind==="readout")previewResults.append(note("Readout is not state evolution","The two Bloch views coincide. Only the recorded bit frequencies below can differ.","red"));
        if(lineup)showLineup(program,noise,q,step,data);
        checkpoint={purity:data.purity,fidelity:data.fidelity};
      }catch(e){previewStatus.textContent=e.message;}
    }
    workbench=CircuitWorkbench.mount(builder,{title:primary?"Shared circuit":"This lesson's circuit",program:cfg.program,maxQubits:5,maxOps:128,onChange:p=>{
      commit({program:p,wire:Math.min(cfg.wire,p.n-1)});wireOptions();showState();
    },onStep:()=>showState()});wireOptions();showState();qubit.onchange=showState;
    form.oninput=()=>{
      explain();invalidate();
      try{const noise=readNoise();dirty=false;commit({noise});showState();run.disabled=false;}
      catch(e){dirty=true;run.disabled=true;showState();explainWeights();}
    };
    execForm.oninput=()=>{
      invalidate();fitWeights();explainWeights();
    };fitWeights();explainWeights();
    execForm.onsubmit=async e=>{
      e.preventDefault();if(dirty)return;
      const id=++runId;lastRun=null;results.replaceChildren();explainWeights();run.disabled=true;runStatus.textContent="Executing the configured circuit…";
      try{
        const shots=Number(inputs.shots.value),wire=Number(qubit.value),basis=inputs.basis.value;
        const scales=mitigation?readScales():cfg.scales,degree=mitigation?Number(inputs.degree.value):cfg.degree;
        if(!Number.isInteger(shots)||shots<1||shots>8192)throw Error("Choose 1–8,192 whole shots.");
        if(mitigation&&shots<scales.length)throw Error("Allocate at least one shot per noise scale.");
        const noise=readNoise();if(mitigation)NoiseEngine.validateScales(scales,degree);
        cfg=state.update(key,{noise,shots,wire,basis,scales,degree});provenance();
        await new Promise(r=>setTimeout(r,25));if(id!==runId||!root.contains(page))return;
        const report=NoiseEngine.runDistribution(cfg.program,noise,{shots,wire,basis,scales,degree,zne:mitigation,pec:key==="pec"});
        const display=basis==="Z"&&staysGround(cfg.program,noise)
          ?{...report,raw:{...report.raw,exact:report.idealProbabilities}}:report;
        DistributionView.render(results,display,{includePec:key==="pec",renderZneExample:baseline?MitigationLesson.zneExample:null});
        lastRun=report;
        explainWeights(report);
        runStatus.textContent="Completed. "+plural(shots,"shot")+" per available method; "+report.totalShots+" total. Full-register counts, frequencies and TVD are shown below.";
      }catch(error){if(baseline)baseline.open=true;runStatus.textContent=error.message;}
      finally{if(id===runId)run.disabled=false;}
    };
    // Inspection follows the cursor; sampling always covers the complete circuit.
    snapshots.set(page,()=>{
        const {n,ops}=cfg.program,kind=inputs.kind.value;
        const gates=ops.map((op,i)=>"G"+(i+1)+" "+op.g.toUpperCase()+(op.a==null?"":"("+op.a+" rad)")+" "+op.q.map(q=>"q"+q).join(","));
        const labels={p:kind==="dephase"?"d":"p",time:"time",t1:"T1",t2:"T2"};
        const settings=Object.keys(NoiseEngine.inputRanges(kind)).map(k=>
          labels[k]+"="+(inputs[k].value||"(missing)")+(k==="p"?"":" µs"));
        const lines=[
          "Circuit ("+plural(n,"qubit")+"): "+(gates.join("; ")||"no gates"),
          "Noise: "+names[kind]+"; "+settings.join(", "),
          "Checkpoint: after gate "+workbench.getStep()+" / "+ops.length+", inspecting q"+qubit.value+" before the detector.",
          checkpoint?"Register purity: "+fmt(checkpoint.purity)+"; fidelity to ideal state: "+fmt(checkpoint.fidelity):
            "Invalid noise settings: "+previewStatus.textContent,
          "Full circuit: basis "+inputs.basis.value+"; shots per method: "+(inputs.shots.value||"(missing)")
        ];
        if(!primary)lines.push(cfg.linked?"Following Compare executions":"Independent experiment");
        if(mitigation){
          lines.push("Noise scales: "+(inputs.scales.value||"(missing)")+"; Extrapolation fit: "+inputs.degree.selectedOptions[0].textContent);
          try{NoiseEngine.validateScales(readScales(),Number(inputs.degree.value));}
          catch(e){lines.push("Invalid ZNE settings: "+e.message);}
        }
        if(key==="pec"&&checkpoint){
          const w=NoiseEngine.pecWeights(cfg.program,readNoise());
          if(w.coefficients.length)lines.push("PEC: m = "+w.events+"; γ = "+fmt(w.localGamma)+"; Γ = "+fmt(w.gamma));
          if(!w.coefficients.length||lastRun&&!lastRun.pec.supported)
            lines.push("PEC unavailable: "+(lastRun?.pec.reason||w.reason)+(Number.isFinite(w.gamma)?" Γ = "+fmt(w.gamma):""));
        }
        if(!inputs.shots.validity.valid)lines.push("Invalid shot budget: choose 1–8,192 whole shots.");
        if(!lastRun)lines.push("No completed run for these settings.");
        else{
          const {ideal,raw,zne,pec}=lastRun;
          const methods=[["ideal shots",ideal],["noisy shots",raw],["ZNE",zne],["PEC",pec]].filter(([,m])=>m.supported);
          const metric=name=>methods.map(([title,m])=>title+" "+fmt(m[name])).join("; ");
          if(pec.supported)lines.push("PEC paths: "+(pec.shots-pec.negativeSigns)+" positive; "+pec.negativeSigns+" negative");
          lines.push("TVD vs exact ideal: "+metric("tvd"),
            "Hellinger fidelity vs exact ideal: "+metric("hellinger"),
            "Outcome (q0 first): ideal count / noisy count",
            ...raw.counts.map((count,i)=>Ket.display.bits(i,n)+": "+ideal.counts[i]+" / "+count));
        }
        return lines.join("\n");
    });
    if(primary){
      const details=el("details",null,"ns-section"),open=el("button","Open optional backend comparison");
      details.append(el("summary","Optional: local Aer and IBM fake devices"),el("p","This comparison uses the current shared circuit. Aer and fake devices have separate noise settings; the custom channel above is not silently substituted for a backend calibration."),open);page.append(details);
      open.onclick=()=>{if(compareBox)SimulatorPanel.close(compareBox);else {compareBox=el("div");details.append(compareBox);}
        compareBox.id="simulator-panel";
        SimulatorPanel.open(compareBox,{...cfg.program,readout:Array.from({length:cfg.program.n},(_,q)=>q),...service,hideMitigation:true});};
    }
    const scope=el("details",null,"ns-section");scope.append(el("summary","Model assumptions and method references"),
      el("p","The browser propagates exact density matrices up to 5 qubits. Gates and basis changes are ideal; the specified channel follows each touched-wire gate. No idle-wire crosstalk is modelled. Only the two relaxation channels (T1, T2) pull the state toward |0⟩, as at zero temperature; depolarization pulls it toward the center of the sphere, and phase damping and phase flips leave Z alone. Readout flips occur once. Probabilistic error cancellation (PEC) supports the invertible Pauli channels implemented here, not nonzero thermal relaxation or arbitrary hardware noise. A zero wait is the identity and needs no correction."));
    for(const [title,url] of [["Zero-noise extrapolation (ZNE): scaling and fit choices","https://mitiq.readthedocs.io/en/stable/guide/zne-3-options.html"],["Probabilistic error cancellation (PEC): signed decompositions","https://mitiq.readthedocs.io/en/stable/guide/pec-5-theory.html"],["From signed weights to a nearest probability distribution","https://quantum.cloud.ibm.com/docs/en/api/qiskit/1.3/qiskit.result.QuasiDistribution"]]){const p=el("p"),a=el("a",title);a.href=url;a.target="_blank";a.rel="noopener noreferrer";p.append(a);scope.append(p);}
    page.append(scope);
  }
  return {render,state,evidence};
})();
