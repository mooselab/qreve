"use strict";

const CircuitWorkbench = (() => {
  const K = typeof module !== "undefined" && module.exports ? require("./engine.js") : Ket;
  const Layout = typeof module !== "undefined" && module.exports ? require("./editor.js") : CircuitEditor;
  const copy = p => ({n:p.n, ops:p.ops.map(op => ({...op,q:[...op.q]})), ...(p.title===undefined ? {} : {title:p.title})});
  function integer(value,min,max,message) {
    if (!Number.isInteger(value) || value<min || value>max) throw new RangeError(message);
    return value;
  }
  function caps({maxQubits=10,maxOps=128}={}) {
    integer(maxQubits,1,K.MAX_QUBITS,"Invalid workbench qubit limit.");
    integer(maxOps,0,K.MAX_OPS,"Invalid workbench gate limit.");
    return {maxQubits,maxOps};
  }
  const gateLimit=maxOps=>"This workbench allows at most "+maxOps+(maxOps===1?" gate.":" gates.");
  function validate(p,limits) {
    const {maxQubits,maxOps}=caps(limits);
    if (!p || !Array.isArray(p.ops)) throw new TypeError("Provide a program with a qubit count and a gate list.");
    integer(p.n,1,maxQubits,maxQubits===1?"This workbench uses exactly 1 qubit.":"Choose 1 to "+maxQubits+" qubits.");
    if (p.ops.length>maxOps) throw new RangeError(gateLimit(maxOps));
    if (p.title!==undefined && typeof p.title!=="string") throw new TypeError("Program title must be text.");
    for (const op of p.ops) {
      if (!op || !Object.hasOwn(K.arity,op.g) || !Array.isArray(op.q)) throw new TypeError("Choose a supported gate and its wires.");
      if (new Set(op.q).size!==op.q.length) throw new RangeError("Each operand needs a different wire. Check the control(s) and target.");
    }
    K.check(p.n,p.ops);
    return {...(p.title===undefined ? {} : {title:p.title}),n:p.n,ops:p.ops.map(({g,q,a,column})=>({
      g,q:[...q],...(K.rotated.includes(g)?{a}:{}),...(Number.isInteger(column)&&column>=0?{column}:{})}))};
  }
  const gap=(p,i)=>integer(i,0,p.ops.length,"Choose a gap on the circuit.");
  const index=(p,i)=>integer(i,0,p.ops.length-1,"Select a numbered gate first.");
  function insert(p,i,op,limits) {
    gap(p,i);
    return validate({...p,ops:[...p.ops.slice(0,i),op,...p.ops.slice(i)]},limits);
  }
  function replace(p,i,op,limits) {
    index(p,i);const ops=p.ops.slice();
    const group=Layout.columns(p.ops).find(g=>g.includes(i));
    if(group.some(j=>j!==i&&Layout.overlaps(p.ops[j],op)))throw Error("This edit would overlap another gate in the same column. Move the gate into a new column first.");
    ops[i]={...op,...(p.ops[i].column===undefined?{}:{column:p.ops[i].column})};
    return validate({...p,ops},limits);
  }
  function replaceInPlace(p,i,g,angle,limits) {
    index(p,i);const op=p.ops[i];
    if(K.arity[g]!==op.q.length)throw Error("Choose a replacement with the same number of wires ("+op.q.length+").");
    return replace(p,i,makeGate(g,op.q.at(-1),op.q.slice(0,-1),angle??op.a??"pi/2"),limits);
  }
  function remove(p,i,limits) {
    index(p,i);
    return validate({...p,ops:p.ops.filter((_,k)=>k!==i)},limits);
  }
  const destination=(from,slot)=>slot-Number(slot>from);
  // The dragged end is the target. Dropped on one of the gate's control wires, it exchanges
  // that control and the target (as the editor's preview shows); elsewhere the controls stay.
  const retarget=(q,target)=>[...q.slice(0,-1).map(c=>c===target?q[q.length-1]:c),target];
  function move(p,from,slot,target,limits) {
    index(p,from);gap(p,slot);
    const ops=p.ops.slice(),[op]=ops.splice(from,1);
    // Slots refer to the original drawing, before the dragged gate is lifted.
    ops.splice(destination(from,slot),0,{...op,q:retarget(op.q,target)});
    return validate({...p,ops},limits);
  }
  function resize(p,n,limits) {
    integer(n,1,caps(limits).maxQubits,"Choose a qubit count within this workbench's limit.");
    const blocked=p.ops.findIndex(op=>op.q.some(q=>q>=n));
    if (blocked!==-1) throw new RangeError("Gate "+(blocked+1)+" still uses a wire you would remove. Move or remove that gate first.");
    return validate({...p,n},limits);
  }
  function preset(name,limits) {
    switch (name) {
      case "zero": return validate({title:"Zero state",n:1,ops:[]},limits);
      case "plus": return validate({title:"Plus state",n:1,ops:[{g:"h",q:[0]}]},limits);
      case "bell": return validate({title:"Bell pair",n:2,ops:[{g:"h",q:[0]},{g:"cx",q:[0,1]}]},limits);
      default: throw new RangeError("Choose the Zero, Plus, or Bell preset.");
    }
  }
  function makeGate(g,target,controls,angle) {
    if (!Object.hasOwn(K.arity,g)) throw new RangeError("Unknown gate.");
    const q=[...controls.slice(0,K.arity[g]-1),target];
    if (!K.rotated.includes(g)) return {g,q};
    const a=typeof angle==="string" ? K.angleValue(angle) : angle;
    if (!Number.isFinite(a)) throw new RangeError("Enter a finite angle in radians, such as pi/2.");
    return {g,q,a};
  }

  function pairedPrograms(programs,limits) {
    if(!Array.isArray(programs)||programs.length!==2)throw Error("Provide a reference and a candidate circuit.");
    const [a,b]=programs.map(p=>validate(p,limits));
    if(a.n!==b.n||a.ops.length!==b.ops.length||a.ops.some((op,i)=>op.q.length!==b.ops[i].q.length||op.q.some((q,j)=>q!==b.ops[i].q[j])))
      throw Error("Paired circuits need the same qubits, gate count and operand wires at every gate. Replace gates in place with gates of the same size.");
    b.ops=b.ops.map((op,i)=>{const next={...op};delete next.column;if(a.ops[i].column!==undefined)next.column=a.ops[i].column;return next;});
    return [a,b];
  }
  // Explicit edit indices preserve gate correspondence even when gates are identical or
  // occupy a shared column. Never infer insert/delete/move from gate values.
  function pairedEdit(programs,source,next,change,limits) {
    integer(source,0,1,"Choose the reference or candidate.");
    const before=pairedPrograms(programs,limits),p=validate(next,limits),other=1-source;
    let ops=before[other].ops.map(op=>({...op,q:[...op.q]}));
    const kind=change.kind;
    if(kind==="reset")return pairedPrograms([p,p],limits);
    if(kind==="insert") {
      integer(change.index,0,ops.length,"Invalid inserted gate index.");
      if(p.ops.length!==ops.length+1)throw Error("An insertion must add exactly one shared gate.");
      ops.splice(change.index,0,p.ops[change.index]);
    } else if(kind==="remove") {
      integer(change.index,0,ops.length-1,"Invalid removed gate index.");
      if(p.ops.length!==ops.length-1)throw Error("A deletion must remove exactly one shared gate.");
      ops.splice(change.index,1);
    } else if(kind==="move") {
      integer(change.from,0,ops.length-1,"Invalid source gate index.");
      integer(change.to,0,ops.length-1,"Invalid destination gate index.");
      ops.splice(change.to,0,ops.splice(change.from,1)[0]);
    } else if(kind!=="update"&&kind!=="resize")throw Error("Unknown paired edit.");
    if(ops.length!==p.ops.length)throw Error("This edit would misalign the two circuits.");
    ops=ops.map((op,i)=>{
      const structure=p.ops[i];
      if(K.arity[op.g]!==structure.q.length)throw Error("A replacement must use the same number of wires.");
      const mapped={...op,q:[...structure.q]};delete mapped.column;
      if(structure.column!==undefined)mapped.column=structure.column;
      return mapped;
    });
    const result=[];result[source]=p;result[other]={...before[other],n:p.n,ops};
    return pairedPrograms(result,limits);
  }

  function mountPair(hosts,options={}) {
    if(hosts.length!==2)throw Error("Mount a reference and a candidate editor.");
    const limits=caps(options);let programs=pairedPrograms(options.programs,limits),destroyed=false;
    const history=[],editors=[];
    const snapshot=()=>({programs:programs.map(copy),steps:editors.map(e=>e.getStep())});
    function publish(next,steps,change,message,record=true) {
      if(destroyed)throw Error("Cannot edit a destroyed circuit pair.");
      const owned=pairedPrograms(next,limits),previous=programs;
      if(record){history.push(snapshot());if(history.length>40)history.shift();}
      programs=owned;
      editors.forEach((ed,k)=>ed.sync(programs[k],{step:Math.min(steps[k]??programs[k].ops.length,programs[k].ops.length),canUndo:history.length>0,message}));
      options.onChange?.(programs.map(copy),{...change,referenceChanged:JSON.stringify(previous[0])!==JSON.stringify(programs[0])});
    }
    function edit(source,event) {
      const next=pairedEdit(programs,source,event.program,event.action,limits);
      publish(next,[event.step,event.step],{source,kind:event.action.kind},event.message+(event.action.kind==="update"?" Gate types and angles remain independent; operand wires stay aligned.":" Structure synchronized in both circuits."));
    }
    function undo() {
      if(!history.length)return;
      const last=history.pop();publish(last.programs,last.steps,{source:null,kind:"undo"},"Undid the last edit in the circuit pair.",false);
    }
    hosts.forEach((host,k)=>editors.push(mount(host,{...options,title:options.titles?.[k]??(k?"Candidate circuit":"Reference circuit"),program:programs[k],candidate:k===1,
      onChange:null,onEdit:event=>edit(k,event),onUndo:undo,onSet:p=>publish([p,p],[p.ops.length,p.ops.length],{source:k,kind:"reset"},"Loaded the same circuit in both editors.")})));
    return {editors,get:()=>programs.map(copy),
      set:next=>publish(next,next.map(p=>p.ops.length),{source:null,kind:"load"},"Loaded aligned reference and candidate circuits."),
      replaceCandidate:p=>publish([programs[0],p],editors.map(e=>e.getStep()),{source:1,kind:"update"},"Updated Candidate only; gate positions and wires are unchanged."),
      copyReference:()=>publish([programs[0],programs[0]],editors.map(e=>e.getStep()),{source:1,kind:"copy"},"Copied Reference into Candidate."),
      destroy(){destroyed=true;history.length=0;editors.forEach(ed=>ed.destroy());}
    };
  }

  const meanings={
    h:["Hadamard","Maps |0⟩ to |+⟩ and |1⟩ to |−⟩. It also reverses those changes: H twice is the identity. Whether it creates superposition depends on the input."],
    x:["Pauli X / bit flip","Exchanges the amplitudes of |0⟩ and |1⟩. On a basis state it flips the bit; on a superposition it swaps the two amplitudes."],
    y:["Pauli Y","Maps |0⟩ to i|1⟩ and |1⟩ to −i|0⟩. It exchanges the amplitudes and changes their phases; it is not just a classical bit flip."],
    z:["Pauli Z / phase flip","Leaves the |0⟩ amplitude unchanged and negates the |1⟩ amplitude. Z probabilities stay the same, but relative phase can change: |+⟩ becomes |−⟩. On |1⟩ alone the sign is only a global phase."],
    s:["S / quarter-turn phase","Multiplies the |1⟩ amplitude by i and leaves |0⟩ unchanged. It changes relative phase without changing Z probabilities. Applying S twice gives Z."],
    t:["T / eighth-turn phase","Multiplies the |1⟩ amplitude by exp(iπ/4) and leaves |0⟩ unchanged. Applying T twice gives S. Z probabilities alone cannot reveal this phase change."],
    rx:["Rotation about X","Rotates a single-qubit Bloch vector about the X axis by the chosen angle. The output probabilities depend on both the angle and the input state."],
    ry:["Rotation about Y","Rotates a single-qubit Bloch vector about the Y axis. Starting from |0⟩, the amplitudes become cos(θ/2) for |0⟩ and sin(θ/2) for |1⟩."],
    rz:["Rotation about Z","Multiplies the |0⟩ amplitude by exp(−iθ/2) and the |1⟩ amplitude by exp(iθ/2). Z probabilities are unchanged; the relative phase changes by θ."],
    cx:["Controlled X / CNOT","Applies X to the target only in the control = 1 branch. A superposed control can become entangled with the target; this gate does not copy an arbitrary quantum state."],
    cz:["Controlled Z","Negates only the |11⟩ amplitude. The other three amplitudes are unchanged. Z probabilities do not change immediately, but later interference can reveal the new phase."],
    cp:["Controlled phase","Multiplies only the |11⟩ amplitude by exp(iθ). At θ = π it is CZ; at θ = 0 it is the identity."],
    swap:["SWAP","Exchanges the quantum states of the two wires: |01⟩ and |10⟩ swap places while |00⟩ and |11⟩ stay. It exchanges information; it does not duplicate it."],
    ccx:["Toffoli / controlled-controlled X","Applies X to the target only when both controls are 1. The controls are unchanged. It acts on all superposition branches by the same linear rule."]
  };
  function describeGate(g,angle="pi/2",wires) {
    if(!Object.hasOwn(meanings,g))throw new RangeError("Choose a supported gate.");
    const n=K.arity[g],size=2**n,indices=Array.from({length:size},(_,i)=>i);
    // Display the participating wires in ascending order, even when the control is below the target.
    const ordered=wires?.slice().sort((a,b)=>a-b);
    if(ordered && (ordered.length!==n||new Set(ordered).size!==n))throw new RangeError("Choose a different wire for each gate operand.");
    const q=wires?wires.map(w=>ordered.indexOf(w)):Array.from({length:n},(_,i)=>i);
    const op=makeGate(g,q.at(-1),q.slice(0,-1),angle);
    const labels=indices.map(i=>K.display.bits(i,n));
    const columns=indices.map(i=>{const v=new Float64Array(2*size);v[2*i]=1;return K.evolve(n,[op],v);});
    const matrix=indices.map(i=>columns.map(v=>[v[2*i],v[2*i+1]]));
    const roles=n===1?["target"]:g==="swap"?["first wire","second wire"]:n===3?["first control","second control","target"]:["control","target"];
    const axes=ordered?ordered.map((w,i)=>roles[q.indexOf(i)]+" q"+w):roles;
    return {g,name:meanings[g][0],purpose:meanings[g][1],angle:op.a,matrix,labels,roles,axes};
  }
  function mountInspector(host) {
    const doc=host.ownerDocument,M=typeof QuantumMath!=="undefined"?QuantumMath:doc.defaultView.QuantumMath;
    const el=(tag,cls)=>{const e=doc.createElement(tag);if(cls)e.className=cls;return e;};
    const detail=el("details","cwb-inspector"),summary=el("summary"),content=el("div","cwb-inspector-body"),purpose=el("p"),context=el("p","cwb-inspector-context"),matrix=el("div","cwb-gate-matrix"),order=el("p","cwb-matrix-order"),status=el("p","cwb-inspector-status");
    detail.dataset.gateInspector="";status.setAttribute("role","status");matrix.tabIndex=0;matrix.setAttribute("role","region");
    content.append(context,purpose,matrix,order,status);detail.append(summary,content);host.append(detail);detail.hidden=true;
    return {element:detail,show(g,{angle="pi/2",wires,context:where="",pending=false,open=false}={}){
      detail.hidden=false;if(open)detail.open=true;
      if(!Object.hasOwn(meanings,g)){detail.hidden=true;return;}
      summary.textContent=g.toUpperCase()+" · "+meanings[g][0]+" · purpose and matrix";
      context.textContent=where;
      if(M)M.setText(purpose,meanings[g][1].replace(/\|([01+−]+)⟩/g,"\\(|$1\\rangle\\)"));
      else purpose.textContent=meanings[g][1];
      try{
        const info=describeGate(g,angle,wires),entries=info.matrix.map(row=>row.map(([r,i])=>K.format.complex(Math.abs(r)<1e-12?0:r,Math.abs(i)<1e-12?0:i)));
        matrix.replaceChildren();matrix.dataset.gateMatrix=JSON.stringify(info.matrix);matrix.dataset.gateName=g;matrix.dataset.gateAngle=String(info.angle??"");
        matrix.setAttribute("aria-label",g.toUpperCase()+" matrix"+(info.angle===undefined?"":" at "+info.angle+" radians"));
        if(M)matrix.append(M.math(M.matrix(entries),matrix.getAttribute("aria-label"),true));
        else{const pre=el("pre");pre.textContent=entries.map(row=>"[ "+row.join("  ")+" ]").join("\n");matrix.append(pre);}
        const axes=info.axes.join(", "),scope=info.roles.length===1?"this one wire":"these "+info.roles.length+" wires";
        order.textContent="Rows = output; columns = input. Basis order: "+info.labels.map(s=>"|"+s+"⟩").join(", ")+". Read each label left to right: "+axes+". This matrix acts only on "+scope+".";
        status.textContent=(info.angle===undefined?"":"Angle = "+editorAngle(info.angle)+". ")+(pending?"Preview only. Apply changes to update the placed gate and circuit results.":"Output amplitudes = this matrix times the input amplitude column. The effect on results depends on the input and later gates.");
        detail.classList.toggle("cwb-preview",pending);
      }catch(err){matrix.replaceChildren();delete matrix.dataset.gateMatrix;order.textContent="";status.textContent=err.message+" The circuit has not changed.";}
    },hide(){detail.hidden=true;}};
    function editorAngle(a){return doc.defaultView.CircuitEditor?.angleText?.(a,6)||a+" radians";}
  }

  function mount(host,options={}) {
    const limits=caps(options);
    let program=validate(options.program ?? {n:1,ops:[]},limits), step=program.ops.length;
    let currentGate="h", wireCount=0, destroyed=false, editing=true, stageFields=step>0, picked=false, pairedUndo=false;
    const draft={controls:[0,1],angle:"pi/2"};
    let {onChange,onStep}=options;
    const history=[], subscriptions=[], doc=host.ownerDocument;
    const editor=doc.defaultView.CircuitEditor;
    if (!editor || typeof editor.mount!=="function") throw new Error("Load CircuitEditor before mounting the workbench.");
    // The frame line names an angle the way the drawn block does (π/2, or 1.23 rad).
    const angleText=a=>editor.angleText ? editor.angleText(a,6) : Number(a.toPrecision(6))+" rad";
    const el=(tag,cls,text)=>{
      const e=doc.createElement(tag);
      if(cls)e.className=cls;
      if(text!==undefined)e.textContent=text;
      return e;
    };
    function part(parent,tag,cls,text) {const e=el(tag,cls,text);parent.append(e);return e;}
    function listen(e,event,fn) {e.addEventListener(event,fn);subscriptions.push(()=>e.removeEventListener(event,fn));}
    function button(parent,text,fn) {const b=part(parent,"button","cwb-button",text);b.type="button";listen(b,"click",fn);return b;}
    function field(parent,text,tag="select") {
      const label=part(parent,"label","cwb-field");const caption=part(label,"span","",text);
      const input=part(label,tag);input.setAttribute("aria-label",text);
      return {label,caption,input};
    }
    function choices(input,values) {
      input.replaceChildren(...values.map(([v,name])=>{const o=el("option","",name);o.value=String(v);return o;}));
    }
    const panel=el("section","cwb"), title=options.title || "Circuit workbench";
    panel.setAttribute("aria-label",title);host.replaceChildren(panel);
    const header=part(panel,"header","cwb-head"), heading=part(header,"div","cwb-heading");
    part(heading,"h3","",title);
    const meta=part(heading,"span","cwb-meta");
    const modes=part(header,"div","cwb-modes");
    modes.setAttribute("role","group");modes.setAttribute("aria-label","Circuit mode");
    const inspect=button(modes,"Inspect",()=>mode(false)), editMode=button(modes,"Edit",()=>mode(true));
    const size=field(header,"Qubits");
    choices(size.input,Array.from({length:limits.maxQubits},(_,i)=>[i+1,i+1]));
    const templates=part(header,"div","cwb-templates");
    templates.setAttribute("role","group");templates.setAttribute("aria-label","Circuit presets");
    for(const [id,text] of [["zero","Zero"],["plus","Plus"],["bell","Bell"]]) {
      const b=button(templates,text,()=>apply(()=>preset(id,limits),p=>p.ops.length,"Loaded the "+text+" preset."));
      b.disabled=(id==="plus" && limits.maxOps<1) || (id==="bell" && (limits.maxQubits<2 || limits.maxOps<2));
      if(b.disabled)b.title="This preset exceeds the workbench limits.";
    }
    const tools=part(panel,"div","cwb-tools");
    const fields=part(tools,"div","cwb-fields");
    const context=part(fields,"strong","cwb-context");
    const freeGateTypes=!!options.editableGateTypes&&!options.candidate;
    const replacement=options.candidate||freeGateTypes?field(fields,options.candidate?"Replace gate with":"Gate type"):null;
    const ctrl=field(fields,"Control"), ctrl2=field(fields,"Second control"), target=field(fields,"Target"), angle=field(fields,"Angle (radians)","input");
    angle.input.type="text";angle.input.value="pi/2";angle.input.autocomplete="off";angle.input.spellcheck=false;
    const replaceBtn=button(fields,"Apply changes",()=>apply(()=>{
      const op=program.ops[step-1],g=replacement?replacement.input.value:op.g;
      if(options.candidate&&(g!==op.g||op.q.length!==2))return replaceInPlace(program,step-1,g,angle.input.value,limits);
      return replace(program,step-1,makeGate(g,+target.input.value,[+ctrl.input.value,+ctrl2.input.value],angle.input.value),limits);
    },()=>step,"Updated the selected gate.",{kind:"update"}));
    const flip=button(fields,"Swap wires",()=>apply(()=>{
      const op=program.ops[step-1];
      return replace(program,step-1,{...op,q:[...op.q].reverse()},limits);
    },()=>step,"Swapped the two operand wires.",{kind:"update"}));
    const palette=part(tools,"div","cwb-palette");
    const inspector=mountInspector(panel);
    const board=part(panel,"div","cwb-board");
    const timeline=part(panel,"div","cwb-timeline");
    const nav=part(timeline,"div","cwb-nav");
    const prev=button(nav,"Previous",()=>seek(step-1)), next=button(nav,"Next",()=>seek(step+1));
    const trace=field(timeline,"Checkpoint","input");trace.input.type="range";trace.input.min="0";trace.input.step="1";
    const commands=part(timeline,"div","cwb-commands");
    const undo=button(commands,"Undo edit",()=>{
      if(options.onUndo){if(editing)options.onUndo();return;}
      if(!editing || !history.length)return;
      const last=history.pop();commit(last.program,last.step,"Undid the last edit.",false);
    });
    const del=button(commands,"Remove selected",()=>removeAt(step-1));
    const clear=button(commands,"Clear gates",()=>apply(()=>({...program,ops:[]}),()=>0,"Cleared the gates; the wires are unchanged."));
    const frame=part(timeline,"p","cwb-frame");frame.setAttribute("aria-live","polite");
    const status=part(panel,"p","cwb-status");status.setAttribute("role","status");status.setAttribute("aria-atomic","true");

    const live=()=>!destroyed && panel.parentNode===host;
    const allWires=()=>Array.from({length:program.n},(_,i)=>i);
    function say(text,error=false) {status.textContent=text;status.classList.toggle("cwb-error",error);}
    function disarm() {
      // A separate timeline/preset action cancels a pending keyboard move just like Escape.
      board.querySelector(".ke-armed")?.dispatchEvent(new doc.defaultView.KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
    }
    function operation(g,t) {
      if(!editing)throw new Error("Switch to Edit to place gates.");
      if(program.ops.length>=limits.maxOps)throw new RangeError(gateLimit(limits.maxOps));
      if(program.n<K.arity[g])throw new RangeError(g.toUpperCase()+" needs "+K.arity[g]+" distinct wires. Increase Qubits first.");
      let preferred=draft.controls;
      if(stageFields || g!==currentGate)preferred=[...new Set([...preferred,...allWires()])].filter(w=>w>=0 && w<program.n && w!==t);
      const op=makeGate(g,t,preferred,draft.angle);
      if(new Set(op.q).size!==op.q.length)throw new RangeError("Control and target must be different wires.");
      K.check(program.n,[op]);
      return op;
    }
    function place(slot,t,g,placement) {
      let at=slot;
      apply(()=>{
        if(!placement)return insert(program,slot,operation(g,t),limits);
        const arranged=Layout.arrange(program.ops,operation(g,t),placement);at=arranged.index;
        return validate({...program,ops:arranged.ops},limits);
      },()=>at+1,"Inserted "+g.toUpperCase()+" on q"+t+".",()=>({kind:"insert",index:at}));
    }
    function removeAt(i) {
      apply(()=>remove(program,i,limits),()=>i,"Removed gate "+(i+1)+".",{kind:"remove",index:i});
    }
    // SWAP, CZ and CP treat their wires alike; for other gates, a drop on a control wire exchanges roles.
    function moved(op,t,wires) {
      const exchanged=op && !["swap","cz","cp"].includes(op.g) && op.q.slice(0,-1).includes(t) && (!wires||wires.includes(op.q.at(-1)));
      if(!exchanged&&wires?.length===2)return "Moved "+op.g.toUpperCase()+" to "+wires.map(w=>"q"+w).join(", ")+".";
      return exchanged?"Exchanged control and target: q"+t+" is now the target.":"Moved the gate to q"+t+".";
    }
    function emitStep() {if(onStep)onStep(step,copy(program));}
    function commit(p,s,message,record=true,action={kind:"reset"}) {
      if(!live())return;
      if(options.onEdit){options.onEdit({program:copy(p),step:s,message,action});return;}
      if(record){history.push({program,step});if(history.length>40)history.shift();}
      disarm();program=p;step=s;stageFields=step>0;picked=false;paint();say(message);
      if(onChange)onChange(copy(p));
      if(live() && program===p && step===s)emitStep();
    }
    function apply(edit,at,message,action={kind:"reset"}) {
      if(!live() || !editing)return;
      let p;
      try {p=edit();commit(p,at(p),message,true,typeof action==="function"?action():action);}
      catch(err) {size.input.value=String(program.n);say(err.message,true);}
    }
    function seek(s,fromDiagram=false) {
      if(!live() || s<0 || s>program.ops.length)return;
      if(!fromDiagram)disarm();
      step=s;stageFields=s>0;picked=false;paint();say(s?"Selected gate "+s+".":"Initial register, before all gates.");
      if(fromDiagram&&s)inspector.element.open=true;
      emitStep();
    }
    function mode(enabled) {
      if(editing===enabled)return;
      disarm();editing=enabled;stageFields=step>0;picked=false;paint();
      say("");
    }
    function choose(g) {
      if(!editing)return;
      currentGate=g;stageFields=false;picked=true;
      if(K.arity[g]===3 && draft.controls[0]===draft.controls[1])
        draft.controls[1]=allWires().find(i=>i!==draft.controls[0])??0;
      paint();
      inspector.element.open=true;
      say(program.n<K.arity[g]?g.toUpperCase()+" needs "+K.arity[g]+" distinct wires. Increase Qubits first.":"",program.n<K.arity[g]);
    }
    function paint() {
      if(wireCount!==program.n) {
        const options=allWires().map(i=>[i,"q"+i]);
        for(const f of [ctrl,ctrl2,target])choices(f.input,options);
        draft.controls=[0,Math.min(1,program.n-1)];
        wireCount=program.n;
      }
      size.input.value=String(program.n);
      size.input.disabled=!editing;templates.hidden=!editing||options.presets===false;tools.hidden=!editing;commands.hidden=!editing;
      inspect.setAttribute("aria-pressed",String(!editing));editMode.setAttribute("aria-pressed",String(editing));
      const op=program.ops[step-1], selected=stageFields && op, g=selected?op.g:currentGate;
      if(replacement){
        replacement.label.hidden=!selected;
        choices(replacement.input,Object.keys(K.arity).filter(name=>freeGateTypes?K.arity[name]<=program.n:K.arity[name]===K.arity[g]).map(name=>[name,name.toUpperCase()]));
        replacement.input.value=g;replacement.input.disabled=!selected||(!freeGateTypes&&K.arity[g]===3);
        replacement.input.title=freeGateTypes?"Change this gate's type and wires without moving its position or column.":"Replace this gate in Candidate only. Its position and operand wires stay unchanged.";
      }
      fields.hidden=!selected && (!picked || (K.arity[g]===1 && !K.rotated.includes(g)));
      context.textContent=selected?"Gate "+step+" · "+g.toUpperCase():"Place "+g.toUpperCase();
      ctrl.label.hidden=K.arity[g]<2;ctrl2.label.hidden=K.arity[g]<3;
      ctrl.caption.textContent=g==="swap"?"First wire":"Control";
      target.caption.textContent=g==="swap"?"Second wire":"Target";
      ctrl.input.setAttribute("aria-label",ctrl.caption.textContent);target.input.setAttribute("aria-label",target.caption.textContent);
      ctrl.input.value=String(selected && op.q.length>1?op.q[0]:draft.controls[0]);
      ctrl2.input.value=String(selected && op.q.length>2?op.q[1]:draft.controls[1]);
      target.label.hidden=!selected;
      if(selected)target.input.value=String(op.q.at(-1));
      for(const f of [ctrl,ctrl2,target])f.input.disabled=!!options.candidate&&!!selected&&op.q.length!==2;
      flip.hidden=!selected||op.q.length!==2;
      flip.textContent=g==="cx"?"Reverse CX":"Swap wires";
      angle.label.hidden=!K.rotated.includes(g);angle.input.value=selected && op.a!==undefined?String(op.a):draft.angle;
      replaceBtn.hidden=!selected;
      undo.disabled=options.onUndo?!pairedUndo:!history.length;del.disabled=!step;clear.disabled=!program.ops.length;
      trace.input.max=String(program.ops.length);trace.input.value=String(step);trace.input.disabled=!program.ops.length;
      trace.input.setAttribute("aria-valuetext","Step "+step+" of "+program.ops.length);
      prev.disabled=step===0;next.disabled=step===program.ops.length;
      meta.textContent=(program.title?program.title+" · ":"")+program.ops.length+"/"+limits.maxOps+" gates";
      frame.textContent="Step "+step+" / "+program.ops.length+" · "+(op?op.g.toUpperCase()+"("+op.q.map(q=>"q"+q).join(", ")+
        (op.a===undefined?"":"; "+angleText(op.a))+") applied":"Initial state; no gates applied");
      // exchange: move() below swaps control and target when a gate is dropped on its control wire.
      editor.mount({root:board,palette,n:program.n,ops:program.ops,step,edit:editing,exchange:true,rewire:true,gate:selected?op.g:currentGate,previewGate:operation,
        // Opt in only for Candidate. Palette replacement never retargets a placed gate.
        replacementGate:options.candidate&&picked?currentGate:undefined,
        previewReplacement:options.candidate?(i,g)=>replaceInPlace(program,i,g,draft.angle,limits).ops[i]:undefined,
        onReplace:options.candidate?(i,g)=>apply(()=>replaceInPlace(program,i,g,draft.angle,limits),()=>i+1,
          "Replaced gate "+(i+1)+" with "+g.toUpperCase()+" in Candidate only.",{kind:"update"}):undefined,
        onGate:choose,onStep:s=>seek(s,true),onInsert:place,onDelete:removeAt,onMove:(from,slot,t,placement)=>{
          let at=destination(from,slot);
          apply(()=>{
            if(!placement)return move(program,from,slot,t,limits);
            const op=program.ops[from],arranged=Layout.arrange(program.ops,{...op,q:placement.wires??retarget(op.q,t)},{...placement,from});
            at=arranged.index;return validate({...program,ops:arranged.ops},limits);
          },()=>at+1,moved(program.ops[from],t,placement?.wires),()=>({kind:"move",from,to:at}));
        }});
      showInspector();
    }
    function showInspector(){
      const op=stageFields?program.ops[step-1]:null,g=op?(replacement?.input.value??op.g):currentGate;
      const q=op?[...Array.from({length:K.arity[g]-1},(_,i)=>+(i?ctrl2:ctrl).input.value),+target.input.value]:undefined;
      const value=angle.input.value;
      let pending=!!op&&(g!==op.g||q.some((w,i)=>w!==op.q[i]));
      if(op&&K.rotated.includes(g)){try{pending||=K.angleValue(value)!==op.a;}catch(_){pending=true;}}
      inspector.show(g,{angle:value,wires:q,pending,context:op?"Selected gate "+step+" in this circuit.":"Palette preview. Drag this gate onto a wire to choose its target and position."});
    }
    function storeDraft() {
      if(!stageFields){draft.controls=[+ctrl.input.value,+ctrl2.input.value];draft.angle=angle.input.value;}
      say(options.onEdit&&stageFields&&program.ops[step-1]?.q.length===2?"Changing wires updates both circuits. A gate replacement or angle change affects only this circuit.":"");
      showInspector();inspector.element.open=true;
    }
    for(const f of [ctrl,ctrl2,target])listen(f.input,"change",storeDraft);
    listen(angle.input,"input",storeDraft);
    if(replacement)listen(replacement.input,"change",()=>{
      const g=replacement.input.value,op=program.ops[step-1];
      flip.hidden=op.q.length!==2||g!==op.g;
      if(options.candidate&&op.q.length===2){
        // A candidate-only replacement always keeps the original wires.
        ctrl.input.value=String(op.q[0]);target.input.value=String(op.q[1]);
        ctrl.input.disabled=target.input.disabled=g!==op.g;
      }
      if(freeGateTypes){
        const t=+target.input.value;
        // Keep the target and preferred controls, filling newly needed operands distinctly.
        const controls=[...new Set([+ctrl.input.value,+ctrl2.input.value,...allWires()])].filter(w=>w!==t&&w>=0&&w<program.n);
        ctrl.input.value=String(controls[0]??0);ctrl2.input.value=String(controls[1]??0);
        ctrl.label.hidden=K.arity[g]<2;ctrl2.label.hidden=K.arity[g]<3;
        ctrl.caption.textContent=g==="swap"?"First wire":"Control";
        target.caption.textContent=g==="swap"?"Second wire":"Target";
        ctrl.input.setAttribute("aria-label",ctrl.caption.textContent);target.input.setAttribute("aria-label",target.caption.textContent);
        context.textContent="Gate "+step+" · "+g.toUpperCase();
      }
      angle.label.hidden=!K.rotated.includes(g);
      if(!freeGateTypes)angle.input.value=String(op?.a??"pi/2");
      say("Preview: "+g.toUpperCase()+" replaces gate "+step+(freeGateTypes?".":" in Candidate only.")+" Click Apply changes.");showInspector();inspector.element.open=true;
    });
    listen(size.input,"change",()=>apply(()=>resize(program,Number(size.input.value),limits),()=>step,"Updated the register width.",{kind:"resize"}));
    listen(trace.input,"input",()=>seek(Number(trace.input.value)));
    paint();
    return {
      get:()=>copy(program),getStep:()=>step,
      sync(p,{step:s=p.ops.length,canUndo=false,message=""}={}) {
        const owned=validate(p,limits);integer(s,0,owned.ops.length,"Invalid paired checkpoint.");
        disarm();program=owned;step=s;pairedUndo=canUndo;stageFields=step>0;picked=false;paint();say(message);
      },
      set(p) {
        if(!live())throw new Error("Cannot set a detached workbench.");
        let owned;
        try {owned=validate(p,limits);} catch(err) {say(err.message,true);throw err;}
        if(options.onSet){options.onSet(owned);return;}
        history.length=0;disarm();program=owned;step=owned.ops.length;stageFields=step>0;picked=false;
        paint();say("Loaded program.");
      },
      destroy() {
        if(destroyed)return;
        destroyed=true;subscriptions.splice(0).forEach(off=>off());history.length=0;
        onChange=onStep=null;panel.remove();board.replaceChildren();palette.replaceChildren();
      }
    };
  }
  return {mount,mountPair,mountInspector,describeGate,edit:{validate,makeGate,insert,replace,replaceInPlace,move,remove,resize,preset,pairedPrograms,pairedEdit}};
})();
if (typeof module!=="undefined" && module.exports) module.exports=CircuitWorkbench;
if (typeof window!=="undefined") window.CircuitWorkbench=CircuitWorkbench;
