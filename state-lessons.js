"use strict";
const StateLessons=(()=>{
  const node=typeof module!=="undefined"&&module.exports;
  const K=()=>node?require("./engine.js"):Ket;
  const P=()=>node?require("./foundation.js").physics:Foundation.physics;
  const S=()=>node?require("./schmidt.js"):Schmidt;
  const num=x=>Number((Math.abs(x)<1e-12?0:x).toPrecision(6)).toString();
  // A resolved Schmidt amplitude can have a weight far below the usual display cutoff.
  const schmidtNum=x=>x>0&&x<1e-5?x.toExponential(3):num(x);
  // For a qubit, 1 - Tr(rho^2) = 2 a1^2 a2^2. Compare on the squared
  // amplitude scale before subtraction can round a tiny deficit away.
  function purityResult(deficit){
    const mixed=deficit>2*S().EPSILON**2;
    return {mixed,deficit,purity:mixed?1-deficit:1};
  }
  function purityText(s){
    return s.mixed&&num(s.purity)==="1"?"1 − "+schmidtNum(s.deficit):num(s.purity);
  }
  const asTex=x=>schmidtNum(x).replace(/e(-?\d+)$/,"\\times 10^{$1}");
  const purityValue=s=>s.mixed?String(Number(s.purity.toPrecision(15))):"1";
  // For normalized vectors, ||b - a<a|b>||^2 = 1 - |<a|b>|^2.
  // The residual also vanishes when branches differ only by global phase.
  function residual(a,b){
    let re=0,im=0,norm=0;
    for(let i=0;i<a.length;i+=2){
      re+=a[i]*b[i]+a[i+1]*b[i+1];im+=a[i]*b[i+1]-a[i+1]*b[i];
      norm+=a[i]**2+a[i+1]**2;
    }
    re/=norm;im/=norm;
    let sum=0;
    for(let i=0;i<a.length;i+=2){
      sum+=(b[i]-a[i]*re+a[i+1]*im)**2+(b[i+1]-a[i]*im-a[i+1]*re)**2;
    }
    return sum;
  }
  function whole(ens){
    let deficit=0;
    for(let i=0;i<ens.length;i++)for(let j=0;j<i;j++)
      deficit+=2*ens[i].w*ens[j].w*residual(ens[i].v,ens[j].v);
    const result=purityResult(deficit);
    // After a discarded measurement the branches are orthogonal, so the
    // largest weight gives the leading eigenvector, regardless of bit order.
    const dominant=result.mixed?null:ens.reduce((a,b)=>a.w>=b.w?a:b);
    return {...result,dominant};
  }
  const globalPurity=ens=>whole(ens).purity;
  function local(ens,q){
    const r=[0,0,0],vectors=ens.map(({v})=>K().bloch(v,q));
    let deficit=0;
    // Average each branch's local impurity, then add the Bloch-vector
    // variance due to forgetting which branch was prepared.
    ens.forEach(({w,v},i)=>{
      const [a,b]=S().split(v,q).weights;
      deficit+=w*2*a*b;
      vectors[i].forEach((x,k)=>{
        r[k]+=w*x;
        for(let j=0;j<i;j++)deficit+=w*ens[j].w*(x-vectors[j][k])**2/2;
      });
    });
    return {r,matrix:P().density(r),...purityResult(deficit)};
  }
  function partition(v,q){
    const {amplitudes,weights,rank,epsilon}=S().split(v,q);
    const entropy=Math.max(0,-weights.reduce((s,x)=>s+(x>0?x*Math.log2(x):0),0));
    return {amplitudes,weights,epsilon,entangled:rank===2,entropy};
  }
  function displayedPartition(v,q){
    const split=partition(v,q);
    // Use the branch probability floor for display, not the larger Schmidt rank tolerance.
    return split.weights[1]<P().branchFloor?{...split,amplitudes:[1,0],weights:[1,0]}:split;
  }
  function matrixBlock(ens,indices){return indices.map(i=>indices.map(j=>ens.reduce((z,{w,v})=>[z[0]+w*(v[2*i]*v[2*j]+v[2*i+1]*v[2*j+1]),z[1]+w*(v[2*i+1]*v[2*j]-v[2*i]*v[2*j+1])],[0,0])));}
  function predictions(v,basis,wire,partner){
    const {binsIn,branchFloor}=P(),bins=binsIn(v,basis,[wire,partner]),joint=[0,0,0,0];
    bins.forEach((x,i)=>joint[2*((i>>wire)&1)+((i>>partner)&1)]+=x);
    const marginals=([a,b,c,d])=>[[a+b,c+d],[a+c,b+d]];
    const [m,b]=marginals(joint);
    // A tiny joint event can be resolved as a first read followed by a
    // conditional read in either order. Never threshold its product directly.
    const resolved=(x,parent)=>parent>=branchFloor&&x/parent>=branchFloor;
    const kept=joint.map((x,i)=>resolved(x,m[i>>1])||resolved(x,b[i&1])?x:0);
    const total=kept.reduce((sum,x)=>sum+x,0),probabilities=kept.map(x=>x/total);
    const [firstOdds,secondOdds]=marginals(probabilities);
    return Array.from({length:4},(_,i)=>{
      const first=i&1,second=i>>1,x=probabilities[2*first+second];
      return {first,second,joint:x,independent:firstOdds[first]*secondOdds[second],
        conditional:firstOdds[first]===0?null:x/firstOdds[first]};
    });
  }
  const amplitudeResize=typeof ResizeObserver==="undefined"?null:new ResizeObserver(entries=>{
    for(const {target} of entries){
      if(!target.isConnected)continue;
      const viewport=target.parentElement,overflow=target.scrollHeight>viewport.clientHeight;
      viewport.previousElementSibling.hidden=!overflow;
      if(overflow)viewport.tabIndex=0;else viewport.removeAttribute("tabindex");
    }
  });
  function stateDisplay(v,n,approximate=false){
    const {branchFloor}=P(),host=document.createElement("div");
    const support=[];
    let omitted=0;
    for(let i=0;i<v.length/2;i++){
      const p=v[2*i]**2+v[2*i+1]**2;
      if(p>=branchFloor)support.push(i);else omitted+=p;
    }
    const shown=support.slice(0,32),approx=approximate||omitted>=branchFloor||K().display.state(v,n,shown,support.length>32).includes("≈");
    const perLine=shown.some(i=>v[2*i]&&v[2*i+1])?2:4;
    const lines=document.createElement("div"),viewport=document.createElement("div"),hint=document.createElement("div");
    hint.className="sl-amplitude-hint";hint.hidden=true;hint.textContent="Scroll down in the state below to see more amplitudes.";
    viewport.className="sl-amplitudes";viewport.append(lines);host.append(hint,viewport);
    amplitudeResize?.observe(lines);
    for(let start=0;start<shown.length;start+=perLine){
      const terms=shown.slice(start,start+perLine).map((i,j)=>{
        let c=K().format.complex(v[2*i],v[2*i+1]).replace(/^≈\s*/,""),negative=c.startsWith("−")&&!c.includes(" + ")&&!c.includes(" − ");if(negative)c=c.slice(1);
        let tex=QuantumMath.toLatex(QuantumMath.scalar(c));if(c.includes(" + ")||c.includes(" − "))tex="\\left("+tex+"\\right)";
        return (negative?"-":j||start?"+":"")+(c==="1"?"":tex)+"|"+K().display.bits(i,n)+"\\rangle";
      }).join(" ");
      const line=document.createElement("div");line.className="qm-equation";line.append(QuantumMath.tex((start?"":String.raw`|\psi\rangle`+(approx?String.raw`\approx `:"= "))+terms,undefined,true));lines.append(Foundation.watchMath(line));
    }
    if(omitted>=branchFloor){const note=document.createElement("p");note.textContent="Terms too small to show individually have a combined probability of "+schmidtNum(omitted)+". The analysis includes them.";host.append(note);}
    if(support.length>32){const note=document.createElement("p");note.textContent="First 32 nonzero amplitudes shown. All amplitudes are used in the analysis.";host.append(note);}return host;
  }
  const examples={
    superposition:{n:1,ops:[{g:"h",q:[0]},{g:"rz",q:[0],a:.7}]},
    product:{n:2,ops:[{g:"ry",q:[0],a:Math.PI/3},{g:"ry",q:[1],a:Math.PI/5}]},
    partial:{n:2,ops:[{g:"ry",q:[0],a:Math.PI/3},{g:"cx",q:[0,1]}]},
    phase:{n:2,ops:[{g:"h",q:[0]},{g:"h",q:[1]},{g:"cp",q:[0,1],a:Math.PI/2}]},
    ghz:{n:3,ops:[{g:"ry",q:[0],a:Math.PI/3},{g:"cx",q:[0,1]},{g:"cx",q:[1,2]}]},
    bell:{n:2,ops:[{g:"h",q:[0]},{g:"cx",q:[0,1]}]}
  };
  function mount(root,key){
    const purity=key==="local-purity",el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
    const para=t=>{const p=el("p");QuantumMath.setText(p,t);return p;};
    const equation=t=>{const d=el("div",null,"qm-equation");d.append(QuantumMath.tex(t,t,true));return Foundation.watchMath(d);};
    const button=(t,f)=>{const b=el("button",t);b.type="button";b.onclick=f;return b;};
    const section=(k,t)=>{const s=el("section",null,"sl-section");s.append(el("p",k,"eyebrow"),el("h2",t));root.append(s);return s;};
    const table=(headers,rows)=>{const d=el("div",null,"sl-scroll"),t=el("table"),h=t.createTHead().insertRow();headers.forEach(x=>h.append(el("th",x)));const body=t.createTBody();rows.forEach(values=>{const r=body.insertRow();values.forEach(x=>r.append(el("td",String(x))));});d.append(t);return d;};
    const link=(t,hash)=>{const a=el("a",t);a.href="#lab="+hash;return a;};
    root.className="state-lesson";root.dataset.stateLesson=key;
    const heading=el("header",null,"sl-header");heading.append(el("p","FOUNDATIONS / "+(purity?"STATE DESCRIPTION":"JOINT SYSTEMS"),"eyebrow"),el("h2",purity?"Purity and mixed states":"Entanglement: when separate states are not enough"),para(purity?"What do you know about the whole register, and what can you say about just one wire? Prepare your own circuit, then compare a known measurement result with a result nobody keeps.":"Entanglement means a joint state cannot be built from independent states of its parts. Change the circuit, step through its gates and test the split between any one wire and the rest. There is no required target state."));root.append(heading);
    if(purity){const intro=section("01 / Understand","Pure is not the same as certain");PurityLesson.introduction(intro,{heading:false});}
    else{
      const intro=section("01 / Predict","Can one statevector describe each part independently?"),cards=el("div",null,"sl-cards");intro.append(cards);
      for(const [title,text,tex] of [
        ["Product state","Superposition alone is not entanglement. Two separately rotated qubits can each have uncertain outcomes and still be independent.",String.raw`|\psi\rangle=|a\rangle_A\otimes|b\rangle_B`],
        ["Entangled state","If no such factorization exists, A and B are entangled. Let a, b, c, d be the amplitudes of 00, 10, 01, 11, with q0 on the left. For a pure two-qubit state the test is:",String.raw`\boxed{ad-bc\ne0}`],
        ["More than two qubits","For any pure circuit output, split one selected wire A from all remaining wires B. Two nonzero Schmidt weights certify entanglement across that split, not necessarily between every pair.",String.raw`|\psi\rangle=\sqrt{\lambda_0}|a_0b_0\rangle+\sqrt{\lambda_1}|a_1b_1\rangle`]
      ]){const c=el("section");c.append(el("h3",title),para(text),equation(tex));cards.append(c);}
      intro.append(para("The default is deliberately unequal: RY(π/3) then CX. Change the RY angle or delete CX. A controlled gate can create entanglement, but it does not do so for every input. A correlated histogram alone is not an entanglement test."));
    }
    const build=section("02 / Build and inspect","Your circuit, your state"),buttons=el("div",null,"sl-actions"),host=el("div");build.append(para("All wires start at |0⟩. Drag blocks onto wires; select a placed gate to edit its angle and see its matrix. Supports 1–10 qubits and 128 palette gates. Previous/Next frame changes the checkpoint analyzed below. Play takes independent ideal shots of the full circuit; these shots do not collapse the checkpoint kept below."),buttons,host);
    let snapshot=null,ens=null,record="No measurement has been made.",measured=false,wire=0,partner=1,basis="Z",signature="";
    const inspect=section("03 / Read the checkpoint",purity?"Global state and local states":"The joint state and the selected split"),stepLabel=el("p",null,"sl-step"),stateText=el("div",null,"sl-state"),verdict=el("div",null,"sl-verdict"),controls=el("div",null,"sl-actions"),spheres=el("div",null,"sl-spheres"),data=el("div");
    inspect.append(stepLabel,stateText,controls,verdict,spheres,data);
    const select=(label,values,fn)=>{const l=el("label",label+" "),c=el("select");c.setAttribute("aria-label",label);values.forEach(([v,t])=>c.add(new Option(t,v)));c.onchange=()=>fn(c.value);l.append(c);controls.append(l);return c;};
    const qSelect=select("Inspect / measure wire",[],value=>{wire=Number(value);if(partner===wire)partner=(wire+1)%snapshot.program.n;draw();});
    const otherSelect=select("Compare with wire",[],value=>{partner=Number(value);draw();});
    const basisSelect=select("Measurement basis",["Z","X","Y"].map(x=>[x,x]),v=>{basis=v;draw();});
    controls.after(para("Changing the wire or basis keeps the current state and measurement record. Choose Prepare checkpoint again to restore the state before measurement."));
    const measurement=section("04 / Measure",purity?"Keep the outcome, or discard it?":"Measure one part and inspect the conditional state"),actions=el("div",null,"sl-actions"),status=el("p",null,"sl-outcome");status.setAttribute("role","status");measurement.append(para(purity?"Each button below prepares the selected checkpoint again before measuring. Keeping the outcome selects one branch. Discarding it averages both branches with their probabilities; it does not secretly choose a known state.":"Measure the selected wire in Z, X or Y. The actual result is sampled from its current probabilities, then the joint state is conditioned on that result. You can read the other wire next. For three or more wires, the remaining subsystem may still be entangled."),actions,status);
    actions.append(button("Measure selected wire; keep outcome",()=>{const source=purity?[{w:1,v:snapshot.state}]:ens,result=P().measureEnsemble(source,wire,basis);ens=result.ens;measured=true;record="Measured q"+wire+" in "+basis+": "+outcome(result.bit)+" (branch probability "+schmidtNum(result.probability)+"). Result kept.";draw();}));
    if(purity)actions.append(button("Measure selected wire; discard outcome",()=>{ens=P().discardMeasurement([{w:1,v:snapshot.state}],wire,basis);measured=true;record="q"+wire+" measured in "+basis+"; result discarded. Both branches are averaged. No outcome is known.";draw();}));
    const partnerButton=button("Measure other wire",()=>{const result=P().measureEnsemble(ens,partner,basis);ens=result.ens;measured=true;record+=" Then q"+partner+" in "+basis+": "+outcome(result.bit)+" (probability "+schmidtNum(result.probability)+").";draw();});
    if(!purity)actions.append(partnerButton);actions.append(button("Prepare checkpoint again",reset));
    const details=section("05 / Explain",purity?"Calculate purity from the density matrix":"What the result does and does not say"),matrices=el("div",null,"sl-matrices"),explanation=el("div");details.append(matrices,explanation);
    if(purity){
      details.append(equation(String.raw`\rho_{\mid b}=\frac{P_b\rho P_b}{\operatorname{Tr}(P_b\rho)},\qquad\rho_{\rm ignored}=\sum_bP_b\rho P_b`),para("If you measure one member of an entangled system and ignore the result, every unmeasured wire has exactly the same reduced state as before. It remains mixed if it was mixed; a product-state partner stays pure. Keeping a rank-one result makes the measured wire pure. For two initially pure qubits, the other wire becomes pure too; with more qubits, the remaining wires can still be entangled."));
    }else details.append(para("The spheres show local predictions, not two hidden pure-state vectors. The Schmidt weights are the eigenvalues of the wire's reduced density matrix. They add to 1 and are related to the exact Bloch length by:"),equation(String.raw`\lambda_{0,1}=\frac{1\pm|\mathbf r|}{2}`),para("An arrow can round to length 1 even when the second weight is nonzero. We test the second Schmidt amplitude directly from the full state, not from the displayed arrow or shot counts."),para("Knowing one measurement result changes the conditional prediction for the other part. It does not send a controllable signal: someone who does not receive the result still predicts the same local statistics. In X or Y, the conditional state need not be |0⟩ or |1⟩."));
    const onward=el("p",null,"sl-actions");onward.append(link(purity?"Explore entanglement":"Study purity and ignored measurements",purity?"entanglement":"local-purity"),link("Compare this kind of state under noise: fidelity","bell-fidelity"));details.append(onward);
    const refs=el("details"),a=el("a","IBM Quantum: density matrices and state descriptions");a.href="https://quantum.cloud.ibm.com/learning/en/courses/general-formulation-of-quantum-information/density-matrices/density-matrix-basics";a.target="_blank";a.rel="noopener noreferrer";refs.append(el("summary","Definitions and reference"),a);details.append(refs);
    function outcome(bit){return ({Z:["0","1"],X:["+","−"],Y:["+i","−i"]})[basis][bit];}
    function reset(){ens=[{w:1,v:snapshot.state}];measured=false;record="Fresh preparation at checkpoint "+snapshot.step+". No measurement has been made.";draw();}
    function matrix(rows,title){const c=el("section");c.append(el("h3",title),QuantumMath.math(QuantumMath.matrix(rows.map(row=>row.map(z=>K().format.complex(...z)))),title,true));return Foundation.watchMath(c);}
    function draw(){
      const n=snapshot.program.n,prepared=[{w:1,v:snapshot.state}],locals=Array.from({length:n},(_,q)=>local(ens,q)),global=whole(ens),selectedState=locals[wire];
      const representative=global.dominant?.v,approximate=!!representative&&ens.length>1;
      const split=representative?displayedPartition(representative,wire):null;
      root.dataset.globalPurity=purityValue(global);root.dataset.selectedPurity=purityValue(selectedState);root.dataset.checkpoint=snapshot.step;
      if(split)root.dataset.entangled=String(split.entangled);else delete root.dataset.entangled;
      stepLabel.textContent="Checkpoint "+snapshot.step+" / "+snapshot.steps+" · "+n+(n===1?" qubit":" qubits")+" · "+(measured?"after the measurement below":"before measurement")+". Bit strings read left to right: "+Array.from({length:n},(_,q)=>"q"+q).join(" ")+".";
      stateText.replaceChildren(el("h3",measured?"Joint state now":"Joint state at this checkpoint"));
      if(representative){
        if(approximate){
          const other=ens.find(branch=>branch!==global.dominant);
          stateText.append(para("Nearly pure. The ket below approximates the dominant branch. The other branch has probability "+schmidtNum(other.w)+" and is included in the density matrix."));
        }
        stateText.append(stateDisplay(representative,n,approximate));
      }
      else{
        stateText.append(para("Mixed state: no single ket describes it. This experiment's ensemble is:"));
        ens.forEach(({w,v},i)=>{
          const weight=ens.length===2&&num(w)==="1"?"1 − "+schmidtNum(ens[1-i].w):schmidtNum(w);
          stateText.append(para("Weight "+weight+" on the projector onto this state:"),stateDisplay(v,n));
        });
      }
      const selected=[wire,...(n>1?[partner]:[])];spheres.replaceChildren();
      Foundation.registerEvidence(root,()=>[
        Foundation.circuitSummary(n,snapshot.sequence),stepLabel.textContent,
        "Selected q"+wire+(n>1?"; compare q"+partner:"")+"; measurement basis "+basis+".",
        purity?"Whole register purity: "+purityText(global)+"; "+selected.map(q=>"q"+q+" purity: "+purityText(locals[q])).join("; "):
          n===1?"One wire: no other subsystem to entangle with.":
          "q"+wire+" | rest: "+(split.entangled?"entangled":"separable at this precision")+". Schmidt amplitudes: "+split.amplitudes.map(schmidtNum).join(", ")+"; weights: "+split.weights.map(schmidtNum).join(", ")+".",
        record
      ].join("\n"));
      selected.forEach(q=>{const c=el("section"),plot=el("div");c.append(el("h3","q"+q+" · local state"),plot,para("Bloch (x, y, z) = ("+locals[q].r.map(num).join(", ")+"). "+(purity?"Purity = "+purityText(locals[q]):"Arrow length = "+num(Math.hypot(...locals[q].r)))+"."));spheres.append(c);BlochPlot.draw(plot,{vector:locals[q].r,label:"q"+q+" reduced state"});});
      otherSelect.replaceChildren(...Array.from({length:n},(_,q)=>q).filter(q=>q!==wire).map(q=>new Option("q"+q,q)));otherSelect.value=partner;
      otherSelect.parentElement.hidden=n<2;partnerButton.disabled=n<2;status.textContent=record;
      verdict.replaceChildren();data.replaceChildren();matrices.replaceChildren();explanation.replaceChildren();
      if(purity){
        const description=global.mixed?"mixed":approximate?"nearly pure":"pure";
        verdict.append(el("h3","Whole register purity: "+(approximate?"≈ ":"")+purityText(global)+" · "+description),para("Prepared register: purity 1. Selected q"+wire+" now: "+purityText(selectedState)+" ("+(selectedState.mixed?"mixed":"pure at this precision")+"). Global and local purity answer different questions."));
        data.append(table(["Wire","Purity before","Purity now","Local state now"],locals.map((x,q)=>["q"+q,purityText(measured?local(prepared,q):x),purityText(x),x.mixed?"mixed":"pure"])));
        const d=2**n,indices=Array.from({length:Math.min(d,8)},(_,i)=>i),rows=matrixBlock(ens,indices);
        matrices.append(matrix(rows,n<=3?"Current joint density matrix":"Current joint density matrix: first 8 × 8 block"),matrix([locals[wire].matrix.slice(0,2),locals[wire].matrix.slice(2)],"Reduced density matrix of q"+wire));
        matrices.append(para("Joint row/column labels: "+indices.map(i=>"|"+K().display.bits(i,n)+"⟩").join(", ")+". "+(n>1?"As in the amplitude list, q0 is the leftmost bit and changes fastest. ":"")+(d>8?"This is a submatrix, not a normalized smaller state. The purity score uses the entire register.":"Local rows/columns: |0⟩, |1⟩.")));
        const trace=String.raw`\operatorname{Tr}(\rho_{q_`+wire+String.raw`}^2)`;
        if(selectedState.mixed&&num(selectedState.purity)==="1"){
          explanation.append(equation("1-"+trace+"\\approx "+asTex(selectedState.deficit)),para("The purity is just below 1. The difference is small enough to disappear when the matrix entries are rounded, so we show it separately."));
        }else{
          const terms=selectedState.matrix.map(([re,im])=>re*re+im*im);
          explanation.append(equation(trace+"\\approx "+terms.map(num).join("+")+"\\approx "+num(selectedState.purity)),para("These four terms are the squared magnitudes of ALL entries of the local matrix, including coherence. Squaring only diagonal probabilities would mistake a superposition for a mixture."));
        }
        explanation.append(el("pre","# NumPy: for any normalized density matrix rho\npurity = np.trace(rho @ rho).real\n# Equivalent for Hermitian rho:\npurity = np.sum(np.abs(rho) ** 2)\n# Current whole register: "+purityText(global)+"\n# Current q"+wire+": "+purityText(selectedState)));
      }else{
        verdict.append(el("h3",n===1?"One wire: no other subsystem to entangle with":split.entangled?"q"+wire+" is entangled with the remaining wires":"q"+wire+" factors from the remaining wires at this precision"),
          para(n===1?"Add a second wire and a suitable interaction.":
            "Schmidt amplitudes (rounded): "+split.amplitudes.map(schmidtNum).join(" and ")+". Their squares are the Schmidt weights: "+split.weights.map(schmidtNum).join(" and ")+". "+
            (split.entangled?"The second amplitude is nonzero, so both terms are needed.":"The second amplitude is below the Schmidt rank threshold. Other wires may still be entangled with each other.")));
        data.append(table(["Wire versus rest","Second Schmidt amplitude","Larger weight","Smaller weight","Entangled?"],Array.from({length:n},(_,q)=>{
          const s=q===wire?split:displayedPartition(representative,q);
          return ["q"+q+" | rest",schmidtNum(s.amplitudes[1]),...s.weights.map(schmidtNum),s.entangled?"yes":"no"];
        })));
        if(n>1){
          const rows=predictions(representative,basis,wire,partner).map(({first,second,joint,independent,conditional})=>[
            outcome(first)+", "+outcome(second),schmidtNum(joint),schmidtNum(independent),
            conditional===null?"Impossible first result":schmidtNum(conditional)
          ]);
          explanation.append(el("h3","Readout predictions in "+basis+": q"+wire+" then q"+partner),table(["Results","Joint probability","If independent","Partner probability given first result"],rows),
            para("The last column divides each joint probability by the total for that first result. The table keeps outcomes resolved in either order, even if they are too rare to sample in this order. An impossible first result has no probability at this precision."),
            para("Correlations help interpret the circuit, but classical mixtures can also be correlated; the pure-state Schmidt test above is the entanglement check used here."));
        }
      }
    }
    const bench=Foundation.mountCircuit(host,{program:purity?examples.superposition:examples.partial,maxQubits:10,maxOps:128,onUpdate:s=>{
      const sig=JSON.stringify([s.program,s.step]);snapshot=s;if(sig===signature)return;signature=sig;
      wire=Math.min(wire,s.program.n-1);partner=s.program.n===1?0:Math.min(partner,s.program.n-1);if(partner===wire&&s.program.n>1)partner=(wire+1)%s.program.n;
      for(const [c,value] of [[qSelect,wire],[otherSelect,partner]]){c.replaceChildren(...Array.from({length:s.program.n},(_,q)=>new Option("q"+q,q)));c.value=value;}reset();
    }});
    for(const [name,label] of [...(purity?[["superposition","One-qubit superposition"]]:[]),["product","Independent rotations"],["partial","Unequal entanglement"],["phase","Controlled phase"],["ghz","Three-wire example"],["bell","Bell pair (special case)"]])buttons.append(button(label,()=>bench.set(examples[name])));
    return {destroy:()=>bench.destroy()};
  }
  return {mount,whole,globalPurity,local,partition,matrixBlock,stateDisplay,predictions,examples};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=StateLessons;
