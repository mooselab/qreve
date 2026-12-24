"use strict";
const $ = id => document.getElementById(id);
const setupGuide=QReveSetup.mount($("getting-started"),$("setup-help"),$("download-local"));
const elText = (id, text) => { QuantumMath.setText($(id), text); };
const options = (values, label=String) => values.map(v=>new Option(label(v),v));
const indices = n => Array.from({length:n},(_,i)=>i);
const fixed = x => (Math.abs(x)<0.0005?0:x).toFixed(2);
const ket = (i,n) => `|${Ket.display.bits(i,n)}⟩`;
const plural = (count,word) => count+" "+word+(count===1?"":"s");
// The angle as the drawn block shows it: π/2, or 0.5 rad.
const gateName = op => op.g.toUpperCase()+(op.a===undefined?"":"("+CircuitEditor.angleText(op.a)+")");
const mitigationLabs=[
  {key:"zne",title:"Zero-noise extrapolation",short:"Zero-noise extrapolation",formula:"p(x)",method:"zne"},
  {key:"pec",title:"Probabilistic error cancellation",short:"Probabilistic error cancellation",formula:"Γ · sign",method:"pec"}
].map(({method,...item})=>({...item,module:"Quantum noise",course:true,subtitle:"Same circuit · distributions, frequencies and TVD"}));
const trainingLabs=[
  ["vqe","VQE","Optimization"],["qaoa","QAOA","Optimization"],
  ["classifier","3. Train circuit weights","Machine learning"],["kernel","5. Fit kernel coefficients","Machine learning"]
].map(([key,short,group])=>({key:"train-"+key,optimizer:key,module:group,title:short,short}));
const activities=[
  ["Foundations","qubit","Meet the qubit","Statevector and Bloch sphere","|ψ⟩"],
  ["Foundations","gates","Gates and matrices","Build a sequence, one operation at a time","U|ψ⟩"],
  ["Foundations","measurement","Measurement and collapse","One shot versus a fresh preparation","P(m)"],
  ["Foundations","entanglement","Entanglement","Build a joint state and test its separability","A | B"],
  ["Foundations","local-purity","Purity and mixed states","Density matrices and known or ignored measurements","Tr(ρ²)"],
  ["Foundations","entanglement-check","Entanglement check","Test one qubit against all the others","Schmidt decomposition"],
  ["Foundations","bell-fidelity","State fidelity","One circuit, ideal and noisy outputs","F(ρ,σ)"],
  ["Optimization","qubo-ising","QUBO & Ising","From binary decisions to a diagonal Hamiltonian",""],
  ["Quantum noise","noise-compare","Compare executions","One circuit, independent shot batches","N shots"],
  ["Quantum noise","noise-channels","Explore noise channels","An ideal state beside its noisy counterpart","ρ → ρ′"],
  ["Quantum noise","performance","Performance and fidelity","Ideal versus noisy output quality and simulation time","F"],
  ["Quantum noise","qbridge","QBridge: learned denoising","Circuit graphs, observations and backend-aware prediction","Graph + observations"],
  ["Quantum error correction","majority-voting","Majority voting","From one faulty wire to a logical error-rate curve","P(logical error)"],
  ["Software engineering","mutation","Mutation testing","Deliberately change a gate and test whether the change is detected","Test the tests"],
  ["Software engineering","assertions","Quantum assertions","Three ways to check a checkpoint","P(pass)"],
  ["Software engineering","debugging","Quantum debugging","Localize a defect before fixing it","Δ"],
  ["Software engineering","qmon","QMon","Select checkpoints, trace their preparation, measure and reconstruct","" ]
].map(([module,key,title,subtitle,formula])=>({module,key,title,short:title,subtitle,formula,course:true}));
const blank={module:"Open circuits",key:"builder",short:"Blank circuit",title:"Build a circuit",n:2,ops:[]};
// Introduce QUBO/Ising before the optimization labs; learned denoising follows ZNE and PEC.
// Sidebar and previous/next links follow the same ML order as the lesson roadmap.
const machineLearningLabs=MLTeaching.routes.map(({key})=>[...Lessons,...trainingLabs].find(l=>l.key===key));
const library = [...activities.filter(l=>l.key!=="qbridge"),...AlgorithmLessons,...SpectralLessons,...Lessons.filter(l=>l.module!=="Machine learning"&&!["local-purity","bell-fidelity","bit-syndrome","repetition-recovery","ancilla-cleanup","vqe-energy","qaoa-maxcut"].includes(l.key)),...QecCodes,...trainingLabs.filter(l=>l.module!=="Machine learning"),...machineLearningLabs,...mitigationLabs,activities.find(l=>l.key==="qbridge"),blank];
let lesson, n, ops, frames, step, inspected=0, edit=false, modified=false;
let stack=[], timer=null, noticeTimer=null, cache=new Map();
let measured=null,displayedCounts=null;
let openWorkbench=null;
// Edits require a full readout; undo should not forget a user-selected register.
let preferredRegister="full";
const circuitHost=()=>openWorkbench?$("open-circuit-workbench"):$("wires");
function disposeOpenWorkbench(){
  if(openWorkbench){
    $("guided-circuit-board").querySelector(".transport").prepend($("play"));
    $("play").classList.remove("cwb-button");
    openWorkbench.destroy();openWorkbench=null;
  }
  $("open-circuit-workbench").hidden=true;$("guided-circuit-board").hidden=false;
}
function mountOpenWorkbench(){
  const host=$("open-circuit-workbench");
  const limits={maxQubits:Ket.MAX_QUBITS,maxOps:Ket.MAX_OPS};
  const initial=CircuitWorkbench.edit.validate({n,ops},limits);
  host.hidden=false;$("guided-circuit-board").hidden=true;
  openWorkbench=CircuitWorkbench.mount(host,{title:"Your circuit",program:initial,
    ...limits,editableGateTypes:true,presets:false,
    onChange:program=>{
      stop();++simEpoch;n=program.n;ops=program.ops;step=openWorkbench.getStep();
      modified=n!==initial.n||JSON.stringify(ops)!==JSON.stringify(initial.ops);
      refreshCircuit();
    },
    onStep:position=>{stop();go(position);}
  });
  openWorkbench.sync({n,ops},{step});
  $("play").classList.add("cwb-button");
  host.querySelector(".cwb-nav").prepend($("play"));
}
const studioGateInspector=CircuitWorkbench.mountInspector($("studio-gate-inspector"));
let gateInspection="placed";
function inspectGate(source,open=false){
  if(source)gateInspection=source;
  const op=gateInspection==="placed"?ops?.[step-1]:null;
  if(!op&&!edit){studioGateInspector.hide();return;}
  studioGateInspector.show(op?.g??$("gate").value,{angle:op?.a??$("angle").value,wires:op?.q,open,
    context:op?"Gate "+step+" of this circuit. This is the operation at the selected checkpoint.":"Palette preview. The next dropped gate uses these settings; changing them does not edit existing gates."});
}
// One teaching cycle per built circuit: step, run, explain. `runs` survives a
// rebuild of the same experiment so that "change and verify" can be recognised.
let journey={key:null,runs:new Set(),stepped:false,result:null,discussed:false};
const percent = p => {
  const value=Number((100*Math.max(0,Math.min(1,p))).toPrecision(4));
  return value===100&&p<1-1e-12?">99.99%":value+"%";
};
let simEpoch=0,service={online:false,backends:[]},connection,connecting=false;
// A long notice stays up longer, and a refusal (stay) until it is closed: it may hold a command to copy.
function notice(msg,stay){
  elText("notice",msg);$("notice").hidden=false;clearTimeout(noticeTimer);
  if(!stay)noticeTimer=setTimeout(()=>{$("notice").hidden=true},Math.max(5000,70*String(msg).length));
}
// A click on it (its × is drawn by CSS) or Escape closes it at once; a drag that selects its text does not.
const hideNotice=()=>{clearTimeout(noticeTimer);$("notice").hidden=true};
let pressedAt=[0,0];   // where the pointer went down on the notice
$("notice").title="Click or press Escape to close";$("notice").onpointerdown=e=>{pressedAt=[e.clientX,e.clientY]};
$("notice").onclick=e=>{if(Math.hypot(e.clientX-pressedAt[0],e.clientY-pressedAt[1])<10||!String(getSelection()))hideNotice()};
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("notice").hidden)hideNotice()});
// A dedicated lesson must provide its own circuit instead of exporting the last workspace.
let qmonSession=null;
const exportTitle=$("export").title,exportOff="Not available on this page: this activity does not save QASM files. Export QASM saves the circuit of a page with a circuit workspace, such as an algorithm lesson, Blank circuit in Open circuits, or a training page's Inspect circuit view.";
function stop(){clearInterval(timer);timer=null;elText("play","▶  Play")}
let disposeEncodingPreview=()=>{},refreshEncodingPreview=()=>{};
function connectEncodingPreview(l){
  const host=document.querySelector('[data-ml-encoding-sphere]');
  if(l.key!=="angle-feature"||!host||typeof MLEncodingSphere==="undefined")return;
  const form=$("problem-design"),field=form.elements.namedItem("feature");
  if(!field)return;
  const mass=()=>field.value.trim()===""?NaN:Number(field.value);
  const updateField=value=>{field.value=String(value);field.dispatchEvent(new Event("input",{bubbles:true}));};
  const preview=MLEncodingSphere.mount(host,{
    mass:mass(),
    onInput:updateField,
    onCommit:value=>{
      const focused=host.contains(document.activeElement);
      if(field.value!==String(value))updateField(value);
      form.requestSubmit();
      if(focused)document.querySelector('[data-ml-encoding-sphere] input[type="range"]')?.focus({preventScroll:true});
    }
  });
  let draft=false;
  refreshEncodingPreview=()=>preview.update(mass(),{draft,circuitEdited:modified});
  // The designer invalidates every edit until it is rebuilt, even a restored value.
  const sync=()=>{draft=true;refreshEncodingPreview();};
  form.addEventListener("input",sync);form.addEventListener("change",sync);
  disposeEncodingPreview=()=>{form.removeEventListener("input",sync);form.removeEventListener("change",sync);preview.destroy();};
}
function selectLesson(l){
  setupGuide.showFor(l.key);
  disposeOpenWorkbench();
  disposeEncodingPreview();disposeEncodingPreview=()=>{};refreshEncodingPreview=()=>{};
  if($("simulator-panel"))SimulatorPanel.close($("simulator-panel"));
  stop();lesson=l;++simEpoch;
  const dedicated=!!(l.method||l.optimizer||l.course);
  $("course-panel").replaceChildren();$("course-panel").hidden=!l.course;
  $("unitary-lab").hidden=dedicated;$("mitigation-panel").hidden=!l.method;$("optimizer-panel").hidden=!l.optimizer;
  learningPath(l);LessonFrame.render($("lesson-frame"),l.key,!dedicated,l);importNotes(l);
  const frame=$("lesson-frame"),terms=frame.querySelector(".lf-terms");
  if(MLTeaching.supports(l.key)){
    MLTeaching.render(frame,l.key);
    // The custom introduction replaces the overview, not the glossary.
    if(!frame.querySelector(".lf-terms"))frame.append(terms);
    frame.hidden=false;
  }else if(QecTeaching.supports(l.key)||["majority-voting","train-classifier","train-kernel"].includes(l.key)){
    frame.replaceChildren(terms);
  }
  $("back-to-trace").hidden=!l.parentLab;
  qmonSession=null;
  $("export").disabled=dedicated;$("export").title=dedicated?exportOff:exportTitle;elText("workspace-view",moduleOf(l));
  for(const a of document.querySelectorAll('nav a:not([href="#workspace"])'))a.hidden=dedicated;
  if(dedicated){
    paintLibrary();elText("experiment-index","QReve  /  "+moduleOf(l));elText("title",l.title);
    if(l.course){
      elText("subtitle",l.subtitle);elText("formula",l.formula);
      const root=$("course-panel");
      if(l.key==="performance")SoftwarePractice.render(root,l.key);
      else if(l.key==="qbridge")QBridgeLesson.render(root,terms);
      else if(l.key==="qubo-ising")QuboIsingLesson.render(root);
      else if(l.module==="Quantum noise")NoiseStudio.render(root,l.key,service);
      else if(l.key==="majority-voting")MajorityLesson.render(root);
      else if(l.key==="entanglement-check")SchmidtView.render(root);
      else if(l.module==="Foundations")Foundation.render(root,l.key);
      else if(l.key==="qmon"){
        qmonSession=QMonLesson.render(root);
        $("export").disabled=false;
        $("export").title="Export the current Candidate (CUT) with final measurements, without the QMon monitor. In Qiskit, open it with QuantumCircuit.from_qasm_file(path): qiskit.qasm2.load(path) does not know the swap gate.";
      }
      else SoftwarePractice.render(root,l.key);
    }else if(l.method){
      elText("subtitle","Error mitigation   /   One observable, many circuit runs");elText("formula",l.formula);
      MitigationPanel.render($("mitigation-panel"),l.method);
    }else{
      OptimizationPanel.render($("optimizer-panel"),l.optimizer,(params,round,config)=>{
        const c=Optimization.circuit(l.optimizer,params,config),spec=Optimization.spec(l.optimizer,config);
        selectLesson({...c,key:l.key,module:l.module,title:spec.title+" · iteration "+round,parentLab:l,
          stages:[{step:c.ops.length,title:"Inspect the prepared state",text:spec.procedure[0]+" Parameters: "+params.map(OptimizationPanel.formatParameter).join(", ")}]});
        go(c.ops.length);$("back-to-trace").focus();$("back-to-trace").scrollIntoView({block:"center"});
      },spec=>{
        elText("subtitle","Hybrid optimization   /   "+spec.objective);
        elText("formula",spec.direction==="min"?"arg min":"arg max");
      });
    }
    return;
  }
  n=l.n;ops=moduleOf(l)==="Open circuits"?CircuitEditor.packColumns(l.ops):l.ops.map(op=>({...op,q:op.q.slice()}));
  step=0;inspected=0;stack=[];edit=l.key==="builder";modified=false;gateInspection="placed";
  if(journey.key!==l.key||l.parentLab)journey={key:l.key,runs:new Set()};
  $("solution").open=false;
  preferredRegister=l.readout&&l.readout.length<n?"lesson":"full";
  $("register").value=preferredRegister;ExperimentDesign.mount(l,selectLesson);
  $("unitary-lab").classList.toggle("qec-page",QecTeaching.supports(l.key));
  const teaching=QecTeaching.describe(l);
  $("qec-introduction").hidden=!teaching;
  if(teaching)QecTeaching.introduction($("qec-introduction"),teaching);
  QecTeaching.references($("qec-references"),teaching);
  const runCard=document.querySelector(".run-card");
  if(teaching)$("analysis").after(runCard);else $("explain-card").before(runCard);
  elText("whole-shot-location",teaching?"above":"below");
  elText("step-shot-location",teaching?"below":"above");
  buildInput();if(moduleOf(l)==="Open circuits")mountOpenWorkbench();
  refreshCircuit();classroom.newCircuit(l);connectEncodingPreview(l);
}
function refreshCircuit(){
  // States first: clearing the run repaints the journey, which must never see the
  // previous circuit's frames next to the new gates.
  frames=Ket.states(n,ops);cache.clear();inspected=Math.min(inspected,n-1);
  Object.assign(journey,{stepped:false,result:null,discussed:false});
  ExperimentDesign.clear();
  classroom.changed();
  const qs=indices(n);
  for(const id of ["qubit","control","control2"]){
    const old=$(id).value;$(id).replaceChildren(...options(qs,i=>"q"+i));
    $(id).value=old!=="" && +old<n?old:(id==="control2"&&n>1?"1":"0");
  }
  $("qubit").value=inspected;$("nqubits").value=n;
  paint();refreshEncodingPreview();
}
function editCircuit(newN,next,nextStep,custom=true){
  Ket.check(newN,next);stop();
  stack.push({n,ops,step,modified});n=newN;ops=next;step=nextStep;modified=modified||custom;
  refreshCircuit();
}
function moduleOf(item){return item.module==="Error correction"?"Quantum error correction":item.module||"Open circuits"}
// A new history entry per experiment, so the browser's Back button returns to the previous one.
// An imported file cannot be reopened from a link, so its address is #imported. The plain
// address (no #) is the first experiment, as when the site opens.
const addressOf=item=>item.key==="upload"?"#imported":"#lab="+encodeURIComponent(item.key);
function addressFor(item){
  const h=addressOf(item);
  if(location.hash!==h&&(location.hash||item!==library[0]))history.pushState(null,"",h);
}
// What the import changed in the file, shown under the title while the circuit is unedited (see paint).
function importNotes(l){
  const box=$("import-notes"),head=document.createElement("b"),list=document.createElement("ul");
  head.textContent="From the file";
  list.append(...(l.notes||[]).map(text=>{const li=document.createElement("li");li.textContent=text;return li}));
  box.replaceChildren(head,list);box.hidden=!l.notes;
}
function visit(item){
  selectLesson(item);addressFor(item);
  markNav();$("lesson-page").scrollIntoView({block:"start"});
}
function learningPath(item){
  const group=moduleOf(item),path=library.filter(l=>moduleOf(l)===group),i=path.findIndex(l=>l.key===item.key);
  const bar=$("learning-path");bar.replaceChildren();bar.hidden=i<0||path.length<2||!!item.parentLab;
  if(bar.hidden)return;
  const label=document.createElement("strong");label.textContent=group+" · "+(i+1)+" of "+path.length;bar.append(label);
  for(const [dir,sibling] of [["Previous",path[i-1]],["Next",path[i+1]]]){
    if(!sibling)continue;
    const a=document.createElement("a");a.href=addressOf(sibling);a.textContent=dir+": "+(sibling.short||sibling.title);bar.append(a);
  }
}
const libraryModules=["Foundations","Quantum algorithms","Quantum noise","Quantum error correction","Software engineering","Optimization","Machine learning","Open circuits"].filter(m=>library.some(l=>moduleOf(l)===m));
function buildQuickIndex(){
  for(const name of libraryModules){
    const entry=library.find(l=>moduleOf(l)===name);
    const a=document.createElement("a");
    a.href=addressOf(entry);a.textContent=name;
    $("module-links").append(a);
  }
}
buildQuickIndex();
function revealCurrentActivity(){
  const list=$("library"),active=list.querySelector('[aria-current="true"]');
  if(!active||list.scrollWidth<=list.clientWidth)return;
  // Only scroll the strip. scrollIntoView would also move the lesson itself.
  const box=list.getBoundingClientRect(),button=active.getBoundingClientRect();
  if(button.left<box.left||button.right>box.right)
    list.scrollLeft+=(button.left+button.right-box.left-box.right)/2;
}
window.addEventListener("resize",revealCurrentActivity);
function paintLibrary(){
  $("lab-module").replaceChildren(...options(libraryModules));$("lab-module").value=moduleOf(lesson);
  $("library").replaceChildren(...library.filter(item=>moduleOf(item)===moduleOf(lesson)).map(item=>{
    const b=document.createElement("button");b.textContent=item.short||item.title;
    b.onclick=()=>visit(item);b.setAttribute("aria-current",item.key===lesson.key);return b;
  }));
  revealCurrentActivity();
}
$("lab-module").onchange=()=>visit(library.find(item=>moduleOf(item)===$("lab-module").value));
// Rail links scroll to a part of the page; the address keeps naming the experiment (#lab=…),
// so reloading or sharing the page reopens the same experiment.
document.querySelector('nav a[href="#workspace"]').onclick=e=>{
  e.preventDefault();
  if(lesson?.course||lesson?.method||lesson?.optimizer){visit(blank);circuitHost().scrollIntoView({block:"center"});}
  else{$("workspace").scrollIntoView({block:"start"});markNav("#workspace");}
};
const homeLink=document.querySelector("a.mq-brand");
const publicHome=homeLink.href;
if(location.origin!==homeLink.origin)homeLink.href=location.pathname;
homeLink.onclick=e=>{
  if(e.button||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
  e.preventDefault();
  // Keep this tab's notes and imported circuit when returning home.
  if(location.href!==homeLink.href)history.pushState(null,"",homeLink.href);
  openLabLink();markNav();window.scrollTo(0,0);
};
$("back-to-trace").onclick=()=>{
  selectLesson(lesson.parentLab);
  const round=$("optimizer-panel").querySelector('[data-opt-history] tr[aria-current="step"] th button');
  round.focus({preventScroll:true});
  round.scrollIntoView({block:"center",inline:"center",behavior:"instant"});
};
function buildInput(){
  elText("input-error","");const input=lesson.input;if(!input)return;
  const field=document.createElement(input.kind==="select"?"select":"input");
  field.id="experiment-input";if(input.kind==="select")field.replaceChildren(...options(input.options));
  else{field.type="text";field.spellcheck=false;field.autocomplete="off";}
  field.value=input.value;$("input-wrap").replaceChildren(field);elText("input-label",input.label);elText("input-hint",input.hint||"");
}
$("configure").onsubmit=e=>{
  e.preventDefault();try{selectLesson(lesson.configure($("experiment-input").value.trim()))}
  catch(error){elText("input-error",error.message);$("experiment-input").focus()}
};
function guide(){
  const qec=!modified&&QecTeaching.describe(lesson);
  $("qec-introduction").hidden=!qec;
  if(qec){
    QecTeaching.render($("circuit-story"),lesson,step,i=>{stop();go(i)});
    elText("circuit-heading",qec.title);
    $("circuit-context").hidden=false;
    const current=qec.steps.find(s=>step>s.from&&step<=s.to);
    elText("circuit-context",step===0?"No gates have run. Start with preparation, then encode. Click a marked slot to add "+QecTeaching.faultNames(qec.faultRegion.items)+". Click it again to remove the fault.":(current?current.title+". "+current.text:"Inspect the final readout."));
  }else{
  const story=$("circuit-story"),script=!modified&&lesson.circuitStory;
  story.hidden=!script;story.replaceChildren();
  if(script){
    const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
    const heading=node("h2",script.title),purpose=node("p",script.purpose),cards=node("div");cards.className="circuit-story-steps";
    script.steps.forEach(s=>{const card=node("section"),button=node("button",s.at?"Inspect after gate "+s.at:"Inspect initial state");button.type="button";button.onclick=()=>{stop();go(s.at)};card.dataset.active=s.at===step;card.append(node("h3",s.title),node("p",s.text),button);cards.append(card);});
    const checks=node("table"),head=node("thead"),row=node("tr");["q3: q0 XOR q1","q4: q1 XOR q2","Syndrome q3 q4","Under at most one X error"].forEach(t=>row.append(node("th",t)));head.append(row);checks.append(head);const body=node("tbody");
    [["0 · same","0 · same","00","No X error"],["1 · different","0 · same","10","X on q0"],["1 · different","1 · different","11","X on q1"],["0 · same","1 · different","01","X on q2"]].forEach(values=>{const row=node("tr");values.forEach(t=>row.append(node("td",t)));body.append(row);});checks.append(body);
    const table=node("div");table.className="ml-table";table.append(checks);
    const runLink=node("button","Go to the syndrome measurement");runLink.type="button";runLink.onclick=()=>{$("register").value="lesson";$("register").dispatchEvent(new Event("change"));$("algorithm-run").scrollIntoView({block:"center"});$("algorithm-shots").focus({preventScroll:true});};
    const recovery=node("a","Continue to Repetition-code recovery");recovery.href="#lab=repetition-recovery";
    const measurement=node("section");measurement.append(node("h3","6. Measure the two check wires"),node("p","The diagram shows gates, not measurement blocks. In Run this circuit, use Experiment register (q3 q4), choose the shots, then run. Do not measure the stored data q0–q2."),runLink);cards.append(measurement);
    story.append(heading,purpose,cards,node("h3","Read the syndrome: which pair disagreed?"),node("p","Both encoded components have the same checks. The syndrome does not reveal whether the stored data is in its 000 or 111 component."),table,node("p","This circuit stops at diagnosis. Under the single-X assumption, a recovery would apply X to the identified data wire. With two X errors the syndrome can imitate a different single error; Z errors are invisible to these checks."),recovery);
  }
  elText("circuit-heading",script?"Encode → inject a fault → extract the syndrome":"Gate sequence");
  $("circuit-context").hidden=!script;
  elText("circuit-context",script?"Data: q0, q1, q2. Check wires: q3 compares q0 with q1; q4 compares q1 with q2. The X fault is deliberate. No recovery gate is applied on this page.":"");
  }
  const algorithm=!modified&&!edit&&AlgorithmLessons.layout(lesson);
  if(algorithm){
    const names={preparation:"Preparation",oracle:"Oracle",interference:"Interference",evolution:"Evolution",readout:"Readout"};
    elText("circuit-heading","Algorithm stages");
    $("circuit-context").hidden=false;
    elText("circuit-context",[...new Set(algorithm.stages.map(s=>names[s.role]))].join(" > ")+". "+algorithm.stages.at(-1).text);
  }
  const stages=modified?[]:lesson.stages||[],input=!modified&&!ExperimentDesign.recipe(lesson)&&lesson.input;
  $("configure").hidden=!input;$("guide-aside").hidden=!!input||!!ExperimentDesign.recipe(lesson);
  const active=step===0?null:stages.find(s=>s.step>=step);
  elText("stage-title",!step?"Start with the zero register":active?active.title:"Inspect the circuit");
  // An empty circuit has nothing to step through yet: say how to add the first gate.
  elText("stage-description",!ops.length?"All wires are initialized to |0⟩. This circuit has no gates yet. "+(edit?"Drag a gate from the palette onto a wire.":"Press Edit, then drag a gate onto a wire."):
    !step?(modified?"This is your edited circuit.":"All wires are initialized to |0⟩.")+" No gates or measurements have run. Step forward one gate, or jump to a checkpoint below.":
    active?(step===active.step?"Checkpoint reached. ":"Checkpoint goal (gate "+active.step+"). ")+active.text:"Inspect the ideal joint amplitudes before sampling the selected register.");
  if(openWorkbench){
    elText("stage-title","Build and run your circuit");
    if(ops.length)elText("stage-description","The example is only a starting point. Add gates from the palette, or select a placed gate to change its type, wires or angle. Remove selected gates or clear the circuit to start over. The states, measurements and QASM export below use your current circuit.");
  }
  const stops=[{step:0,title:"Preparation"},...stages.filter(s=>s.step>0)];
  $("stages").replaceChildren(...stops.map(s=>{
    const b=document.createElement("button");b.textContent=s.title;b.title="Show the state after "+plural(s.step,"gate");
    b.setAttribute("aria-current",s.step===step);b.onclick=()=>{stop();go(s.step)};return b;
  }));
}
function controls(){
  const g=$("gate").value, size=Ket.arity[g];$("ctrl-wrap").hidden=size<2;
  $("ctrl2-wrap").hidden=size<3;$("angle-wrap").hidden=!Ket.rotated.includes(g);
  $("angle").disabled=$("angle-wrap").hidden;$("undo").disabled=!stack.length;
  $("remove-gate").disabled=!step;
  $("clear").disabled=!ops.length;$("edit-tools").hidden=!edit;
  $("edit-mode").setAttribute("aria-pressed",edit);$("inspect-mode").setAttribute("aria-pressed",!edit);
}
function go(i){step=Math.max(0,Math.min(i,ops.length));gateInspection="placed";if(step)journey.stepped=true;classroom.frame();paint()}
function paint(){
  paintLibrary();controls();guide();elText("experiment-index","QReve  /  "+moduleOf(lesson));
  elText("title",lesson.title);elText("subtitle",(modified?"Edited circuit · ":"")+plural(n,"qubit")+"   /   "+plural(ops.length,"gate")+"   /   computational basis");
  $("import-notes").hidden=modified||!lesson.notes;   // they describe the file, not an edited circuit
  elText("formula",lesson.formula||({grover:"D O |ψ⟩",simon:"y · s = 0",bv:"s · x",deutsch:"Uƒ","deutsch-jozsa":"H⊗ⁿ","phase-kickback":"|+⟩ → |−⟩"}[lesson.key])||"|ψ⟩");
  const guided=!!lesson.question&&!modified;
  $("solution").hidden=!guided||!lesson.answer;
  elText("discussion-question",guided?lesson.question:"");
  elText("answer",guided?(lesson.answer||"")+(QecTeaching.supports(lesson.key)?" For the built pattern and input: "+QecTeaching.recoverySummary(Ket.probabilities(frames.at(-1)),ops.length):""):"");
  $("checkpoint").hidden=!guided||lesson.at==null;if(!$("checkpoint").hidden)elText("checkpoint","Inspect step "+lesson.at);
  $("parameter-panel").hidden=!lesson.parameter||modified||!!lesson.design;
  if(!$("parameter-panel").hidden){
    elText("parameter-name",lesson.parameter);$("parameter").value=Math.round(ops[0].a*180/Math.PI);elText("parameter-value",CircuitEditor.angleText(ops[0].a));
  }
  $("timeline").max=ops.length;$("timeline").value=step;$("prev").disabled=step===0;$("next").disabled=step===ops.length;
  $("play").disabled=!ops.length;elText("frame",`${step} / ${ops.length}`);
  drawCircuit();drawLocal();drawMatrix();drawUnitary();drawHistory();drawSamples();paintJourney();
  const spec=ExperimentDesign.recipe(lesson),prepared=!modified&&!!(spec||lesson.input);
  elText("run-summary",(modified?"Your edited circuit":spec?spec.fields.map(f=>f.label+": "+f.value).join(" · "):lesson.title)+
    " · "+plural(n,"qubit")+" · "+plural(ops.length,"gate")+" · reads left to right: "+readoutWires().map(q=>"q"+q).join(" ")+". "+
    (!ops.length?"There are no gates yet, so every shot reads all zeros.":"Executes all gates"+(prepared?", including the configured preparation.":".")));
}
function drawCircuit(){
  if(openWorkbench){
    if(openWorkbench.getStep()!==step)openWorkbench.sync({n,ops},{step});
    return;
  }
  $("gate-palette").hidden=!edit;
  const qec=!modified&&QecTeaching.describe(lesson);
  const algorithm=!modified&&!edit&&AlgorithmLessons.layout(lesson);
  QecTeaching.mount({root:$("wires"),palette:$("gate-palette"),n,ops,step,edit,exchange:true,rewire:true,gate:$("gate").value,
    ...(algorithm?{columnGroups:algorithm.columnGroups,bands:algorithm.bands}:{}),
    ...(qec?{faultRegion:qec.faultRegion,bands:qec.bands,onFault:(g,q)=>{
      const form=$("problem-design");if(!form.reportValidity())return;
      try{const next=QecTeaching.toggle(lesson,g,q,Object.fromEntries(new FormData(form)));
        selectLesson(next);go(QecTeaching.describe(next).faultRegion.end);
        $("wires").querySelector('[data-fault-q="'+q+'"][data-fault-gate="'+g+'"]')?.focus({preventScroll:true});
      }catch(err){notice(err.message);}
    }}:{}),
    onStep:i=>{stop();go(i);inspectGate("placed",true)},onGate:g=>{$("gate").value=g;controls();gateInspection="palette";drawCircuit();inspectGate("palette",true)},onInsert:insertGate,onMove:moveGate,
    previewGate:gateFor,onDelete:i=>editCircuit(n,ops.filter((_,j)=>j!==i),i)});
  elText("board-hint",edit?"Drop on an empty wire in an existing column for parallel gates, or between columns for a new time step. Set controls and angles above; overlapping gates are rejected.":qec?"Click a FAULT slot to add or remove an error. Empty slots are not gates. Use Edit for free-form drag-and-drop; that leaves the guided code's guarantee.":algorithm?"Independent gates in each labeled stage share columns. Gate numbers keep the original simulation order, even across columns; stepping applies one numbered gate at a time. Readout is separate: Run shots after the final gate. Edit shows numbered order for free-form changes.":moduleOf(lesson)==="Open circuits"?"Independent gates share a column; gates on the same wire keep their order. Gate numbers follow the displayed circuit, and stepping applies one gate at a time. Edit preserves these columns and lets you place gates alongside each other.":"Gate numbers follow the simulation order. Independent gates may share a column; stepping inspects each gate separately. Edit opens the draggable palette.");
  inspectGate();
}
function gateFor(g,t){
  const arity=Ket.arity[g],preferred=[+$("control").value,+$("control2").value];
  if(n<arity)throw Error(g.toUpperCase()+" needs "+arity+" distinct wires. Increase Qubits first.");
  const q=preferred.slice(0,arity-1);
  if(g!==$("gate").value){
    // A direct palette drag can happen before its control pickers are visible.
    q.splice(0,q.length,...[...new Set([...preferred,...indices(n)])].filter(w=>w!==t).slice(0,arity-1));
  }
  q.push(t);
  if(new Set(q).size!==arity)throw Error("A control and target cannot share a wire. Change the control above or drop on a different target.");
  const op={g,q};if(Ket.rotated.includes(g))op.a=$("angle").valueAsNumber;
  Ket.check(n,[op]);return op;
}
function insertGate(slot,t,g,placement){
  try{
    const op=gateFor(g,t);
    const arranged=CircuitEditor.arrange(ops,op,placement||{slot});
    editCircuit(n,arranged.ops,arranged.index+1);
    if(op.q.length>1)notice(g.toUpperCase()+" placed on "+op.q.map(w=>"q"+w).join(" → ")+".");
  }catch(e){notice(e.message)}
}
function moveGate(from,slot,t,placement){
  // A drop on one of the gate's control wires exchanges that control and the target, as the
  // editor's preview shows (exchange:true in drawCircuit). SWAP, CZ and CP act alike on both wires.
  const op=ops[from],q=placement?.wires??CircuitEditor.retarget(op.q,t);
  try{
    const arranged=CircuitEditor.arrange(ops,{...op,q},{...(placement||{slot}),from});
    editCircuit(n,arranged.ops,arranged.index+1);
    const exchanged=op.g!=="swap"&&!CircuitEditor.symmetric(op.g)&&op.q.slice(0,-1).includes(t)&&q.includes(op.q.at(-1));
    if(exchanged)notice("Exchanged control and target: q"+t+" is now the target.");
    else if(q.length>1)notice(op.g.toUpperCase()+" placed on "+q.map(w=>"q"+w).join(" → ")+".");
  }catch(e){notice(e.message)}
}
function localValues(v){return Ket.bloch(v,inspected)}
function drawLocal(){
  const vec=localValues(frames[step]),r=Math.hypot(...vec),purity=(1+r*r)/2;
  const from=Math.max(0,step-12);
  BlochPlot.draw($("sphere"),{vector:vec,previous:step?localValues(frames[step-1]):null,
    trail:frames.slice(from,step+1).map(localValues),label:"Reduced state of q"+inspected});
  $("coordinates").innerHTML=vec.map((v,i)=>`<span><b>${"XYZ"[i]}</b>${fixed(v)}</span>`).join("");
  const splits=indices(n).map(q=>Schmidt.split(frames[step],q)),mixed=splits[inspected].rank===2;
  drawReading(frames[step],r,purity,splits);
  elText("purity-q","q"+inspected);elText("purity",purityText(purity,mixed));$("purity-bar").style.width=purity*100+"%";
  const name=step?gateName(ops[step-1]):"Initial state";
  elText("note-title",step?name+" on "+ops[step-1].q.map(q=>"q"+q).join(", "):name);
  const note=!step?"All qubits start in |0⟩. The circuit has not been measured.":r<1e-7?`q${inspected} is maximally mixed locally. Its Bloch vector ends at the centre. Inspect the joint probabilities to see correlations.`:mixed?`q${inspected} is entangled with the remaining qubits in this ideal pure state. Its Bloch arrow has length ${StateView.arrow(r)} after rounding.`:`q${inspected}'s reduced state is pure at this precision. Its Bloch vector ends on the sphere. The Z coordinate predicts \\(P(0)-P(1)\\).`;
  elText("note",note);
}
// Rounded Bloch vectors can reach the surface even for Schmidt rank two.
const purityText = (purity,mixed) => {
  if(!mixed||purity<.995)return fixed(purity);
  const rounded=purity.toFixed(5);
  return Number(rounded)<1?rounded:"< 1";
};
// Two probabilities as percentages, with just enough decimals (at most 6) to tell them apart.
function apart(x,y){
  let d=1;while(d<6&&(100*x).toFixed(d)===(100*y).toFixed(d))d++;
  return [x,y].map(v=>Number((100*v).toFixed(d))+"%");
}
function drawReading(v,r,purity,splits){
  const strip=$("wire-strip"),lengths=indices(n).map(q=>Math.hypot(...Ket.bloch(v,q)));
  strip.hidden=n<2;
  strip.replaceChildren(...lengths.map((len,q)=>{
    const b=document.createElement("button");b.type="button";b.textContent="q"+q+" · "+StateView.arrow(len);
    const mixed=splits[q].rank===2;
    b.title="q"+q+(mixed?": entangled with the other wires":": separable from the other wires at this precision");
    b.setAttribute("aria-pressed",q===inspected);b.dataset.mixed=mixed;
    b.onclick=()=>{inspected=q;$("qubit").value=q;drawLocal();drawHistory()};return b;
  }));
  // Sum the populations directly: subtracting z from 1 loses rare outcomes.
  const p=Ket.probabilities(v),one=SimulatorModel.displayMarginal(p,[inspected],step)[1];
  const q="q"+inspected,split=splits[inspected],rows=[["This wire alone","P("+q+" = 1) = "+percent(one)+" in Z · arrow length |r| = "+StateView.arrow(r)+" · purity "+purityText(purity,split.rank===2)+"."]];
  if(n===1)rows.push(["Whole register","With one wire the arrow and the statevector carry the same information, except a global phase that no measurement can see."]);
  else{
    rows.push(["Link to the other wires",split.rank===2?
      q+" is entangled with other wires. Its second Schmidt amplitude is about "+Number(split.amplitudes[1].toPrecision(5))+". The full register is pure, but the state of "+q+" alone is mixed.":
      q+" is separable from the other wires at this precision. Its second Schmidt amplitude is zero to numerical precision."]);
    // Compare the true joint Z distribution with the product of single-wire odds.
    const product=i=>splits.reduce((prod,s,w)=>prod*s.rho[((i>>w)&1)*3][0],1);
    let gap=0,worst=0,worstGap=0;
    // Keep the first outcome when tied deviations differ only by product roundoff.
    p.forEach((x,i)=>{const d=Math.abs(x-product(i));gap+=d/2;if(d>worstGap+n*Number.EPSILON){worstGap=d;worst=i}});
    // A mismatch is reported only when it shows at the printed precision (TVD 0.0005 or more).
    const [predicted,actual]=apart(product(worst),p[worst]);
    rows.push(["If the wires were independent",gap<5e-4?"Multiplying the single-wire Z odds reproduces the joint Z distribution at this step"+(gap<1e-14?" to numerical precision":", up to a total mismatch (TVD) below 0.0005")+". That alone does not rule out entanglement: check the Schmidt amplitudes.":
      "Multiplying single-wire Z odds would predict "+ket(worst,n)+" at "+predicted+"; the joint state gives "+actual+". Total mismatch (TVD) "+(gap<.01?Number(gap.toPrecision(2)):fixed(gap))+". Correlations appear only in whole bit strings; single-wire counts cannot reconstruct them."]);
  }
  $("sphere-reading").replaceChildren(...rows.flatMap(([term,text])=>{
    const dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=term;dd.textContent=text;return [dt,dd];
  }));
}
function drawHistory(){
  elText("history-count",plural(step+1,"row"));
  if(!$("history").open)return;
  const start=Math.max(0,step-63);elText("history-count",start?"Steps "+start+"–"+step:plural(step+1,"row"));
  const rows=frames.slice(start,step+1).map((v,j)=>{const i=start+j;
    const p=Ket.probabilities(v),peak=Math.max(...p),r=Math.hypot(...localValues(v));
    return `<tr><td><button data-step="${i}">${i}</button></td><td>${i?gateName(ops[i-1]):"Initial"}</td><td>${i?ops[i-1].q.join(", "):"–"}</td><td>${ket(p.indexOf(peak),n)} · ${Number(peak.toPrecision(7))}</td><td>${purityText((1+r*r)/2,Schmidt.split(v,inspected).rank===2)}</td></tr>`;
  });
  $("history-rows").innerHTML=`<table><thead><tr><th>Step</th><th>Gate</th><th>Qubits</th><th>One peak (ideal)</th><th>Purity q${inspected}</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}
function drawMatrix(){
  if($("density").open)StateView.matrix(frames[step],n,$("component").value,step);
}
const entry = Ket.format.complex;
function drawUnitary(){
  if(!$("unitary").open)return;
  const host=$("unitary-view"),note=document.createElement("p");note.className="sv-note";
  if(n>3){note.textContent="The matrix of "+n+" qubits has "+(1<<n)+" × "+(1<<n)+" entries. It is shown for circuits of at most 3 qubits; inspect the joint state instead.";host.replaceChildren(note);return;}
  const N=1<<n,columns=indices(N).map(j=>{const v=new Float64Array(2*N);v[2*j]=1;return Ket.display.vector(Ket.evolve(n,ops.slice(0,step),v),step)});
  note.textContent=(step?"U is the product of gates 1 to "+step+", the last gate leftmost.":"No gate applied yet: U is the identity.")+
    " Each column is the output for one basis input; read labels left to right as q0"+(n>1?", q1, and so on":"")+". Use the printed row and column labels, not an assumed numeric order. Common entries use fractions or radicals; ≈ marks rounded decimals.";
  const t=document.createElement("table"),head=t.createTHead().insertRow(),body=t.createTBody();
  for(const text of ["out \\ in",...indices(N).map(j=>ket(j,n))]){const th=document.createElement("th");th.scope="col";th.textContent=text;head.append(th);}
  for(const i of indices(N)){
    const row=body.insertRow(),th=document.createElement("th");th.scope="row";th.textContent=ket(i,n);row.append(th);
    for(const c of columns)row.insertCell().textContent=entry(c[2*i],c[2*i+1]);
  }
  const wrap=document.createElement("div");wrap.className="sv-scroll";wrap.append(t);host.replaceChildren(note,wrap);
}
function readoutWires(){
  return !modified&&lesson.readout&&preferredRegister==="lesson"?lesson.readout:indices(n);
}
function fullProgram(){
  if(lesson.optimizer){
    const program=OptimizationPanel.program($("optimizer-panel"));
    if(!program)throw Error("Build a valid optimizer instance first.");
    return program;
  }
  if(lesson.method){
    const depth=Number($("mitigation-panel").querySelector('[name="depth"]').value);
    return {title:lesson.title+" · baseline X circuit (depth "+depth+")",n:1,
      ops:indices(depth).map(()=>({g:"x",q:[0]})),readout:[0]};
  }
  return {title:(modified?"Edited: ":"")+lesson.title,n,ops:ops.map(op=>({...op,q:[...op.q]})),readout:[...readoutWires()],captureJoint:!modified&&QecTeaching.supports(lesson.key)};
}
$("run-form").onsubmit=e=>{
  e.preventDefault();
  if($("algorithm-run").disabled){notice("Build your changed problem above before taking shots.");return;}
  try{
    const program=fullProgram();
    journey.result=ExperimentDesign.execute(program,$("algorithm-shots").valueAsNumber);
    if(!modified&&QecTeaching.supports(lesson.key))QecTeaching.renderResults($("algorithm-results"),lesson,journey.result);
    // "Change & verify" needs a different circuit (gates or wires); another readout alone is not one.
    journey.runs.add(JSON.stringify([program.n,program.ops]));paintJourney();
  }catch(err){notice(err.message);}
};
$("algorithm-shots").oninput=ExperimentDesign.clear;
/* ---- Run and explain: evidence for the built circuit ---- */
// What a readout means in the words of the problem, when the unmodified lesson says so.
function outcomeMeaning(bits){
  if(modified||typeof lesson.meaning!=="function"||readoutWires().join()!==(lesson.readout||[]).join())return "";
  return lesson.meaning(bits)||"";
}
function idealPeaks(p,gateCount){
  const max=Math.max(...p);
  // Ignore accumulated floating-point roundoff, not differences hidden by the printed precision.
  const roundoff=8*(gateCount+1)*Number.EPSILON;
  return {max,winners:indices(p.length).filter(i=>max-p[i]<=roundoff)};
}
function paintExplain(){
  const r=journey.result,frame=LessonFrame.get(lesson.key,lesson),verdict=$("explain-verdict");
  if(!r){
    verdict.dataset.state="waiting";
    verdict.textContent="Run the circuit above to compare its exact probabilities with recorded counts.";
  }else{
    const w=r.readout.length,bits=i=>Ket.display.bits(i,w),{max,winners}=idealPeaks(r.p,ops.length);
    const most=Math.max(...r.counts);
    const leaders=indices(r.counts.length).filter(i=>r.counts[i]===most);
    const means=winners.length===1?outcomeMeaning(winners[0].toString(2).padStart(w,"0")):"";
    const exact=winners.length===1?"In the exact distribution, "+bits(winners[0])+" is the single most likely readout ("+percent(max)+")"+(means?": "+means+".":"."):
      "In the exact distribution, "+winners.length+" readouts tie for first at "+percent(max)+" each"+(winners.length<=4?" ("+winners.map(bits).join(", ")+")":"")+".";
    const seen=r.shots===1?" In this single shot, the result was "+bits(leaders[0])+".":
      " In these "+r.shots+" shots, "+(leaders.length===1?
        bits(leaders[0])+" appeared most often ("+plural(most,"count")+").":
        (leaders.length<=8?leaders.map(bits).join(", "):leaders.length+" readouts")+" tied for the highest count ("+plural(most,"count")+" each).");
    verdict.dataset.state="results";
    verdict.textContent=exact+seen+(winners.length>1?" Equal probabilities can give different counts in a finite sample.":"");
  }
  const guided=!modified&&Object.hasOwn(LessonFrame.frames,lesson.key);
  $("explain-meaning").hidden=!guided;
  elText("explain-meaning-text",guided?"What it tells you: "+frame.means:"");
  elText("explain-next-text",modified?"Edit one more gate and run again.":frame.next||"Change one input and run again.");
  elText("explain-change",$("design-card").hidden?"Back to the circuit":"Back to the problem");
}
$("explain-change").onclick=()=>($("design-card").hidden?circuitHost():$("design-card")).scrollIntoView({block:"center"});
$("solution").ontoggle=()=>{if($("solution").open&&journey.result){journey.discussed=true;paintPath()}};
const pathSteps=[["problem","Problem"],["step","Step through"],["run","Run shots"],["explain","Explain"],["verify","Change & verify"]];
function paintPath(){
  const designed=!$("design-card").hidden;
  if(journey.result&&$("solution").open&&!$("solution").hidden)journey.discussed=true;
  // An empty circuit is not built yet.
  const done={problem:!$("algorithm-run").disabled&&ops.length>0,step:journey.stepped,run:!!journey.result,
    explain:!!journey.result&&(journey.discussed||$("solution").hidden),verify:journey.runs.size>1};
  const target={problem:designed?$("design-card"):circuitHost(),step:document.querySelector(".guide"),
    run:document.querySelector(".run-card"),explain:$("explain-card"),verify:designed?$("design-card"):circuitHost()};
  const next=pathSteps.find(([key])=>!done[key]);
  $("lesson-path").replaceChildren(...pathSteps.map(([key,label],i)=>{
    const b=document.createElement("button"),state=done[key]?"done":next&&next[0]===key?"next":"todo";
    const text=key==="problem"&&!designed?"Circuit":label;
    b.type="button";b.dataset.step=key;b.dataset.state=state;
    b.setAttribute("aria-label","Step "+(i+1)+": "+text+(state==="done"?" (done)":state==="next"?" (next)":""));
    const num=document.createElement("b");num.textContent=state==="done"?"✓":String(i+1);
    b.append(num,text);b.onclick=()=>target[key].scrollIntoView({block:"start"});return b;
  }));
}
// The four stages of a quantum algorithm, tied to the timeline position. Only the oracle
// lessons have an oracle; the others apply known gates.
const oracleLessons=new Set(["deutsch","deutsch-jozsa","bv","grover","simon"]);
const workflowSteps=key=>[["Classical start","Every wire begins in a definite basis state."],
  ["Superposition","Gates spread the register over many basis states at once."],
  ["Unitary operations",key==="grover"&&lesson.stages.length===1?"With zero rounds there is no oracle or inversion about the mean. The addresses stay equally likely.":oracleLessons.has(key)?"The oracle and the gates after it act on every branch and steer the amplitudes.":"The gates act on every branch at once and steer the amplitudes."],
  ["Measurement","Run shots: each one returns a single bit string."]];
function paintWorkflow(){
  const list=$("workflow"),show=moduleOf(lesson)==="Quantum algorithms"&&!modified&&ops.length>0;
  list.hidden=!show;if(!show)return;
  const spread=v=>{let c=0;for(let i=0;i<v.length;i+=2)if(Math.hypot(v[i],v[i+1])>1e-12&&++c>1)return true;return false};
  const first=frames.findIndex(spread);
  const stage=first<0?null:(lesson.stages||[]).find(s=>s.step>=first&&s.step<frames.length&&spread(frames[s.step]));
  const boundary=first<0?Infinity:stage&&stage.step<ops.length?stage.step:first;
  const phase=first<0?(step===0?1:3):step<first?1:step<=boundary?2:3;
  list.replaceChildren(...workflowSteps(lesson.key).map(([title,text],i)=>{
    const li=document.createElement("li"),b=document.createElement("b");b.textContent=title;
    li.dataset.state=i===3?(journey.result?"done":step===ops.length?"next":"todo"):i+1<phase?"done":i+1===phase?"current":"todo";
    if(first<0&&i===1){
      li.dataset.state="skipped";
      text="Not used here: at each step the register remains in one basis state to numerical precision.";
    }
    if(first<0&&i===2)text="Follow the gates to see which bits change and which stay the same.";
    if(i===2&&step===ops.length&&journey.result)li.dataset.state="done";
    if(li.dataset.state==="current")li.setAttribute("aria-current","step");
    li.append(b,document.createTextNode(" "+text));return li;
  }));
}
function paintJourney(){
  if(!frames)return;paintExplain();paintPath();paintWorkflow();
}
ExperimentDesign.watch(()=>{
  journey.result=null;journey.discussed=false;paintJourney();
});

$("jump-to-shots").onclick=()=>{$("algorithm-shots").focus({preventScroll:true});$("run-form").scrollIntoView({block:"center"});};
function marginal(values,wires){
  const out=Array(1<<wires.length).fill(0);
  values.forEach((v,i)=>{let key=0;wires.forEach((q,j)=>key|=((i>>q)&1)<<j);out[key]+=v});return out;
}
let shotRows=[];
function chart(full,raw,status){
  const wires=readoutWires(),p=SimulatorModel.displayMarginal(full,wires,step),counts=raw&&marginal(raw,wires);
  displayedCounts=counts;
  const width=wires.length,shots=+$("shots").value||1;
  const reg=wires.map(i=>"q"+i).join(" ");
  StateView.render({v:frames[step],n,step,readout:wires,counts:raw,shots});
  const partial=!modified && lesson.readout && lesson.readout.length<n;
  $("register").disabled=!partial;$("register-note").hidden=!partial;
  $("register").value=partial?preferredRegister:"full";
  const metric=!modified&&lesson.metric?lesson.metric(full):null;
  $("metric").hidden=!metric;
  if(metric)QuantumMath.setText($("metric").querySelector(".metric-value"),metric.label+" = "+(typeof metric.value==="number"?Number(metric.value.toFixed(5)):metric.value));
  const ids=indices(p.length);
  if(ids.length>12)ids.sort((a,b)=>Math.max(p[b],counts?counts[b]/shots:0)-Math.max(p[a],counts?counts[a]/shots:0)||a-b).length=12;
  const bar=(v,cls)=>'<i class="'+cls+'" style="height:'+100*v+'%"></i>';
  $("chart").innerHTML='<div class="chart-scroll"><div style="min-width:'+ids.length*Math.max(36,width*8+12)+'px"><div class="bars">'+ids.map(i=>{
    const v=p[i],c=counts?counts[i]:0,label=v>.009?percent(v):"";
    return '<div class="bar-slot" title="Outcome: '+ket(i,width)+'\nTheoretical probability (ideal simulator): '+Number(v.toPrecision(7))+(counts?'\nRecorded counts at this step: '+c:'')+'">'+bar(v,"exact-key")+(counts?bar(c/shots,"sample-key"):"")+(label?'<span class="bar-label'+(label.length>6?' bar-long':'')+'" style="bottom:'+Math.min(88,100*Math.max(v,c/shots))+'%">'+label+'</span>':'')+'</div>';
  }).join("")+'</div><div class="x-labels">'+ids.map(i=>"<span>"+ket(i,width)+"</span>").join("")+"</div></div></div>";
  elText("measurement-title",!step?"Prepared register":step===ops.length?"Final readout":"If measured here");
  elText("chart-foot",status+" Readout wires (left to right): "+reg+"."+(ids.length<p.length?" Top 12 of "+p.length+" outcomes by ideal or sampled weight; full table above.":""));
  const canInterpret=!!(step>0&&step===ops.length&&counts&&!modified&&(lesson.interpret||lesson.key==="simon")&&wires.join()===(lesson.readout||[]).join());
  $("interpretation").hidden=!canInterpret;measured=canInterpret?counts:null;
}
$("draw-shot").onclick=()=>{
  if(!measured)return;
  let r=Math.random()*measured.reduce((a,b)=>a+b,0),y=0;while(y<measured.length-1&&(r-=measured[y])>=0)y++;
  const w=readoutWires().length,str=Ket.display.bits(y,w);
  if(lesson.interpret){elText("shot-text","Recorded "+str+". "+lesson.interpret(y));return}
  shotRows.push(y);const parity=x=>x.toString(2).split("1").length%2===0;
  const candidates=indices(1<<w).filter(s=>s && shotRows.every(row=>!parity(s&row)));
  elText("shot-text","Observed "+str+" ⇒ y·s = 0 (ideal promise). Equations drawn: "+shotRows.length+". Nonzero candidates: "+
    (candidates.map(i=>Ket.display.bits(i,w)).join(", ")||"none; noise can violate the promise")+".");
};
$("finish").onclick=()=>{stop();go(ops.length)};
$("register").onchange=()=>{preferredRegister=$("register").value;ExperimentDesign.clear();paint()};
// Shots at this step: a sample of the circuit cut after the current gate. It is separate
// from the whole-circuit run in the "Run this circuit" card.
function drawSamples(){
  shotRows=[];elText("shot-text","");
  const p=Ket.probabilities(frames[step]),shots=+$("shots").value;
  elText("sample-key","Frequency in the shots at this step");$("resample").disabled=step===0;
  if(!step){chart(p,null,"Simulation: exact preparation at step 0. Sampling: no shots taken.");return;}
  if(!Number.isInteger(shots)||shots<1||shots>8192){chart(p,null,"Enter a whole number from 1 to 8192 for the shots at this step. No samples taken.");return;}
  const key=step+":"+shots;
  if(!cache.has(key)){if(cache.size>=32)cache.delete(cache.keys().next().value);cache.set(key,Ket.sample(p,shots));}
  chart(p,cache.get(key),"Sampling: "+plural(shots,"shot")+" at this step. Simulation: ideal circuit through gate "+step+" of "+ops.length+".");
}
$("gate").replaceChildren(...options(Object.keys(Ket.arity),g=>g.toUpperCase()));
$("nqubits").replaceChildren(...options(indices(Ket.MAX_QUBITS).map(i=>i+1)));
$("gate").onchange=()=>{controls();gateInspection="palette";drawCircuit();inspectGate("palette",true)};
$("angle").addEventListener("input",()=>inspectGate("palette",true));
for(const [id,mode] of [["edit-mode",true],["inspect-mode",false]])$(id).onclick=()=>{stop();edit=mode;paint()};
$("nqubits").onchange=()=>{try{editCircuit(+$("nqubits").value,ops,step)}catch(e){$("nqubits").value=n;notice(e.message)}};
$("remove-gate").onclick=()=>{if(step)editCircuit(n,ops.filter((_,i)=>i!==step-1),step-1)};
$("undo").onclick=()=>{if(stack.length){stop();({n,ops,step,modified}=stack.pop());refreshCircuit()}};
$("clear").onclick=()=>editCircuit(n,[],0);
$("qubit").onchange=()=>{inspected=+$("qubit").value;drawLocal();drawHistory()};
$("next").onclick=()=>{stop();go(step+1)};$("prev").onclick=()=>{stop();go(step-1)};
$("timeline").oninput=()=>{stop();go(+$("timeline").value)};
$("play").onclick=()=>{if(timer){stop();return}if(step===ops.length)go(0);elText("play","Ⅱ  Pause");timer=setInterval(()=>{go(step+1);if(step===ops.length)stop()},1250)};
$("parameter").oninput=()=>{stop();ops=ops.map((op,i)=>i?op:{...op,a:+$("parameter").value*Math.PI/180});step=Math.min(1,ops.length);refreshCircuit()};
$("checkpoint").onclick=()=>{stop();go(lesson.at);circuitHost().scrollIntoView({block:"nearest"})};
$("unitary").ontoggle=drawUnitary;$("density").ontoggle=drawMatrix;$("component").onchange=drawMatrix;$("history").ontoggle=drawHistory;
$("history-rows").onclick=e=>{const b=e.target.closest("button");if(b){stop();go(+b.dataset.step)}};
document.querySelector('a.journal-link[href="#class-journal"]').onclick=e=>{e.preventDefault();$("class-journal").scrollIntoView({block:"start"});};
function setupFeedback(){
  const dialog=$("feedback-dialog"),form=$("feedback-form"),fields=form.elements;
  const status=$("feedback-status"),manual=$("feedback-manual"),to=$("feedback-to").textContent;
  let page;
  $("open-feedback").onclick=()=>{
    // Only share the public lesson, never a local path, file name or custom input.
    const item=library.find(l=>l.key===lesson.key);
    const local=lesson.key==="upload"||lesson.key.startsWith("notebook-");
    $("feedback-activity").textContent=local?"Open circuits / Local circuit":
      moduleOf(item)+" / "+(item.short||item.title);
    page=publicHome+addressOf(local?blank:item);
    dialog.showModal();
  };
  $("feedback-close").onclick=()=>dialog.close();
  function clearStatus(){
    status.textContent="";manual.hidden=true;manual.value="";
  }
  dialog.onclose=()=>{form.reset();clearStatus();};
  form.oninput=e=>{e.target.setCustomValidity("");clearStatus();};
  function draft(){
    for(const field of form.querySelectorAll("[required]")){
      field.setCustomValidity(field.value&&!field.value.trim()?"Please enter a value.":"");
    }
    if(!form.reportValidity())return;
    const value=name=>fields.namedItem(name).value.trim();
    const subject="[QReve] "+value("subject");
    const body=[
      "Full name: "+value("fullname"),"Email: "+value("email"),
      "Institution: "+value("institution"),"Role: "+value("role"),"",
      "Feedback type: "+value("category"),"Activity: "+$("feedback-activity").textContent,
      "Page: "+page,"",value("message")
    ].join("\n").replace(/\r?\n/g,"\r\n");
    return {subject,body};
  }
  form.onsubmit=e=>{
    e.preventDefault();
    const mail=draft();if(!mail)return;
    status.textContent="Send the draft in your email app. If it did not open, use Copy feedback and paste into a new email.";
    location.href="mailto:"+to+"?subject="+encodeURIComponent(mail.subject)+"&body="+encodeURIComponent(mail.body);
  };
  $("feedback-copy").onclick=async()=>{
    const mail=draft();if(!mail)return;
    const text="To: "+to+"\r\nSubject: "+mail.subject+"\r\n\r\n"+mail.body;
    try{
      await navigator.clipboard.writeText(text);
      status.textContent="Copied. Paste into a new email and send it to "+to+".";
    }catch{
      if(!dialog.open)return;
      status.textContent="Copy the text below and send it from your email app.";
      manual.value=text;manual.hidden=false;manual.focus();manual.select();
    }
  };
}
setupFeedback();
for(const [link,target] of [['nav a[href="#analysis"]',"analysis"],['nav a[href="#history"]',"history"]]){
  document.querySelector(link).onclick=e=>{
    e.preventDefault();if(target==="history")$("history").open=true;
    $(target).scrollIntoView({block:"start"});markNav("#"+target);
  };
}
function markNav(chosen){
  $("quick-index").hidden=!!location.hash||lesson!==library[0];
  const circuit=lesson&&!lesson.course&&!lesson.method&&!lesson.optimizer;
  const dest=chosen||(location.hash.startsWith("#lab=")||location.hash==="#imported"||!location.hash?"#workspace":location.hash);
  for(const a of document.querySelectorAll("nav a"))a.classList.toggle("active",!!circuit&&a.hash===dest);
}
// Shows the experiment the address names: on a load, a reload, Back, Forward or a link. It returns
// false only for a place on the page (#analysis) and while the local backend's library is on its way.
function openLabLink(){
  const h=location.hash,query=new URLSearchParams(h.slice(1)),key=h.startsWith("#lab=")?query.get("lab"):null;
  const home=()=>{if(lesson!==library[0])selectLesson(library[0]);return true};
  // Old shared bookmarks still open a usable lesson, without restoring a calendar.
  if(h==="#map"||key==="course-map"){history.replaceState(null,"","#lab=qubit");selectLesson(library.find(l=>l.key==="qubit"));return true;}
  const lessonAlias={"bit-syndrome":"bit-repetition","repetition-recovery":"bit-repetition","four-qubit-detection":"shor-code","bell-mutation":"mutation","testing":"mutation","ancilla-cleanup":"assertions","vqe-energy":"train-vqe","qaoa-maxcut":"train-qaoa"}[key];
  if(lessonAlias){history.replaceState(null,"","#lab="+lessonAlias);selectLesson(library.find(l=>l.key===lessonAlias));return true;}
  if(h==="#simulator"){selectLesson(library.find(l=>l.key==="noise-compare"));return true;}
  if(!h)return home();   // the plain address is the first experiment
  // An imported file lives only in this page (an old #lab=upload names it too). Once a reload has
  // dropped it, the address becomes the plain one, which names the first experiment.
  if(h==="#imported"||key==="upload"){
    const upload=library.find(l=>l.key==="upload");
    history.replaceState(null,"",upload?"#imported":location.pathname+location.search);
    if(upload){selectLesson(upload);return true;}
    notice("An imported circuit is not kept when the page reloads: import the file again.");return home();
  }
  if(key===null)return false;
  const preset=library.find(item=>item.key===key);
  if(!preset){
    // The local backend's examples arrive with its library: decide once it has answered.
    if(connecting&&key.startsWith("notebook-")){connection.then(()=>{if(location.hash===h&&openLabLink())markNav()});return false;}
    notice("This experiment is not in the current library.");return home();
  }
  // URLSearchParams reads "+" as a space, as a form sends "Omit+the+CNOT". A value that needs a real
  // "+" (Phase kickback's target |+⟩) is read again with it kept. A bad input opens the usual one.
  const read=q=>preset.configure&&q.has("input")?preset.configure(q.get("input")):preset;
  let l=preset;
  try{l=read(query)}catch(e){
    try{if(!h.includes("+"))throw e;l=read(new URLSearchParams(h.slice(1).replace(/\+/g,"%2B")))}
    catch{notice(e.message+" The experiment opens with its usual input instead.")}
  }
  if(query.has("input")&&!preset.configure)notice("This experiment takes no input, so the link's input is ignored.");
  selectLesson(l);
  const target=query.get("step");
  if(!l.course&&!l.method&&!l.optimizer&&target!==null){
    if(target==="final")go(ops.length);
    else if(/^\d{1,4}$/.test(target))go(Number(target));
  }
  return true;
}
window.addEventListener("hashchange",()=>{
  const opened=openLabLink();
  markNav();
  if(opened){
    const target=location.hash==="#lab=qubit"?document.querySelector(".mast"):$("lesson-page");
    target.scrollIntoView({block:"start"});
  }
});
$("shots").onchange=drawSamples;$("resample").onclick=()=>{cache.clear();drawSamples()};
$("import").onclick=()=>$("file").click();$("file").onchange=async()=>{
  const f=$("file").files[0];if(!f)return;
  // 128 KB holds the site's own export of 2048 gates, which writes every angle in full.
  try{if(f.size>128*1024)throw Error("Use a QASM file smaller than 128 KB.");
    const c=Ket.parse(await f.text()),notes=c.notes&&c.notes.length?c.notes:undefined;
    const item={...c,notes,key:"upload",module:"Open circuits",title:f.name,short:"Imported QASM"};
    const prev=library.findIndex(it=>it.key==="upload");if(prev!==-1)library.splice(prev,1);
    library.push(item);visit(item);
    // The notes stay under the title (importNotes); the message only says where they are.
    notice("Circuit imported."+(notes?" See “From the file” under the title.":""));
  }catch(e){notice(e.message,true)}finally{$("file").value=""}
};
$("export").onclick=()=>{
  const circuit=qmonSession?qmonSession.candidate():{n,ops};
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([Ket.qasm(circuit.n,circuit.ops)],{type:"text/plain"}));
  a.download=qmonSession?"qreve-qmon-candidate.qasm":"moose-quantum-circuit.qasm";
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
async function connect(){
  if(!/^https?:$/.test(location.protocol))return;
  if(!document.querySelector('meta[name="qreve-backend"][content="local"]'))return;
  connecting=true;   // until the answer, a #lab=notebook-… address waits (openLabLink)
  try{const res=await fetch("/api/library",{signal:AbortSignal.timeout(15000)});if(!res.ok)return;const data=await res.json();
    for(const [key,title] of [["bell","Bell example (local)"],["ghz","GHZ example (local)"]]){
      Ket.check(data[key].n,data[key].ops);
      library.push({...data[key],title,short:title,key:"notebook-"+key,module:"Open circuits"});
    }
    Object.assign(service,{online:true,backends:[...data.backends]});paintLibrary();
  }catch{ /* The file preview runs the course experiments entirely in the browser. */ }
  finally{connecting=false}
}
function runSummary(root){
  const heading=(root.querySelector('[role="status"]')||root.querySelector("h3"))?.textContent;
  const table=root.querySelector("table");
  if(!table)return root.innerText;
  const rows=Array.from(table.rows,row=>Array.from(row.cells,cell=>cell.textContent.trim()).join(" | "));
  const total=journey.result?.counts.length;
  if(total>rows.length-1)rows.push("Showing "+(rows.length-1)+" of "+total+" outcomes.");
  const cards=Array.from(root.querySelectorAll(".qec-card"),card=>Array.from(card.children,e=>e.textContent.trim()).join(" "));
  return [heading,...rows,...cards].filter(Boolean).join("\n");
}
function peakEvidence(){
  const wires=readoutWires(),p=marginal(Ket.probabilities(frames[step]),wires);
  const {max,winners}=idealPeaks(p,step),probability=Number(max.toPrecision(6));
  const label=i=>ket(i,wires.length);
  if(winners.length===1){
    const peak=winners[0];
    return "Ideal peak: "+label(peak)+" with P="+probability+(displayedCounts?"; "+plural(displayedCounts[peak],"recorded shot")+" at that outcome (shots at this step).":".");
  }
  const shown=winners.slice(0,8);
  return winners.length+" ideal readouts tie for first at P="+probability+" each. "+
    (shown.length<winners.length?"First "+shown.length+": ":"")+
    shown.map(i=>label(i)+(displayedCounts?" ("+plural(displayedCounts[i],"recorded shot")+")":"")).join(", ")+".";
}
function evidence(){
  const title=lesson.title;
  if(lesson.course){
    if(qmonSession)return {context:moduleOf(lesson)+" / "+title,observation:qmonSession.evidence()};
    const root=$("course-panel");
    if(["mutation","assertions","debugging"].includes(lesson.key)){
      const result=SoftwarePractice.evidence(root);
      return {context:moduleOf(lesson)+" / "+title,observation:result||"No experiment yet. Choose an aligned pair of circuits first."};
    }
    if(lesson.module==="Foundations"||lesson.key==="qbridge"){
      const result=Foundation.evidence(root);
      if(result)return {context:moduleOf(lesson)+" / "+title,observation:result};
    }
    if(lesson.key==="performance"||lesson.key==="bell-fidelity"){
      const result=FidelityLesson.evidence(root);
      if(result)return {context:moduleOf(lesson)+" / "+title,observation:result};
    }
    if(["noise-compare","noise-channels","zne","pec"].includes(lesson.key)){
      const result=NoiseStudio.evidence(root);
      if(result)return {context:moduleOf(lesson)+" / "+title,observation:result};
    }
    const parts=lesson.module==="Quantum noise"?[".ns-origin",".ns-channel-explanation","[data-evidence]"]:
      [".fd-results","[data-evidence]","[role=status]"];
    const evidence=parts.map(s=>root.querySelector(s)).filter(e=>e&&!e.hidden)
      .map(e=>e.selectedOptions?.[0]?.textContent||e.innerText).filter(Boolean).join("\n");
    return {context:moduleOf(lesson)+" / "+title,observation:(evidence||root.innerText).slice(0,3500)};
  }
  if(lesson.optimizer){
    return OptimizationPanel.snapshot($("optimizer-panel"))||
      {context:title,observation:"No valid objective has been evaluated yet."};
  }
  if(lesson.method){
    const root=$("mitigation-panel"),results=root.querySelector("[data-mitigation-results]");
    const form=root.querySelector("form"),settings=form?Object.entries(Object.fromEntries(new FormData(form))).map(([k,v])=>k+"="+v).join(", "):"";
    return {context:title,observation:settings+"\n"+(results&&!results.hidden?results.innerText:"No estimate yet; run the experiment to collect shots.")};
  }
  const design=ExperimentDesign.recipe(lesson);
  const details=[design&&!modified?"Built instance: "+design.fields.map(f=>f.label+"="+f.value).join("; "):lesson.input&&!modified?lesson.input.label+": "+lesson.input.value:null,$("chart-foot").innerText,
    peakEvidence(),
    $("state-view").querySelector(".sv-ket")?.innerText,!$("metric").hidden?$("metric").innerText:null,$("shot-text").innerText,
    !$("algorithm-results").hidden?"Whole-circuit run (separate from the shots at this step): "+runSummary($("algorithm-results")):null,
    journey.result?"Result evidence: "+$("explain-verdict").innerText:null];
  return {context:title+" · step "+step+"/"+ops.length,circuit:true,observation:details.filter(Boolean).join("\n")};
}
const classroom=Classroom.init({snapshot:()=>({n,ops,step,v:frames[step]}),evidence,jump:i=>{stop();go(i)}});
connection=connect();if(!openLabLink())selectLesson(library[0]);markNav();
