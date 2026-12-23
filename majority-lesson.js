"use strict";

const MajorityLesson = (() => {
  const teaching=typeof QecTeaching!=="undefined"?QecTeaching:require("./qec-teaching.js");
  function scientific(x){
    const [coefficient,exponent]=x.toExponential(2).split("e");
    return coefficient+" × 10"+exponent.replace(/[-0-9]/g,c=>c==="-"?"⁻":"⁰¹²³⁴⁵⁶⁷⁸⁹"[c]);
  }
  const pct=p=>{
    const x=p*100,rounded=Number(x.toFixed(2));
    if(rounded===100&&p<1)return ">99.99%";
    if(x>0&&rounded===0)return scientific(x)+"%";
    return (x!==rounded&&rounded===50?Number(x.toPrecision(9)):x.toFixed(2))+"%";
  };
  function changeText(p){
    // Factor the difference instead of subtracting nearly equal error rates.
    const delta=100*p*(1-p)*(2*p-1),size=Math.abs(delta);
    if(!size)return "No change";
    const value=size<1e-6?scientific(size):size<0.01?Number(size.toPrecision(4)):size.toFixed(2);
    return value+" pp "+(delta<0?"lower":"higher");
  }
  const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;};
  const math=(tex,label)=>Foundation.watchMath(QuantumMath.tex(tex,label,true));
  const link=(text,key)=>{const a=node("a",text);a.href="#lab="+key;return a;};
  function probabilities(p){
    const logical=teaching.majorityFailure(p);
    return {physical:p,logical,counts:[(1-p)**3,3*p*(1-p)**2,3*p*p*(1-p),p**3],
      regime:p===0||p===0.5||p===1?"equal":p<0.5?"better":"worse"};
  }
  function svgNode(tag,attrs={},text){
    const el=document.createElementNS("http://www.w3.org/2000/svg",tag);
    for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
    if(text!=null)el.textContent=text;return el;
  }
  function plot(compact=false){
    const id="majority-chart-"+(compact?"compact":"wide"),height=compact?264:312,bottom=compact?316:366;
    const svg=svgNode("svg",{viewBox:compact?"0 0 420 400":"0 0 800 440",role:"img",class:compact?"mv-chart-compact":"mv-chart-wide","aria-labelledby":id+"-title "+id+"-desc"});
    const desc=svgNode("desc",{id:id+"-desc"});
    svg.append(svgNode("title",{id:id+"-title"},"Physical versus logical error probability"),desc);
    const x=p=>(compact?84:76)+(compact?310:682)*p,y=p=>bottom-height*p;
    svg.append(svgNode("rect",{x:x(0),y:y(1),width:x(.5)-x(0),height,class:"mv-help-region"}),svgNode("rect",{x:x(.5),y:y(1),width:x(1)-x(.5),height,class:"mv-harm-region"}));
    for(let i=0;i<=4;i++){
      const p=i/4,label=p===0?"0":p===1?"1":String(p);
      svg.append(svgNode("line",{x1:x(0),y1:y(p),x2:x(1),y2:y(p),class:"mv-grid"}),svgNode("line",{x1:x(p),y1:y(0),x2:x(p),y2:y(1),class:"mv-grid"}),svgNode("text",{x:compact?72:60,y:y(p)+5,"text-anchor":"end"},label),svgNode("text",{x:x(p),y:compact?344:392,"text-anchor":"middle"},label));
    }
    svg.append(svgNode("text",{x:x(.25),y:28,"text-anchor":"middle",class:"mv-region-label"},compact?"Helps":"Lower logical error"),svgNode("text",{x:x(.75),y:28,"text-anchor":"middle",class:"mv-region-label"},compact?"Hurts":"Higher logical error"),svgNode("text",{x:x(.5),y:compact?380:428,"text-anchor":"middle"},compact?"Physical fault probability p":"Physical fault probability p (per data wire)"),svgNode("text",{transform:compact?"translate(18 184) rotate(-90)":"translate(22 210) rotate(-90)","text-anchor":"middle"},compact?"Error probability":"Output error probability"));
    svg.append(svgNode("path",{d:`M${x(0)},${y(0)}L${x(1)},${y(1)}`,class:"mv-baseline",fill:"none"}));
    const curve=Array.from({length:201},(_,i)=>{const p=i/200;return (i?"L":"M")+x(p)+","+y(teaching.majorityFailure(p));}).join("");
    svg.append(svgNode("path",{d:curve,class:"mv-curve",fill:"none"}),svgNode("line",{x1:x(.5),x2:x(.5),y1:y(0),y2:y(1),class:"mv-threshold"}));
    const cursor=svgNode("line",{y1:y(0),y2:y(1),class:"mv-cursor"}),baseline=svgNode("circle",{r:6,class:"mv-dot mv-physical-dot"}),logical=svgNode("circle",{r:6,class:"mv-dot mv-logical-dot"});
    svg.append(cursor,baseline,logical);
    return {svg,update(p){
      const q=teaching.majorityFailure(p);
      cursor.setAttribute("x1",x(p));cursor.setAttribute("x2",x(p));
      baseline.setAttribute("cx",x(p));baseline.setAttribute("cy",y(p));logical.setAttribute("cx",x(p));logical.setAttribute("cy",y(q));
      svg.dataset.p=p;svg.dataset.logical=q;
      desc.textContent=`The dashed blue line is p, the unencoded error probability. The solid red curve is 3p squared minus 2p cubed, after three-qubit majority decoding. They meet at 0, 0.5 and 1. Selected p: ${pct(p)}; logical error: ${pct(q)}.`;
    }};
  }
  function reliability(){
    const section=node("section",null,"mv-card mv-reliability");
    section.append(node("div","01 / Compare error rates","eyebrow"),node("h2","When do three wires beat one?"),node("p","p is the chance that each data wire suffers one protected fault during storage: X for the bit-flip code, or Z for the phase-flip code. Each wire has the same p and its fault is independent of the others. Encoding and recovery are ideal."));
    const controls=node("div",null,"mv-controls"),range=node("input"),number=node("input"),label=node("label","Physical fault probability p"),numberLabel=node("label","Exact p (0 to 1)");
    range.type="range";range.min="0";range.max="1";range.step="0.001";range.value="0.1";range.id="majority-p";label.htmlFor=range.id;
    number.type="number";number.min="0";number.max="1";number.step="any";number.value="0.1";number.id="majority-p-exact";numberLabel.htmlFor=number.id;
    const rangeBox=node("div"),numberBox=node("div");rangeBox.append(label,range);numberBox.append(numberLabel,number);controls.append(rangeBox,numberBox);
    const presets=node("div",null,"mv-presets");presets.setAttribute("aria-label","Try a physical error rate");
    const error=node("p",null,"qec-warning");error.hidden=true;error.id="majority-p-error";error.setAttribute("role","alert");number.setAttribute("aria-describedby",error.id);
    const metrics=node("div",null,"mv-metrics"),physical=node("strong"),logical=node("strong"),difference=node("strong");
    for(const [title,value,cls] of [["One unencoded wire",physical,"mv-physical"],["After majority decoding",logical,"mv-logical"],["Change in error rate",difference,"mv-change"]]){
      const card=node("div",null,cls);card.append(node("span",title),value);metrics.append(card);
    }
    const graphs=[plot(),plot(true)],scroll=node("div",null,"mv-chart-scroll"),legend=node("div",null,"mv-legend");
    scroll.append(...graphs.map(g=>g.svg));
    legend.append(node("span","Unencoded: p","mv-physical"),node("span","Majority: 3p² − 2p³","mv-logical"),node("span","Dashed divider: p = 0.5","mv-divider"));
    const interpretation=node("p",null,"mv-interpretation");interpretation.setAttribute("role","status");
    const derivation=node("details",null,"mv-derivation"),table=node("table"),head=node("thead"),hr=node("tr"),body=node("tbody"),cells=[];
    for(const text of ["Faults on 3 wires","Probability","Value at this p","Majority decision"])hr.append(node("th",text));head.append(hr);
    const expressions=["(1-p)^3","3p(1-p)^2","3p^2(1-p)","p^3"];
    for(let k=0;k<4;k++){
      const row=node("tr"),title=node("th",String(k)),expression=node("td"),value=node("td");title.scope="row";
      expression.append(math(expressions[k],"Probability of "+k+" faults"));row.dataset.failure=String(k>=2);row.append(title,expression,value,node("td",k<2?"Correct label":"Wrong logical label"));body.append(row);cells.push(value);
    }
    table.append(head,body);const tableWrap=Foundation.watchMath(node("div",null,"qec-table"));tableWrap.append(table);
    derivation.append(node("summary","Where does the red curve come from?"),node("p","The vote fails only when two or three labels are wrong. Exactly two faults have three possible locations: q0+q1, q0+q2 or q1+q2. Each pattern has probability p²(1−p). All three faults have probability p³."),math("P_{\\mathrm{logical}}=\\underbrace{\\binom{3}{2}p^2(1-p)}_{\\text{exactly two faults}}+\\underbrace{p^3}_{\\text{three faults}}=3p^2-2p^3","Logical error probability is the probability of at least two independent faults"),tableWrap);
    function update(p,keepDraft=false){
      const data=probabilities(p);range.value=String(p);if(!keepDraft)number.value=String(p);number.removeAttribute("aria-invalid");error.hidden=true;
      range.setAttribute("aria-valuetext",pct(p));graphs.forEach(g=>g.update(p));physical.textContent=pct(p);logical.textContent=pct(data.logical);
      difference.textContent=changeText(p);
      data.counts.forEach((v,k)=>cells[k].textContent=pct(v));
      interpretation.dataset.regime=data.regime;
      const explanation=data.regime==="better"?"The red curve is below the blue line: repetition reduces the logical error rate. More often than not, each wire is correct.":data.regime==="worse"?"The red curve is above the blue line: this standard majority decoder makes things worse. Each wire is more likely wrong than right.":p===.5?"At p = 0.5, each label is a fair coin. Majority voting cannot recover the lost information; both error rates are 50%.":p===0?"At p = 0, no wire is faulty. Both error rates are zero.":"At p = 1, all three labels flip. Both error rates are 100% for this standard decoder.";
      interpretation.textContent=`At p = ${p}: ${pct(p)} unencoded versus ${pct(data.logical)} after decoding. ${explanation}`;
    }
    range.oninput=()=>update(Number(range.value));
    number.oninput=()=>{
      const p=number.valueAsNumber;
      if(!Number.isFinite(p)||p<0||p>1){number.setAttribute("aria-invalid","true");error.textContent="Enter a probability from 0 to 1. The chart still shows the last valid value.";error.hidden=false;return;}
      update(p,true);
    };
    for(const [p,text] of [[.1,"p = 0.10: helps"],[.5,"p = 0.50: equal"],[.8,"p = 0.80: hurts"]]){
      const button=node("button",text);button.type="button";button.onclick=()=>update(p);presets.append(button);
    }
    section.append(controls,presets,error,metrics,legend,scroll,interpretation,node("p","The crossing at p = 0.5 is for this three-wire model and standard majority decoder, not a general fault-tolerance threshold. pp means percentage points.","mv-caption"),derivation,node("p","These are exact analytical probabilities, not sampled shots. They describe logical faults, not a universal state-infidelity value: an input invariant under the residual logical error can hide it. This model does not include correlated faults, faulty recovery gates, or simultaneous X and Z noise.","qec-scope"));
    update(.1);return section;
  }
  function voting(){
    const section=node("section",null,"mv-card mv-voting"),controls=node("div",null,"mv-vote-controls"),label=node("label","Protected fault"),select=node("select"),toggles=node("div",null,"mv-faults"),output=node("div");
    select.id="majority-basis";label.htmlFor=select.id;
    for(const [value,text] of [["bit","Bit flip X: vote on 0 / 1"],["phase","Phase flip Z: vote on + / −"]]){const option=node("option",text);option.value=value;select.append(option);}
    const choice=node("div");choice.append(label,select);controls.append(choice,toggles);
    let phase=false;const faults=new Set([1]),buttons=[];
    const readout=node("p",null,"mv-vote-status");readout.setAttribute("role","status");
    function update(){
      const qs=[...faults].sort(),gate=phase?"Z":"X";
      buttons.forEach((button,q)=>{button.textContent=gate+" on q"+q+": "+(faults.has(q)?"on":"off");button.setAttribute("aria-pressed",String(faults.has(q)));});
      readout.textContent=qs.length+" selected fault"+(qs.length===1?"":"s")+". "+(qs.length<2?"Both logical labels are recovered.":"The majority chooses the wrong logical label in both components.");
      output.replaceChildren(teaching.majorityPanel({phase,xs:phase?[]:qs,zs:phase?qs:[],selected:qs.length?qs.map(q=>gate+" on q"+q).join("; "):"No injected errors"}));
    }
    for(let q=0;q<3;q++){const b=node("button");b.type="button";b.onclick=()=>{faults.has(q)?faults.delete(q):faults.add(q);update();};buttons.push(b);toggles.append(b);}
    const clear=node("button","Remove all faults");clear.type="button";clear.onclick=()=>{faults.clear();update();};toggles.append(clear);
    select.onchange=()=>{phase=select.value==="phase";update();};
    section.append(node("div","02 / Inspect one fault pattern","eyebrow"),node("h2","Why does the vote tolerate one fault?"),node("p","Try no fault, one fault, then two. The switches below select a specific pattern; they do not use p or change the curve. The two cards track the components of an arbitrary encoded input, not two independent copies or two sampled outcomes."),controls,readout,output);
    const next=node("div",null,"mv-next");next.append(node("h3","Now inspect the actual recovery gates"),node("p","The circuit pages show encoding, parity checks, coherent recovery and an inverse-preparation test. Choose an input, toggle faults, set shots and run. These links open separate experiments; they do not overwrite those circuits."),link("Open bit-flip repetition code","bit-repetition"),link("Open phase-flip repetition code","phase-repetition"));section.append(next);
    update();return section;
  }
  function render(root){
    root.replaceChildren();const page=node("div",null,"majority-lesson");
    page.append(node("p","One wrong label can be outvoted by two correct labels. But adding wires also creates more places for faults. Explore that trade-off, then connect the vote to quantum recovery without measuring the stored amplitudes.","mv-lead"),reliability(),voting());
    const refs=node("footer");teaching.references(refs,{});page.append(refs);root.append(page);
  }
  return {render,probabilities,changeText};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=MajorityLesson;
