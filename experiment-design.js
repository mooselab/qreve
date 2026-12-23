"use strict";
const ExperimentDesign = (() => {
  const engine=typeof module!=="undefined"&&module.exports?require("./engine.js"):Ket;
  const node=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e};
  const by=id=>document.getElementById(id);
  const plural=(count,word)=>count+" "+word+(count===1?"":"s");
  // These pages demonstrate an effect rather than solve a problem, although they sit with the algorithms.
  const effects=new Set(["phase-kickback","quantum-walk","trotter","qft"]);
  const briefs={
    "bell-mutation":["Mutation testing asks whether a test suite detects changes in the circuit that violate its specification.","Inject a fault into a Bell preparation. Compare probability and state-fidelity tests against the clean reference.","Measure both data wires. Then compare the verdict of the histogram (Z-distribution) test with the verdict of the fidelity (state) test."],
    "ancilla-cleanup":["A subroutine must restore borrowed work qubits, not merely return the right data histogram.","Choose the implementation and test whether its work wire is safe to reuse.","Compare the two data bits; then assert that the work bit q2 is always zero."]
  };
  function recipe(l){
    if(l.design)return l.design;
    if(!briefs[l.key])return null;
    const [intro,task,read]=briefs[l.key],f=l.input;
    return {intro,task,read,fixed:"The reference test fixes the register at "+plural(l.n,"qubit")+".",fields:[
      {key:"variant",type:"select",label:f.label,value:f.value,options:f.options,hint:f.hint}
    ],build:({variant})=>l.configure(variant)};
  }
  // Compile a draft without installing it or running a simulation. The same
  // gate builder is the authority for live validation and the final submission.
  function prepare(spec,values){
    for(const f of spec.fields){
      const value=values[f.key],fail=message=>{const err=new Error(f.label+": "+message);err.field=f.key;throw err;};
      if(typeof value!=="string"||!value.trim())fail("enter a value.");
      if(f.type==="select"&&!f.options.some(o=>String(typeof o==="object"?o.value:o)===value))fail("choose one of the listed options.");
      if(f.type==="number"){
        if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)||!Number.isFinite(+value))fail("enter a finite number.");
        if(f.min!=null&&+value<+f.min)fail("use a value of at least "+f.min+".");
        const max=f.maxFrom?f.maxFrom.max(values[f.maxFrom.key]):f.max;
        if(max!=null&&+value>+max)fail(f.maxFrom?f.maxFrom.message(max):"use a value no greater than "+max+".");
        const step=f.step??1,base=f.min??0,units=(+value-Number(base))/Number(step);
        if(step!=="any"&&Math.abs(units-Math.round(units))>1e-9)fail(step===1?"use a whole number.":"use steps of "+step+" starting at "+base+".");
      }
    }
    if(spec.validate)spec.validate(values);
    const next=spec.build(values);engine.check(next.n,next.ops);return next;
  }
  // What a table of outputs means, in the words of the problem.
  function tableKind(table){
    const N=table.length,ones=[...table].filter(c=>c==="1").length;
    if(N===2)return ones===1?"f(0) ≠ f(1): the two outputs differ. This is a balanced function.":"f(0) = f(1): the two outputs are equal. This is a constant function.";
    if(ones===0||ones===N)return "All "+N+" outputs are "+(ones?1:0)+": a constant function.";
    if(2*ones===N)return ones+" of "+N+" outputs are 1, exactly half: a balanced function.";
    const are=k=>k===1?"is":"are";
    return "Invalid table: "+plural(N-ones,"output")+" "+are(N-ones)+" 0 and "+ones+" "+are(ones)+" 1. Deutsch-Jozsa requires all outputs equal (constant) or exactly "+N/2+" of each (balanced).";
  }
  const parity=n=>Array.from({length:2**n},(_,i)=>{let b=0;for(let x=i;x;x>>=1)b^=x&1;return b}).join("");
  // An editable truth table: one row per input, one button per output. The form still
  // submits a single string (outputs in row order), so the lessons keep their interface.
  function truthTable(f,resizers){
    const box=node("div"),hidden=node("input"),grid=node("div"),summary=node("p"),fill=node("div"),code=node("small");
    box.className="truth-field";grid.className="truth-grid";summary.className="truth-summary";fill.className="truth-fill";code.className="truth-code";
    box.setAttribute("role","group");box.setAttribute("aria-label",f.label);
    hidden.type="hidden";hidden.name=f.key;hidden.id="design-"+f.key;hidden.value=f.value??"";
    summary.setAttribute("role","status");
    const changed=()=>hidden.dispatchEvent(new Event("input",{bubbles:true}));
    function draw(focus){
      const table=hidden.value,N=table.length,n=Math.round(Math.log2(N));
      grid.replaceChildren();
      // Eight rows per block keep a sixteen-row table from growing too tall.
      for(let start=0;start<N;start+=8){
        const t=node("table"),head=node("thead"),hr=node("tr"),body=node("tbody");
        for(const text of ["Input x","Output f(x)"]){const th=node("th",text);th.scope="col";hr.append(th);}
        head.append(hr);t.append(head,body);t.className="truth-table";
        for(let i=start;i<Math.min(N,start+8);i++){
          const row=node("tr"),input=node("th",Ket.display.bits(i,n)),cell=node("td"),bit=node("button",table[i]),flipped=table[i]==="1"?"0":"1";
          input.scope="row";bit.type="button";bit.className="truth-bit";bit.dataset.row=i;bit.dataset.value=table[i];
          bit.setAttribute("aria-label","f("+input.textContent+") = "+table[i]+". Press to change it to "+flipped+".");
          bit.onclick=()=>{hidden.value=table.slice(0,i)+flipped+table.slice(i+1);draw(i);changed();};
          cell.append(bit);row.append(input,cell);body.append(row);
        }
        grid.append(t);
      }
      summary.textContent=tableKind(table);
      const ones=[...table].filter(bit=>bit==="1").length,valid=ones===0||ones===N||2*ones===N;
      summary.dataset.valid=String(valid);
      summary.setAttribute("role",valid?"status":"alert");
      box.setAttribute("aria-invalid",String(!valid));
      code.textContent="Written as one string, top row first: "+table;
      fill.hidden=N<4;
      if(focus!==undefined)grid.querySelector('[data-row="'+focus+'"]')?.focus();
    }
    for(const [text,make] of [["All 0",N=>"0".repeat(N)],["All 1",N=>"1".repeat(N)],["Balanced (parity)",N=>parity(Math.round(Math.log2(N)))]]){
      const b=node("button",text);b.type="button";b.onclick=()=>{hidden.value=make(hidden.value.length);draw();changed();};fill.append(b);
    }
    // A change of the number of input bits gives the table its new number of rows.
    if(f.width)resizers.push({key:f.width,apply(n){
      const table=hidden.value,N=2**n;
      if(N===table.length)return;
      hidden.value=/^0+$/.test(table)?"0".repeat(N):/^1+$/.test(table)?"1".repeat(N):parity(n);draw();
    }});
    box.append(node("span",f.label),hidden,grid,summary,fill,code);
    if(f.hint)box.append(node("small",f.hint));
    draw();return box;
  }
  function mount(l,onBuild){
    const spec=recipe(l),card=by("design-card"),form=by("problem-design");
    card.hidden=!spec;by("algorithm-run").disabled=false;if(!spec)return;
    // Only the algorithm and optimization lessons solve a problem; the others demonstrate an effect.
    by("design-title").textContent=/algorithm|optimization/i.test(l.module||"")&&!effects.has(l.key)?"What does this algorithm solve?":"What does this experiment show?";
    for(const [id,text] of [["design-intro",spec.intro],["design-task",spec.task],["design-read",spec.read],["design-fixed",spec.fixed||""]])
      QuantumMath.setText(by(id),text);
    by("design-status").textContent="";
    const resizers=[];
    by("design-fields").replaceChildren(...spec.fields.map(f=>{
      if(f.type==="truth")return truthTable(f,resizers);
      const lab=node("label"),caption=node("span",f.label),field=node(f.type==="select"?"select":"input");
      field.name=f.key;field.id="design-"+f.key;
      if(f.type==="select"){for(const item of f.options){const opt=typeof item==="object"?item:{value:item,label:item};field.add(new Option(opt.label,opt.value));}}
      else {field.type=f.type;field.spellcheck=false;field.autocomplete="off";for(const k of ["min","max","step","maxLength","placeholder"])if(f[k]!=null)field[k]=f[k];}
      if(f.maxFrom)resizers.push({key:f.maxFrom.key,apply:n=>{field.max=f.maxFrom.max(n);}});
      field.value=f.value??"";lab.append(caption,field);
      if(f.hint){const hint=node("small");QuantumMath.setText(hint,f.hint);hint.id="hint-"+f.key;field.setAttribute("aria-describedby",hint.id);lab.append(hint);}
      return lab;
    }));
    // Update dependent tables and numeric limits before form.oninput validates the draft.
    by("design-fields").oninput=by("design-fields").onchange=e=>{
      for(const r of resizers)if(e.target.name===r.key){
        const n=Number(e.target.value),min=Number(e.target.min)||1,max=Number(e.target.max)||4;
        if(Number.isInteger(n)&&n>=min&&n<=max)r.apply(n);
      }
    };
    const values=()=>Object.fromEntries(Array.from(new FormData(form),([k,v])=>[k,String(v).trim()]));
    const submit=form.querySelector('[type="submit"]'),status=by("design-status");
    form.noValidate=true;form.setAttribute("aria-describedby","design-status");
    let candidate=null,lastValues=null,lastError=null;
    function validate(){
      const draft=values(),serialized=JSON.stringify(draft);
      if(serialized!==lastValues){
        candidate=null;lastError=null;lastValues=serialized;
        try {candidate=prepare(spec,draft);} catch(err) {lastError=err;}
      }
      const message=lastError?.message||"";
      submit.disabled=Boolean(message);
      submit.title=message||"";
      form.setAttribute("aria-invalid",String(Boolean(message)));
      for(const f of spec.fields){
        const input=form.elements.namedItem(f.key);if(input&&input.type!=="hidden")input.setAttribute("aria-invalid",String(lastError?.field===f.key));
      }
      status.dataset.invalid=String(Boolean(message));
      status.setAttribute("role",message?"alert":"status");
      return message;
    }
    form.oninput=form.onchange=()=>{
      // Disable first: listeners repaint from the "waiting for Build" state.
      by("algorithm-run").disabled=true;clear();
      const error=validate();
      status.textContent=error||"Unapplied changes. Build the circuit above before taking new shots.";
      by("run-summary").textContent=error?"Invalid problem settings. Correct the error above, then build the circuit before running it.":"Waiting for the updated problem. Click Build circuit above to synchronize the gates, state and measurement.";
    };
    form.onsubmit=e=>{
      e.preventDefault();
      const error=validate();
      if(error){by("algorithm-run").disabled=true;clear();status.textContent=error;return;}
      try{
        const next=candidate;onBuild(next);
        by("design-status").textContent="Built: "+plural(next.n,"qubit")+", "+plural(next.ops.length,"gate")+". Ready at step 0.";
      }catch(err){status.textContent=err.message;}
    };
    status.textContent=validate();
  }
  function prep(word,n){
    if(typeof word!=="string"||word.length!==n||/[^01+\-]/.test(word))throw Error("Use exactly "+n+" symbols from 0, 1, + and - (q0 first from the left).");
    const ops=[];[...word].forEach((c,i)=>{
      if(c==="1"||c==="-")ops.push({g:"x",q:[i]});
      if(c==="+"||c==="-")ops.push({g:"h",q:[i]});
    });return ops;
  }
  // Every invalidation of the terminal run goes through clear(); the studio listens so
  // that the prediction verdict and the path strip can never outlive the counts.
  let listener=null;
  function clear(){
    by("algorithm-results").replaceChildren();by("algorithm-results").hidden=true;
    if(listener)listener();
  }
  function simulate({n,ops,readout,captureJoint=false},shots,p=SimulatorModel.exact(n,ops,readout)){
    if(!captureJoint)return {p:Array.from(p),counts:Array.from(SimulatorModel.sample(p,shots)),shots,readout:[...readout]};
    const joint=SimulatorModel.exact(n,ops,Array.from({length:n},(_,q)=>q)),fullCounts=SimulatorModel.sample(joint,shots),counts=Array(2**readout.length).fill(0);
    fullCounts.forEach((c,i)=>{const j=readout.reduce((s,q,k)=>s+(((i>>q)&1)<<k),0);counts[j]+=c;});
    return {p:Array.from(p),counts,shots,readout:[...readout],joint:Array.from(joint),fullCounts:Array.from(fullCounts)};
  }
  function tablePercent(value,digits){
    const rounded=value.toFixed(digits);
    // Reserve the endpoint labels for actual zero and certainty.
    if(value>0 && Number(rounded)===0)return Number(value.toPrecision(5))+"%";
    if(value<100 && Number(rounded)===100){
      const detailed=Number(value.toFixed(10));
      return (detailed===100?">99.9999999999":detailed)+"%";
    }
    return rounded+"%";
  }
  function execute(program,shots){
    const {n,ops,readout,title}=program,distribution=SimulatorModel.distribution(n,ops,readout);
    const result=simulate(program,shots,distribution.p),{counts}=result;
    const p=SimulatorModel.displayMarginal(distribution.full,readout,ops.length);
    const observed=counts.filter(c=>c>0).length,root=by("algorithm-results");
    const head=node("h3","Final measurement"),note=node("p",title+" · "+plural(shots,"shot")+" · "+plural(observed,"observed outcome")+". Read left to right: "+readout.map(q=>"q"+q).join(" ")+".");
    note.setAttribute("role","status");
    const ids=Array.from(counts,(_,i)=>i).sort((a,b)=>counts[b]-counts[a]||p[b]-p[a]||a-b);
    const table=node("table"),thead=node("thead"),hr=node("tr"),body=node("tbody");
    for(const label of ["Bit string","Exact probability","Sampled frequency","Counts"]){const th=node("th",label);th.scope="col";hr.append(th);}
    thead.append(hr);table.append(thead,body);
    const wrap=node("div");wrap.className="run-table";wrap.append(table);
    function rows(all){body.replaceChildren(...ids.slice(0,all?ids.length:12).map(i=>{
      const tr=node("tr"),bits=Ket.display.bits(i,readout.length),bars=node("td"),bar=node("span");
      bar.className="run-fraction";bar.style.setProperty("--freq",(100*counts[i]/shots)+"%");
      bar.textContent=tablePercent(100*counts[i]/shots,1);bars.append(bar);
      tr.append(node("th",bits),node("td",tablePercent(100*p[i],2)),bars,node("td",counts[i]));return tr;
    }));}
    rows(false);root.replaceChildren(head,note,wrap);
    if(ids.length>12){const all=node("button","Show all "+ids.length+" outcomes");all.type="button";all.onclick=()=>{rows(true);all.remove()};root.append(all);}
    root.append(node("small","Each shot is a new draw from the final ideal state. More shots reduce sampling variation, not noise bias. This run does not move the inspection timeline."));root.hidden=false;
    return result;
  }
  return {recipe,mount,prepare,prep,clear,simulate,execute,tableKind,watch:fn=>{listener=fn}};
})();
if (typeof module !== "undefined" && module.exports) module.exports = ExperimentDesign;
