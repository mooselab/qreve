"use strict";

// Teaching metadata is derived from the built circuit. Fault slots never add idle
// gates, and shot results always come from simulation, not from the syndrome table.
const QecTeaching = (() => {
  const keys=["bit-syndrome","repetition-recovery","phase-repetition","four-qubit-detection","bit-repetition","shor-code"];
  const ibm="https://quantum.cloud.ibm.com/learning/en/courses/foundations-of-quantum-error-correction/correcting-quantum-errors/repetition-codes";
  const detection="https://quantum.cloud.ibm.com/learning/en/courses/tools-for-quantum-advantage/error-correction-i";
  const supports=key=>keys.includes(key);
  const values=l=>Object.fromEntries(l.design.fields.map(f=>[f.key,f.value]));
  const wires=text=>[...String(text).matchAll(/q([0-9]+)/g)].map(m=>+m[1]);
  const mask=qs=>qs.length?qs.sort((a,b)=>a-b).map(q=>"q"+q).join("+"):"None";
  function pct(p){
    const rounded=(100*Math.min(1,p)).toFixed(2);
    if(rounded==="0.00"&&p>0)return (100*p).toExponential(3)+"%";
    if(rounded==="100.00"&&p<1-16*Number.EPSILON)return ">99.99%";
    return rounded+"%";
  }
  function recoverySummary(joint,gateCount=0){
    // Sum the failure outcomes directly: 1 - P(0) can erase a small residual.
    let [success,failure]=marginal(joint,[0]);
    // Square the accumulated amplitude roundoff bound, not the pass threshold.
    const floor=(8*(gateCount+1)*Number.EPSILON)**2;
    if(failure<=floor)[success,failure]=[1,0];
    else if(success<=floor)[success,failure]=[0,1];
    const verdict=failure<1e-10?"This chosen input passes within the numerical tolerance (failure probability below 1e-10).":"This chosen input is not fully restored.";
    const chance=success>0.99995&&failure>=1e-10?">99.99%":pct(success);
    return "Simulated P(q0=0): "+chance+". Failure P(q0=1): "+pct(failure)+". "+verdict;
  }
  const circuitViews=new WeakMap();
  const phaseLabels={prepare:"PREPARE",encode:"ENCODE",fault:"FAULT",check:"CHECK",decode:"DECODE",recover:"RECOVER",test:"VERIFY"};
  function circuitLayout(ops,bands){
    const phases=[];
    for(const band of bands){
      const last=phases.at(-1);
      if(last&&last.kind===band.kind&&last.to===band.from)last.to=band.to;
      else phases.push({kind:band.kind,label:phaseLabels[band.kind]||band.label,from:band.from,to:band.to,columns:[]});
    }
    for(const phase of phases){
      const occupied=[];
      for(let i=phase.from;i<phase.to;i++){
        const lo=Math.min(...ops[i].q),hi=Math.max(...ops[i].q);
        // Preserve order across the full drawn span, not just the control/target wires.
        let column=0;
        for(let q=lo;q<=hi;q++)column=Math.max(column,occupied[q]||0);
        (phase.columns[column]??=[]).push(i);
        for(let q=lo;q<=hi;q++)occupied[q]=column+1;
      }
    }
    return phases;
  }
  function mount(options){
    const {root,ops,step,bands,faultRegion,edit}=options;
    const guided=!edit&&faultRegion?.grouped&&bands?.length;
    root.classList.toggle("qec-layered",!!guided);
    CircuitEditor.mount(options);
    if(!guided){circuitViews.delete(root);return;}
    const track=root.querySelector(".ke-track"),initial=track.querySelector(".ke-initial");
    let view=circuitViews.get(root);
    if(view?.initial!==initial){
      const focused=track.contains(document.activeElement)?document.activeElement:null;
      const phases=circuitLayout(ops,bands),contents=[initial],phaseColumns=[];
      const gates=new Map([...track.querySelectorAll(".ke-stage[data-from]")].map(el=>[Number(el.dataset.from),el]));
      const banks=[...track.querySelectorAll(".ke-fault-bank")];
      for(const [p,phase] of phases.entries()){
        const columns=phase.kind==="fault"?banks:phase.columns.map(group=>{
          const col=node("div",null,"ke-column");
          col.setAttribute("role","group");
          col.setAttribute("aria-label",phase.label+": gates "+group.map(i=>i+1).join(", "));
          col.append(node("span",group.map(i=>i+1).join(", "),"ke-number"));
          for(const i of group){
            const el=gates.get(i),op=ops[i],lo=Math.min(...op.q),hi=Math.max(...op.q);
            el.querySelector(".ke-number")?.remove();el.querySelector(".ke-band-label")?.remove();
            el.style.setProperty("--ke-low",lo);el.style.setProperty("--ke-height",hi-lo+1);
            for(const mark of el.querySelectorAll("[style]")){
              const row=mark.style.getPropertyValue("--ke-row");
              if(row!=="")mark.style.setProperty("--ke-row",Number(row)-lo);
            }
            if(group.length>1){
              const number=node("span","G"+(i+1),"ke-gate-index");
              if(i+1>=10)number.classList.add("ke-long-index");
              number.style.setProperty("--ke-row",op.q.at(-1)-lo);number.setAttribute("aria-hidden","true");el.append(number);
            }
            col.append(el);
          }
          return col;
        });
        columns.forEach((col,c)=>{
          col.dataset.band=phase.kind;col.dataset.qecPhase=p;
          if(c===0){
            col.dataset.qecPhaseStart="";col.style.setProperty("--qec-phase-columns",columns.length);
            col.append(node("span",phase.label,"qec-phase-label"));
          }
          if(c===columns.length-1)col.dataset.qecPhaseEnd="";
        });
        phaseColumns.push({phase,columns});contents.push(...columns);
      }
      // Reuse the editor's buttons, listeners and gate indices; only their visual containers change.
      track.replaceChildren(...contents);
      root.classList.add("ke-layered");
      focused?.focus({preventScroll:true});
      view={initial,phaseColumns,step:null};circuitViews.set(root,view);
    }
    for(const {phase,columns} of view.phaseColumns){
      const active=step>phase.from&&step<=phase.to;
      columns.forEach(col=>col.dataset.qecActive=String(active));
    }
    if(view.step!==step){
      const selected=track.querySelector('[aria-current="step"]'),viewport=root.querySelector(".ke-viewport");
      if(selected){
        const box=selected.getBoundingClientRect(),bounds=viewport.getBoundingClientRect(),left=initial.getBoundingClientRect().right;
        if(selected===initial)viewport.scrollLeft=0;
        else if(box.left<left)viewport.scrollLeft+=box.left-left;
        else if(box.right>bounds.right)viewport.scrollLeft+=box.right-bounds.right;
      }
      view.step=step;
    }
  }
  const faultNames=items=>[...new Set(items.map(item=>item.g.toUpperCase()))].join(" or ");
  function describe(l){
    if(!supports(l.key))return null;
    if(l.teaching)return l.teaching;
    const v=values(l),bit=l.key==="bit-syndrome",majority=l.key==="repetition-recovery",phase=l.key==="phase-repetition",detector=l.key==="four-qubit-detection";
    const xs=bit?wires(v.fault):majority?v.fault.startsWith("X")?wires(v.fault):[]:wires(v.xFault);
    const zs=majority?v.fault.startsWith("Z")?[0]:[]:bit?[]:wires(v.zFault);
    const prep=bit?l.circuitStory.steps[0].at:majority?1+(Number(v.phase)!==0?1:0):l.stages[0].step;
    const encoded=prep+(phase?5:detector?6:2),end=encoded+xs.length+zs.length;
    const items=[];
    for(const [g,qs,offset] of [["x",xs,0],["z",zs,xs.length]]){
      if(g==="z"&&bit)continue;
      if(l.protectedFault&&g!==l.protectedFault)continue;
      const count=majority&&g==="z"?1:detector?4:3;
      for(let q=0;q<count;q++)items.push({g,q,at:qs.includes(q)?encoded+offset+qs.indexOf(q):null});
    }
    const selected=[...xs.map(q=>"X on q"+q),...zs.map(q=>"Z on q"+q)].join("; ")||"No injected errors";
    const checked=detector?[4,5]:majority?null:[3,4],testWire=majority||phase?0:null;
    const error=phase?zs:xs,[a,b,c]=[0,1,2].map(q=>Number(error.includes(q)));
    const syndrome=detector?String(xs.length%2)+String(zs.length%2):String(a^b)+String(b^c);
    const steps=[];
    function block(from,to,kind,title,text){steps.push({from,to,kind,title,text});}
    block(0,prep,"prepare","Prepare the information to protect",bit?"Prepare "+"|"+v.state+"> on q0. All other wires start in |0>. This is the input, not an error.":detector?"q0 and q1 start with the two logical inputs chosen below. q2 and q3 are encoding workspace; q4 and q5 will hold the alarms.":"RY("+v.theta+" degrees) sets the weights of |0> and |1>; RZ("+(v.phase||v.phi)+" degrees) sets their relative phase. Together these gates prepare the input |psi>. We will undo them only at the end to test recovery.");
    block(prep,encoded,"encode","Encode, without copying an unknown state",phase?"Two CNOTs form alpha|000> + beta|111>. H on each data wire changes this to alpha|+++> + beta|--->. Now a Z error swaps a + and a -.":detector?"The first two CNOTs put the input parity in q2. H on q3 followed by three CNOTs pairs every branch with its bitwise complement. Both checks are now guaranteed to return 0 in the absence of faults.":"CNOT q0 to q1, then q0 to q2, maps alpha|0> + beta|1> to alpha|000> + beta|111>. The amplitudes remain one shared quantum state; these are not three independent copies.");
    block(encoded,end,"fault","Inject a deliberate error",selected+". Click the marked "+faultNames(items)+" slots in the circuit to toggle errors. These gates model damage after encoding, not recovery.");
    if(majority){
      block(end,end+2,"check","Compare both neighbours with q0","The two CNOTs store q0 XOR q1 in q1 and q0 XOR q2 in q2. They do not measure the original bit. These are working bits for the majority circuit, not the adjacent-pair syndrome from the previous page.");
      block(end+2,end+3,"recover","Take the majority coherently","CCX flips q0 only if BOTH neighbours disagree with it. If q0 was the one bad bit, flip it back; if q1 or q2 was bad, keep q0. This works on both branches of a superposition without measuring them.");
      block(end+3,l.ops.length,"test","Verify that the original state returned","Undo RZ, if present, then undo RY on q0. If recovery returned the input |psi>, this inverse preparation maps it to |0>. Measure q0: success means 0, not that the original input was 0. q1 and q2 may retain the error information.");
    }else if(phase){
      block(end,end+4,"check","Read the first X-basis disagreement","Apply H on q3, CNOT q3 to q0, CNOT q3 to q1, then H on q3. q3 records 0 for matching +/− labels and 1 for different labels, without reading alpha or beta.");
      block(end+4,end+8,"check","Read the second X-basis disagreement","Repeat with q4 and data q1, q2. Measuring q3 q4 now gives 00, 10, 11 or 01. It identifies a single Z error, just as the bit code identified a single X error.");
      block(end+8,end+13,"decode","Decode back to one logical carrier","H on all data wires changes back to the Z basis. The inverse encoding CNOTs return the logical information to q0. This decoding alone already handles a single error on q1 or q2; an error originally on q0 still needs a flip.");
      block(end+13,end+16,"recover","Apply the X-basis majority decision","After H and decoding, the first X-basis label is on q0 as 0 or 1. Syndrome 10 means both other labels disagreed with it: flip q0; otherwise keep it. X on q4, CCX(q3,q4;q0), X on q4 implements this rule. These X gates are recovery operations, not injected bit-flip faults.");
      block(end+16,l.ops.length,"test","Check the recovered state, separately from the syndrome","Undo the original RZ and RY preparation, then measure q0. Correct recovery gives q0=0. q3 q4 still records the earlier error: a Z on q1 gives 11, not 00. The two outputs answer different questions.");
    }else{
      block(end,end+(detector?4:2),"check",detector?"Check even Z-basis parity":"Compare q0 with q1",detector?"Four CNOTs toggle q4 for each data 1. Even parity returns q4=0. A single X changes the parity, so q4=1 flags an error.":"CNOT q0 to q3, then q1 to q3, writes their XOR into q3. 0 means equal, 1 means different. Both encoded branches give the same parity, so the check does not reveal the stored logical bit.");
      block(end+(detector?4:2),l.ops.length,"check",detector?"Check the sign under flipping all data":"Compare q1 with q2",detector?"H on q5, controlled X on each data wire, then H on q5 tests XXXX. q5=0 means sign +1; q5=1 means sign -1. A single Z changes this sign. Read q4 q5 as two alarms, not a wire address.":"CNOT q1 to q4, then q2 to q4, writes their XOR into q4. Read q3 q4 left to right. This page ends at detection; it does not apply the correction from the table.");
    }
    const title=bit?"Find an X error without reading the data":majority?"Recover the input with a quantum majority vote":phase?"Turn a phase error into a detectable disagreement":"Detect damage; do not guess a correction";
    return {key:l.key,bit,majority,phase,detector,v,xs,zs,prep,encoded,selected,syndrome,checked,testWire,title,steps,
      faultRegion:{start:encoded,end,items,grouped:true},bands:steps.map(s=>({...s,label:({prepare:"INPUT",encode:"ENCODE",fault:"FAULT",check:"CHECK",decode:"DECODE",recover:"RECOVER",test:"TEST"})[s.kind]})),
      referenceOps:[...l.ops.slice(0,encoded),...l.ops.slice(end)]};
  }
  function toggle(l,g,q,draft={}){
    const v={...values(l),...draft},m=describe(l);
    if(!m.faultRegion.items.some(x=>x.g===g&&x.q===q))throw Error("Invalid fault slot.");
    const field=m.bit||m.majority?"fault":g==="x"?"xFault":"zFault";
    let qs=wires(v[field]);
    if(m.majority&&!v.fault.toLowerCase().startsWith(g))qs=[];
    qs=qs.includes(q)?qs.filter(w=>w!==q):[...qs,q];qs.sort((a,b)=>a-b);
    v[field]=m.majority?(qs.length?g.toUpperCase()+" on "+qs.map(w=>"q"+w).join(" and "):"None"):mask(qs);
    return l.design.build(v);
  }
  const readable=text=>String(text).replace(/\balpha\b/g,"α").replace(/\bbeta\b/g,"β").replace(/\bpsi\b/g,"ψ").replace(/\|([^<>\s]{1,10})>/g,(_,s)=>"|"+s.replace(/-/g,"−")+"⟩");
  const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=readable(text);if(cls)e.className=cls;return e;};
  function formula(tex,label){return Foundation.watchMath(QuantumMath.tex(tex,label,true));}
  function card(title,text,cls){const e=node("section",null,"qec-card "+(cls||""));e.append(node("h3",title),node("p",text));return e;}
  function table(headers,rows){
    const wrap=node("div",null,"qec-table"),t=node("table"),head=node("thead"),hr=node("tr"),body=node("tbody");
    headers.forEach(x=>hr.append(node("th",x)));head.append(hr);
    rows.forEach(r=>{const tr=node("tr");r.forEach((x,i)=>{const cell=node(i?"td":"th",x);if(!i)cell.scope="row";tr.append(cell);});body.append(tr);});
    t.append(head,body);wrap.append(t);
    return Foundation.watchMath(wrap);
  }
  function majorityModel(m){
    const faults=m.phase?m.zs:m.xs,labels=m.phase?["+","−"]:["0","1"];
    return [0,1].map(input=>{
      const bits=[0,1,2].map(q=>input^Number(faults.includes(q))),vote=Number(bits.reduce((a,b)=>a+b,0)>=2);
      return {input,encoded:labels[input].repeat(3),received:bits.map(b=>labels[b]),vote:labels[vote],decoded:vote,correct:vote===input};
    });
  }
  function majorityFailure(p){
    if(!Number.isFinite(p)||p<0||p>1)throw Error("Use a probability between zero and one.");
    return 3*p*p*(1-p)+p*p*p;
  }
  function majorityPanel(m){
    const panel=node("section",null,"qec-majority"),phase=m.phase,rows=majorityModel(m),faults=phase?m.zs:m.xs;
    panel.append(node("div","Majority voting","eyebrow"),node("h3",phase?"Two matching +/− labels win":"Two matching bits win"),node("p",phase?"Z swaps |+> and |->. Count matching labels in the X basis, not the measured 0/1 outcomes in the Z basis. H later maps the winning + or − label back to 0 or 1.":"The original logical 0 is encoded as 000, and logical 1 as 111. After one X fault, two labels still agree. Recover the value that appears at least twice."));
    panel.append(formula(phase?"\\alpha|0\\rangle+\\beta|1\\rangle\\longmapsto\\alpha|+++\\rangle+\\beta|---\\rangle":"\\alpha|0\\rangle+\\beta|1\\rangle\\longmapsto\\alpha|000\\rangle+\\beta|111\\rangle","Encode an arbitrary logical input"),node("p","α and β are arbitrary amplitudes with |α|² + |β|² = 1. The vote must preserve both components and their relative phase, not just recover a classical bit."));
    panel.append(node("p","Your current pattern: "+m.selected+". The two rows below follow the two components of the SAME superposition; they are not two measured outcomes.","qec-selection"));
    const branches=node("div",null,"qec-vote-branches");
    rows.forEach((r,i)=>{
      const branch=node("article",null,"qec-vote-branch"),bits=node("div",null,"qec-vote-bits");branch.dataset.correct=String(r.correct);
      r.received.forEach((v,q)=>{const chip=node("span",null,"qec-vote-bit");chip.dataset.fault=String(faults.includes(q));chip.append(node("small","q"+q),node("b",v));bits.append(chip);});
      branch.append(node("h4",(i?"β":"α")+" component: |"+r.encoded+">"),node("small","After the selected faults"),bits,node("p","Majority: "+r.vote+". Decoded q0: "+r.decoded+". "+(r.correct?"Original label recovered.":"Wrong logical label: the majority was flipped.")));branches.append(branch);
    });
    panel.append(branches,node("h4","How the circuit votes without reading the data"),node("p","q3 compares q0 with q1; q4 compares q1 with q2. A 1 means different. Syndrome 10 means q0 differs from BOTH other labels, so the decoder flips q0. For 00, 11 or 01 it keeps q0. The comparisons and controlled gates apply this decision to both components coherently; they never measure which component carries α or β."),formula("\\operatorname{majority}(a,b,c)=a\\oplus[(a\\oplus b)(a\\oplus c)]","Flip the first label only when both neighbours disagree"),node("p",phase?"Here a, b, c mean X-basis labels, with + encoded as 0 and − as 1. The X gates on check wire q4 implement a control on zero during recovery; they are not X faults.":"Here a, b, c are the Z-basis labels after the faults. The syndrome-controlled recovery and decoding together implement this majority rule."));
    panel.append(node("p",faults.length<=1?"Both components keep their original labels, so the decoder recovers α|0> + β|1>. Work wires may retain the error record.":"With two or three faults, BOTH majority decisions are wrong. The decoded state is α|1> + β|0>, not the intended α|0> + β|1>. Some special inputs, such as |+>, can hide this logical error.",faults.length<=1?"qec-selection":"qec-warning"));
    return panel;
  }
  function introduction(root,m){
    root.replaceChildren();root.hidden=false;root.className="qec-introduction";
    root.append(node("div","Understand the idea before the circuit","eyebrow"),node("h2",m.title));
    const why=m.combined?"The first code protects against X; the second protects against Z. A real error can contain both. The Shor code combines those two ideas: three blocks of three data qubits protect one logical input, then a fixed decoder restores it.":m.detector?"A single qubit can suffer an X (bit flip), a Z (phase flip), or both. Can we at least raise an alarm without measuring the stored information? Four data qubits and two check qubits let us do that. This is an error detector, not a repair circuit.":m.phase?"A bit-flip code misses a Z error: it changes a relative sign, not the Z-basis bit values. To protect against this different fault, change the encoding basis. We want the original amplitudes AND their relative phase back.":"Reading the three data qubits would reveal their bits, but destroy an unknown superposition. Instead, encode one qubit across three wires and ask only which pairs disagree. The check reveals an error, not the logical information.";
    root.append(node("p",why,"qec-lead"));
    const grid=node("div",null,"qec-concepts");
    if(m.combined){
      grid.append(card("Outer code: protect relative phase","First encode across the leaders q0, q3 and q6 in the X basis, just like the phase-flip repetition code. A phase error changes one block's sign."),card("Inner codes: protect bit values","Then encode each leader into three physical qubits, just like the bit-flip repetition code. Correct X errors within each block before correcting the phase error across the three leaders."),card("What success looks like","One X and one Z can be repaired together, whether on the same wire or on different wires. X plus Z on one wire is Y up to phase. After recovery and inverse preparation, q0 should always read 0.","qec-goal"));
      root.append(grid);
      const blocks=node("div",null,"qec-blocks");
      for(const [i,qs] of [[1,[0,1,2]],[2,[3,4,5]],[3,[6,7,8]]])blocks.append(card("Block "+i,qs.map(q=>"q"+q).join("  ")+" · leader q"+qs[0]));
      const encoded=node("p","The encoded input is ");
      encoded.append(QuantumMath.tex("\\alpha|0_L\\rangle+\\beta|1_L\\rangle","alpha times logical zero plus beta times logical one"),". No amplitudes are copied or measured during recovery.");
      root.append(blocks,formula("|0_L\\rangle=\\left(\\frac{|000\\rangle+|111\\rangle}{\\sqrt{2}}\\right)^{\\otimes3},\\quad |1_L\\rangle=\\left(\\frac{|000\\rangle-|111\\rangle}{\\sqrt{2}}\\right)^{\\otimes3}","Shor codewords: three plus blocks for logical zero, three minus blocks for logical one"),encoded);
      root.append(table(["Try this error pattern","Bit recovery","Phase recovery","Expected final test"],[["None","No correction needed","No correction needed","q0 = 0"],["X on q4","Repair middle block","No phase error","q0 = 0"],["Z on q4","No bit error","Repair middle block's phase","q0 = 0"],["X and Z on q4","Repair middle block","Repair middle block's phase","q0 = 0"],["X on q1 and Z on q7","Repair first block","Repair last block's phase","q0 = 0"]]));
      root.append(node("p","This is correction, not just an alarm. The general guarantee is any single-qubit error; this code also corrects one X plus one Z on different wires. Arbitrary multiple errors are NOT guaranteed. Try X on q0 and q1, or Z on q0 and q3, to explore failure cases. Special inputs can hide a logical error.","qec-warning"));
    }else if(m.detector){
      const c=card("The rule for a valid encoding","Every valid code state has even Z parity and sign +1 under flipping all four wires. The two checks test these rules, not the individual data values.");
      c.append(formula("Z_0Z_1Z_2Z_3|\\psi_L\\rangle=|\\psi_L\\rangle,\\quad X_0X_1X_2X_3|\\psi_L\\rangle=|\\psi_L\\rangle","Both stabilizer checks have eigenvalue plus one"));grid.append(c);
      grid.append(card("Expected result","With no fault, q4 q5 = 00. One X gives 10; one Z gives 01; X and Z on the same data wire (Y up to phase) gives 11. Any nonzero result means reject or flag that shot."));
      grid.append(card("What it cannot tell you","The same single-X alarm occurs on every data wire: it cannot locate the error. Two X errors may give 00 and escape detection. Do not apply a guessed correction.","qec-warning"));
    }else{
      const c=card("Start with classical repetition","Store 0 as 000 and 1 as 111. If one bit flips, two still agree: 010 votes for 0, while 101 votes for 1. Two flips can mislead the majority.");
      c.append(formula(m.phase?"\\alpha|0\\rangle+\\beta|1\\rangle\\longmapsto\\alpha|+++\\rangle+\\beta|---\\rangle":"\\alpha|0\\rangle+\\beta|1\\rangle\\longmapsto\\alpha|000\\rangle+\\beta|111\\rangle","Encode one superposition, not three independent copies"));
      grid.append(c);
      const p=card(m.phase?"Use the same idea in the X basis":"Ask about agreement, not the stored bit",m.phase?"Z exchanges |+> and |->. H exchanges the X and Z bases, so the same two parity checks can diagnose one Z error. Apply Z again on the indicated encoded wire to undo it.":m.majority?"Compare both neighbours with q0. Flip q0 only when both disagree with it. Reversible CNOT and Toffoli gates perform this vote without reading the data, preserving the two branch amplitudes.":"Check q0 against q1, and q1 against q2. Each auxiliary bit is 0 for agreement and 1 for disagreement. Both branches give the same checks, so alpha and beta are not read out.");
      if(m.phase)p.append(formula("HZH=X,\\qquad Z|+\\rangle=|-\\rangle,\\quad Z|-\\rangle=|+\\rangle","A phase flip becomes a bit flip in the other basis"));
      grid.append(p,card("Define success before running",m.bit?"No error: syndrome 00. One X on q1: syndrome 11, identifying q1 under the one-X assumption. This first page only detects; recovery is the next experiment.":"Recovery should return the original input state, not necessarily |0>. For a measurable test, undo its preparation AFTER recovery. An intact input then gives q0=0 on every ideal shot.","qec-goal"));
    }
    if(!m.combined)root.append(grid);
    if(m.bitCode||m.phase){
      const link=node("a","Explore majority voting and the error-rate curve");link.href="#lab=majority-voting";
      const note=node("p",null,"qec-selection");note.append(link,node("span",". The separate submodule explains why one fault is corrected, why two can defeat the vote, and how logical error probability changes with p."));root.append(note);
    }
    if(!m.detector&&!m.majority&&!m.combined){
      root.append(node("h3","The decoder's decision, assuming at most one error"),node("p","Read each syndrome from left to right as q3 q4. A syndrome is an error record, not a data value."));
      root.append(table(["Injected error","q3: first pair","q4: second pair","Syndrome q3 q4","Repair the encoded data"],[["None","0: agree","0: agree","00","Do nothing"],["q0","1: disagree","0: agree","10",(m.phase?"Z":"X")+" on q0"],["q1","1: disagree","1: disagree","11",(m.phase?"Z":"X")+" on q1"],["q2","0: agree","1: disagree","01",(m.phase?"Z":"X")+" on q2"]]));
      root.append(node("p",m.phase?"This code corrects one Z, not an arbitrary error. X faults are invisible to these checks. Two Z faults can imitate a different single Z.":"The guarantee is only for at most one X, with ideal encoding, checks and recovery. A Z error is not detected; two X errors can imitate a different single X.","qec-warning"));
    }
    if(m.majority){
      root.append(node("h3","Why the Toffoli implements the vote"),node("p","Let a, b, c be the data bits just after the error. The CNOTs leave a on q0 and store a XOR b on q1 and a XOR c on q2. CCX changes a only when both stored values are 1. It therefore computes the majority without measuring the data."),formula("a\\oplus[(a\\oplus b)(a\\oplus c)]=\\operatorname{majority}(a,b,c)","Reversible majority rule"),table(["Data before decoding (q0 q1 q2)","Disagreements (q1 q2)","Action on q0","Recovered bit"],[["000 / 111","00","Keep q0","0 / 1"],["100 / 011","11","Flip q0","0 / 1"],["010 / 101","10","Keep q0","0 / 1"],["001 / 110","01","Keep q0","0 / 1"]]));
      root.append(node("p","This coherent majority circuit uses three wires rather than separate check ancillas. It restores any input after one X, but does not correct arbitrary errors.","qec-warning"));
      const more=node("details"),summary=node("summary","Why majority vote reduces the error rate");more.append(summary,node("p","Suppose the three physical bits flip independently with probability p, and the encoder and decoder are ideal. The majority is wrong only when at least two bits flip."),formula("P_{\\mathrm{logical}}=3p^2(1-p)+p^3=3p^2-2p^3","Logical bit-flip probability"),node("p","At p=0.10, the failure probability falls from 10% to 2.8%. This helps for p below 1/2, but does not protect against phase errors, correlated faults, or faulty recovery gates."));root.append(more);
    }
    if(m.majority||m.phase||m.bitCode||m.combined)root.append(node("p","Simulation scope: ideal gates, coherent recovery and final measurements, plus an inverse-preparation test. This is not a dynamic hardware circuit or a fault-tolerant implementation.","qec-scope"));
  }
  function references(root,m){
    root.replaceChildren();root.hidden=!m;if(!m)return;
    const details=node("details",null,"qec-source"),a=node("a",m.combined?"The 9-qubit Shor code":m.detector?"Error correction I: Detection and post-selection":"Repetition codes");
    a.href=m.combined?"https://quantum.cloud.ibm.com/learning/en/courses/foundations-of-quantum-error-correction/correcting-quantum-errors/shor-code":m.detector?detection:ibm;a.target="_blank";a.rel="noopener noreferrer";
    details.append(node("summary","References"),a);root.append(details);
  }
  function render(root,l,step,onStep){
    const m=describe(l);root.hidden=!m;root.replaceChildren();if(!m)return;
    root.append(node("div","Follow the implementation","eyebrow"),node("h2","What each part of this circuit does"),node("p","Current experiment: "+m.selected+". Data: q0"+(m.combined?"–q8":m.detector?"–q3":"–q2")+". "+(m.checked?"Check wires: "+m.checked.map(q=>"q"+q).join(", ")+".":m.combined?"After decoding, q0 is the output and q1–q8 retain work/error information.":"q0 is the recovered output; q1 and q2 are working wires."),"qec-selection"));
    const cards=node("div",null,"circuit-story-steps");
    m.steps.forEach((s,i)=>{
      const c=card((i+1)+". "+s.title,s.text);c.dataset.active=step>s.from&&step<=s.to;c.dataset.stage=s.kind||"";
      const range=s.to===s.from?"No gate needed":s.to===s.from+1?"Gate "+s.to:"Gates "+(s.from+1)+"–"+s.to;
      const b=node("button","Inspect this stage");b.type="button";b.onclick=()=>onStep(s.to);c.append(node("small",range),b);cards.append(c);
    });root.append(cards);
    const output=card("Before you press Run",m.combined?"Compare the no-fault reference with your selected X/Z pattern. Read q0 AFTER recovery and inverse preparation. For one X and one Z, both batches should give 0 on every ideal shot. Do not demand all nine wires be zero: the other wires can retain an error record.":m.detector?"The no-fault reference should give q4 q5=00. Your selected pattern predicts "+m.syndrome+". A 1 flags damage, but does not identify a wire. The simulator computes the outcome from the gates.":m.bit?"The no-fault reference should give q3 q4=00. Your selected X pattern predicts "+m.syndrome+". With two or three X errors, the single-error interpretation is no longer reliable.":m.phase||m.bitCode?"Expect two separate results: q3 q4 records the error ("+m.syndrome+" for this pattern); q0 tests recovery after inverse preparation. For no error or one "+(m.phase?"Z":"X")+" of the protected type, q0 should be 0 even when the error record is nonzero.":"The no-fault reference and any single-X case should give q0=0 after the test. With two X errors or a Z fault, this can fail. One passing input alone does not prove the code corrects every input.","qec-goal");root.append(output);
  }
  function marginal(data,qs){const p=Array(2**qs.length).fill(0);data.forEach((v,i)=>{const j=qs.reduce((n,q,k)=>n+(((i>>q)&1)<<k),0);p[j]+=v;});return p;}
  function renderResults(root,l,result){
    const m=describe(l),reference=ExperimentDesign.simulate({n:l.n,ops:m.referenceOps,readout:result.readout,captureJoint:true},result.shots);
    const counts=result.counts,N=result.shots;
    const p=SimulatorModel.displayMarginal(result.joint,result.readout,l.ops.length);
    const referenceP=SimulatorModel.displayMarginal(reference.joint,result.readout,m.referenceOps.length);
    root.replaceChildren(node("h3","No-fault reference versus your selected errors"),node("p","Two independent batches of "+N+" ideal shots ("+(2*N)+" total). Both use the same input, encoder and checks. Only the injected faults are removed in the reference. This is not a noisy-hardware run."),node("p","Read left to right: "+result.readout.map(q=>"q"+q).join(" ")+". Frequency = counts / shots."));
    const rows=counts.map((c,i)=>[Ket.display.bits(i,result.readout.length),pct(referenceP[i]),reference.counts[i]+" / "+N,pct(reference.counts[i]/N),pct(p[i]),c+" / "+N,pct(c/N)]);
    const hist=node("div",null,"qec-histogram");hist.setAttribute("aria-label","Observed frequencies: blue reference, red selected errors");
    counts.forEach((c,i)=>{if(!c&&!reference.counts[i]&&p[i]<1e-10&&referenceP[i]<1e-10)return;const r=node("div",null,"qec-bar-row");r.append(node("b",Ket.display.bits(i,result.readout.length)));for(const [kind,value] of [["reference",reference.counts[i]/N],["faulted",c/N]]){const track=node("div",null,"qec-bar-track"),bar=node("span",pct(value));bar.style.setProperty("--qec-frequency",100*value+"%");bar.dataset.kind=kind;track.append(bar);r.append(track);}hist.append(r);});
    root.append(node("p","Blue: no-fault reference. Red: selected errors. Bars show sampled frequencies, not prefilled answers."),hist,table(["Outcome","Reference exact P","Reference counts","Reference frequency","Selected exact P","Selected counts","Selected frequency"],rows));
    if(m.testWire!==null){
      const observed=marginal(result.fullCounts,[0])[0],base=marginal(reference.fullCounts,[0])[0];
      root.append(card("Recovery test: did this input return?","After inverse preparation, q0=0 occurred "+observed+" / "+N+" times ("+pct(observed/N)+"). No-fault reference: "+base+" / "+N+". "+recoverySummary(result.joint,l.ops.length)+" This is an overlap test for this input, not proof for all possible inputs.","qec-test-result"));
      if(m.phase||m.bitCode)root.append(node("p","The q0 recovery test and the q3 q4 error record are marginals of the SAME shots. An error record such as 11 can coexist with 100% recovery: the record describes what happened before correction."));
    }
    if(m.detector){const observed=marginal(result.fullCounts,[4,5])[0];root.append(card("Detection decision",(N-observed)+" / "+N+" shots raised an alarm; "+observed+" / "+N+" passed both checks. Passing does not prove no logical error: even-weight fault patterns can escape. This experiment never applies a repair.","qec-warning"));}
    if(m.bit)root.append(card("What the result means",l.answer,"qec-goal"));
    root.hidden=false;return reference;
  }
  return {supports,describe,faultNames,toggle,introduction,references,render,renderResults,marginal,majorityModel,majorityFailure,majorityPanel,circuitLayout,mount,recoverySummary};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=QecTeaching;
