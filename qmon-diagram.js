"use strict";
const QMonDiagram=(()=>{
  const titles=["Original prefix","Read 1","Reset target","Replay 1","Expected basis","Read 2","Reset for reuse","Replay 2","Original tail"];
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  const button=(text,run)=>{const b=el("button",text);b.type="button";b.onclick=run;return b;};
  const fmt=x=>Number(x.toPrecision(5)).toString();
  const gateText=e=>e.op.g.toUpperCase()+"("+e.q.map(q=>"q"+q).join(", ")+(e.op.a===undefined?"":"; "+CircuitEditor.angleText(e.op.a))+ ")";
  function diagram(host,width,events,{names,reads=false,onSelect=()=>{}}={}){
    const ns="http://www.w3.org/2000/svg",svg=(tag,attrs={},text)=>{const e=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));if(text!=null)e.textContent=text;return e;};
    const w=Math.max(680,148+events.length*78),h=100+52*(width+(reads?2:0)),y=q=>68+52*q,x=i=>138+78*i;
    const fig=el("figure",null,"qmon-complete-diagram"),root=svg("svg",{width:w,height:h,viewBox:`0 0 ${w} ${h}`,role:"img","aria-label":reads?"Candidate (CUT) with complete QMon instrumentation and two classical read bits":"Reference circuit with backward causal-cone gates highlighted"});
    const viewport=el("div",null,"qmon-diagram-scroll"),labels=svg("g");viewport.tabIndex=0;viewport.setAttribute("aria-label","Scrollable circuit diagram");viewport.append(root);
    fig.append(el("figcaption",reads?"Candidate (CUT): original prefix > measure ec[0] > reset > CUT replay 1 > expected basis > measure ec[1] > reset target/helpers > CUT replay 2 > original tail. Click an instruction.":"Reference: trace backward from the chosen checkpoint. These source indices select the candidate's actual gates for forward replay."),viewport);host.append(fig);
    labels.append(svg("rect",{x:0,y:32,width:104,height:h-32,fill:"#112c53"}));
    for(let q=0;q<width;q++){root.append(svg("line",{x1:110,x2:w-20,y1:y(q),y2:y(q),class:"qmon-wire"}));labels.append(svg("text",{x:10,y:y(q)+4,class:"qmon-wire-label"},names?.[q]||"q"+q));}
    if(reads)for(let c=0;c<2;c++){
      for(const d of [-2,2])root.append(svg("line",{x1:110,x2:w-20,y1:y(width+c)+d,y2:y(width+c)+d,class:"qmon-classical"}));
      labels.append(svg("text",{x:10,y:y(width+c)+4,class:"qmon-wire-label"},"ec["+c+"]"));
    }
    let lastPhase=-1;
    const groups=events.map((e,i)=>{
      if(e.phase!==undefined&&e.phase!==lastPhase){root.append(svg("line",{x1:x(i)-37,x2:x(i)-37,y1:12,y2:h-20,class:"qmon-separator"}));lastPhase=e.phase;}
      const group=svg("g",{role:"button",tabindex:0,"data-instruction":i+1,"data-phase":e.phase,"data-kind":e.kind,"aria-label":"Instruction "+(i+1)+": "+(e.kind==="gate"?gateText(e):e.kind),class:"qmon-instruction"});
      group.append(svg("rect",{x:x(i)-35,y:32,width:70,height:h-48,rx:5,class:"qmon-selection"}));
      group.append(svg("text",{x:x(i),y:24,"text-anchor":"middle",class:"qmon-index"},i+1));
      if(e.source!==undefined)group.append(svg("text",{x:x(i),y:h-5,"text-anchor":"middle",class:"qmon-source"},"G"+(e.source+1)));
      if(e.kind==="measure"){
        const cy=y(e.q[0]);group.append(svg("rect",{x:x(i)-23,y:cy-18,width:46,height:36,rx:5,class:"qmon-read"}),svg("path",{d:`M${x(i)-14} ${cy+8} a14 14 0 0 1 28 0 M${x(i)} ${cy+8} l10 -18`,class:"qmon-dial"}),svg("path",{d:`M${x(i)} ${cy+18} V${y(width+e.bit)-5} m-4 -6 l4 6 l4 -6`,class:"qmon-record"}));
      }else if(e.kind==="reset"||e.kind==="basis"){
        const cy=y(e.q[0]);group.append(svg("rect",{x:x(i)-27,y:cy-18,width:54,height:36,rx:5,class:e.kind==="reset"?"qmon-reset":"qmon-gate"}),svg("text",{x:x(i),y:cy+4,"text-anchor":"middle",class:"qmon-symbol"},e.kind==="reset"?"|0⟩":"Uq†"));
        group.append(svg("text",{x:x(i),y:cy+32,"text-anchor":"middle",class:"qmon-source"},e.kind==="reset"?"reset":"basis"));
      }else{
        const op=e.op,ys=op.q.map(y),target=ys.at(-1),isControl=["cx","cz","cp","ccx"].includes(op.g);
        if(ys.length>1)group.append(svg("line",{x1:x(i),x2:x(i),y1:Math.min(...ys),y2:Math.max(...ys),class:"qmon-control-line"}));
        if(op.g==="swap")ys.forEach(cy=>group.append(svg("path",{d:`M${x(i)-9} ${cy-9} l18 18 m0 -18 l-18 18`,class:"qmon-control-line"})));
        else{
          if(isControl)ys.slice(0,-1).forEach(cy=>group.append(svg("circle",{cx:x(i),cy,r:5,class:"qmon-control"})));
          if(op.g==="cz")group.append(svg("circle",{cx:x(i),cy:target,r:5,class:"qmon-control"}));
          else if(op.g==="cx"||op.g==="ccx")group.append(svg("circle",{cx:x(i),cy:target,r:14,class:"qmon-gate"}),svg("path",{d:`M${x(i)-10} ${target} h20 M${x(i)} ${target-10} v20`,class:"qmon-plus"}));
          else{group.append(svg("rect",{x:x(i)-28,y:target-18,width:56,height:36,rx:5,class:"qmon-gate"}),svg("text",{x:x(i),y:target+(op.a===undefined?4:-3),"text-anchor":"middle",class:"qmon-symbol"},op.g.toUpperCase()));
            if(op.a!==undefined)group.append(svg("text",{x:x(i),y:target+12,"text-anchor":"middle",class:"qmon-angle"},CircuitEditor.angleText(op.a,3)));
          }
        }
      }
      group.onclick=()=>onSelect(i+1);group.onkeydown=ev=>{if(["Enter"," "].includes(ev.key)){ev.preventDefault();onSelect(i+1);}};root.append(group);return group;
    });
    root.append(labels);viewport.onscroll=()=>labels.setAttribute("transform","translate("+viewport.scrollLeft+",0)");
    return {mark(selected,included){
      groups.forEach((g,i)=>{g.classList.toggle("qmon-active",selected===i+1);g.classList.toggle("qmon-in-cone",Boolean(included?.has(i)));g.classList.toggle("qmon-outside",Boolean(included&&!included.has(i)&&selected!==i+1));});
      if(selected){viewport.scrollLeft=Math.max(0,x(selected-1)-viewport.clientWidth/2);viewport.onscroll();}
    },figure:fig};
  }
  function candidates(host,program,{onStep,onSelect}){
    // FigureView registers .board as a live circuit view without cloning its editor.
    const fig=el("figure",null,"qmon-complete-diagram board qmon-scan-figure"),board=el("div",null,"qmon-scan-board");
    fig.append(el("figcaption","Live reference circuit"),el("p","Same gates, wires and parallel columns as the reference above. Scan in numbered gate order. Blue dots mark separable reference checkpoints; red dots mark entangled reference checkpoints. Unscanned gates have no result yet. Reference eligibility does not imply that the candidate is separable. Highlighted reference path indices select the candidate's own gates for replay."),board);host.append(fig);
    const groups=CircuitEditor.columns(program.ops);
    return {update(stop,records,selected){
      CircuitEditor.mount({root:board,palette:null,n:program.n,ops:program.ops,step:stop,edit:false,onStep});
      const cone=selected?.eligible?new Set(QMonLesson.cone(program.ops,selected.stop,selected.wire).indices):null;
      board.querySelectorAll('.ke-stage[data-from]').forEach(g=>{
        g.classList.toggle('qmon-cone-gate',Boolean(cone?.has(Number(g.dataset.from))));
        g.classList.toggle('qmon-outside-cone',Boolean(cone&&!cone.has(Number(g.dataset.from))));
      });
      board.querySelectorAll(".qmon-candidate").forEach(dot=>dot.remove());
      for(const row of records){
        const column=groups.findIndex(group=>group.includes(row.index)),dot=button("",()=>{});
        dot.className="qmon-candidate";dot.dataset.eligible=row.eligible;dot.dataset.schmidtCheckpoint=row.stop+":"+row.wire;
        dot.style.setProperty("--qmon-wire",row.wire);dot.setAttribute("aria-label","After G"+row.stop+" q"+row.wire+": "+(row.eligible?"Eligible":"Not eligible"));
        dot.setAttribute('aria-pressed',String(selected?.stop===row.stop&&selected?.wire===row.wire));
        dot.onclick=e=>{e.stopPropagation();onSelect(row);};dot.onkeydown=e=>e.stopPropagation();
        board.querySelector('.ke-column[data-column="'+column+'"]').append(dot);
      }
    },figure:fig};
  }
  function trace(host,reference,candidate,p){
    const t=QMonLesson.pathTrace(reference.ops,p.stop,p.wire),box=el("section",null,"qmon-path");box.dataset.qmonPath="";
    box.append(el("h3","Which gates prepared this qubit?"),el("p","Start at q"+p.wire+" just after G"+p.stop+". Follow that wire backward. At a multi-qubit gate, also follow each other input wire backward from before that gate. Mark the union of these paths, remove duplicate gate indices, then replay in increasing gate order. This structural search does not decide whether an error exists."));
    const nav=el("div",null,"sp-actions"),slider=el("input"),label=el("output"),detail=el("div",null,"sp-diagnosis"),board=el("div");slider.type="range";slider.min=0;slider.max=t.events.length;slider.value=0;slider.setAttribute("aria-label","Backward trace visit");
    let at=0,pic;const prev=button("Previous path visit",()=>show(at-1)),next=button("Next path visit",()=>show(at+1));
    const show=value=>{
      at=Math.max(0,Math.min(t.events.length,value));slider.value=at;prev.disabled=at===0;next.disabled=at===t.events.length;
      const included=new Set(t.events.slice(0,at).map(e=>e.source)),e=t.events[at-1];label.textContent="Visited "+at+" / "+t.events.length;
      pic?.mark(e?e.source+1:0,included);
      detail.replaceChildren(el("h4",e?"Visit G"+(e.source+1)+" along q"+e.wire:"Start at the checkpoint"),el("p",e?
        (e.first?"Mark this gate for replay. ":"This gate is already marked; do not replay it twice. ")+(e.branches.length?"It connects to "+e.branches.map(q=>"q"+q).join(", ")+". Trace their earlier preparation too; a control's input can affect the target even if it is not changed by the gate.":"This one-qubit gate lies on the current backward path. Continue earlier on this wire."):
        "The selected location is after G"+p.stop+" on q"+p.wire+". No earlier gates have been marked yet. Use Next path visit."),
        el("p","Marked source gates in forward replay order: "+([...included].sort((a,b)=>a-b).map(i=>"G"+(i+1)).join(", ")||"none yet")+". Gates outside the marked cone are not copied into replay."));
    };
    nav.append(prev,slider,next,label,button("Show complete cone",()=>show(t.events.length)));box.append(nav,board,detail);host.append(box);
    pic=diagram(board,reference.n,reference.ops.map((op,i)=>({kind:"gate",op,q:op.q,source:i})),{onSelect:s=>{const i=t.events.findIndex(e=>e.source===s-1);if(i>=0)show(i+1);else detail.replaceChildren(el("p","G"+s+" is outside this checkpoint's causal cone. It remains in the original program, but is not replayed."));}});slider.oninput=()=>show(+slider.value);show(0);
  }
  function complete(host,reference,candidate,settings){
    const walk=QMonLesson.instrument(reference,candidate,settings),p=walk.plan,box=el("section",null,"qmon-complete");box.dataset.qmonComplete="";
    box.append(el("h3","Reconstructed Candidate (CUT)"),el("p","Actual candidate gates and angles, not inverses or reference replacements. Target: q"+p.wire+"; fresh helper qubits: "+p.scratch.length+". Original non-target wires are untouched during replay."));
    const nav=el("div",null,"sp-actions"),slider=el("input"),caption=el("output"),jump=el("div",null,"sp-actions"),board=el("div"),inspection=el("details",null,"qmon-details"),detail=el("div",null,"sp-diagnosis");inspection.append(el("summary","Selected instruction: state and classical records"),detail);detail.setAttribute("aria-live","polite");slider.type="range";slider.min=0;slider.max=walk.events.length;slider.value=0;slider.setAttribute("aria-label","Instrumented instruction");
    let at=0,pic;const prev=button("Previous instruction",()=>show(at-1)),next=button("Next instruction",()=>show(at+1));
    function show(value,inspect=true){
      if(inspect)inspection.open=true;
      at=Math.max(0,Math.min(walk.events.length,value));slider.value=at;prev.disabled=at===0;next.disabled=at===walk.events.length;caption.textContent="Instruction "+at+" / "+walk.events.length;pic?.mark(at);
      const e=walk.events[at-1],state=walk.frames[at];let explanation="Every original and helper qubit starts in |0⟩. Neither extra classical bit has a measurement record yet.";
      if(e?.kind==="gate")explanation=(e.phase===3||e.phase===7?"Replay source G"+(e.source+1)+" from the CUT on the mapped wires: ":"Execute original CUT G"+(e.source+1)+": ")+gateText(e)+". "+CircuitWorkbench.describeGate(e.op.g,e.op.a).purpose;
      if(e?.kind==="measure")explanation="Measure q"+p.wire+" in Z and store the outcome in ec["+e.bit+"]. "+(e.bit===0?"This samples the incoming state before reconstruction.":"The previous basis rotation makes 0 the expected-state outcome; a 1 rejects that condition.")+" The state below averages over all recorded outcomes, not one chosen shot.";
      if(e?.kind==="reset")explanation="Reset q"+e.q[0]+" to |0⟩. "+(e.q[0]===p.wire?"This erases the measured target's current state; replay is still needed to restore its preparation.":"This helper must be reset before reuse in the second replay.")+" The ec[0] and ec[1] records are retained.";
      if(e?.kind==="basis")explanation="Apply Uq dagger derived from the expected reference state. It maps that state to |0⟩; it does not prepare a replacement state. This changes the basis of the second read, which is not generally X.";
      const noise=QMonLesson.displayBound(reference,candidate,p.stop,e?.phase===8);
      detail.replaceChildren(el("h4",e?titles[e.phase]+" / "+(e.kind==="gate"?gateText(e):e.kind):"Before the first instruction"),el("p",explanation),
        el("p","After this instruction, q"+p.wire+" ensemble Bloch vector = ("+state.bloch.map(x=>fmt(Math.abs(x)<=noise?0:x)).join(", ")+"); "+("purity = "+QMonLesson.formatRetention(state.purity,noise)).replace("= ≈","≈ ")+"."),
        el("p",state.reads.map((v,i)=>"ec["+i+"]: "+(v===null?"not yet measured":"P(record = 1) = "+fmt(v<=noise**2?0:v))).join("; ")+". Reset does not erase these records."));
      if(e?.kind==="basis"){
        const m=p.basis.matrix,rows=[0,4].map(r=>[0,2].map(c=>QuantumMath.scalar(Ket.format.complex(m[r+c],m[r+c+1]))));
        detail.append(QuantumMath.math(QuantumMath.matrix(rows),"Expected-state basis rotation",true));
      }
      jump.querySelectorAll("button").forEach((b,i)=>b.setAttribute("aria-pressed",String(e?.phase===i)));
    }
    for(let phase=0;phase<9;phase++){
      const last=walk.events.findLastIndex(e=>e.phase===phase),b=button(titles[phase],()=>show(last+1));
      b.disabled=last<0;if(last<0)b.title="No instructions in this stage for the selected checkpoint.";jump.append(b);
    }
    nav.append(prev,slider,next,caption);box.append(board,jump,nav,inspection);host.append(box);
    const names=Array.from({length:p.width},(_,q)=>q<p.n?"q"+q:"eq"+(q-p.n)+" (q"+q+")");
    pic=diagram(board,p.width,walk.events,{names,reads:true,onSelect:show});slider.oninput=()=>show(+slider.value);show(0,false);
  }
  return {trace,complete,candidates};
})();
