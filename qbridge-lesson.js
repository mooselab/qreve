"use strict";

const QBridgeLesson=(()=>{
  const sim=typeof module!=="undefined"&&module.exports?require("./engine.js"):Ket;
  const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
  const fmt=x=>Number(x.toPrecision(6)).toString();
  function observation(count,shots){
    if(!Number.isSafeInteger(shots)||shots<1||shots>1e7||!Number.isSafeInteger(count)||count<0||count>shots)throw Error("Use whole numbers: 1 to 10,000,000 shots, and a count from 0 to shots.");
    // trainer_v2 bounds POS for logit but preserves a supplied empirical POF.
    const empirical=count/shots,pos=Math.max(1e-6,Math.min(1-1e-6,empirical));
    return {empirical,pos,pof:1-empirical,logOdds:Math.log(pos/(1-pos)),shotScale:1/Math.sqrt(shots)};
  }
  function survival(idle,t1,t2){
    if(![idle,t1,t2].every(Number.isFinite)||idle<0||t1<=0||t2<=0||t2>2*t1)throw Error("Use idle time >= 0, T1 > 0, and 0 < T2 <= 2 T1, all in microseconds.");
    return [Math.exp(-idle/t1),Math.exp(-idle/t2)];
  }
  // Logical wire dependencies only: real model inputs use a backend-transpiled DAG.
  function graph(program){
    sim.check(program.n,program.ops);
    const nodes=Array.from({length:program.n},(_,q)=>({id:q,label:"in q"+q,q:[q],level:0,kind:"in"})),edges=[],last=nodes.map(x=>x.id);
    function add(label,qs,kind,source){
      const parents=[...new Set(qs.map(q=>last[q]))],id=nodes.length;
      const level=1+Math.max(...parents.map(i=>nodes[i].level));
      const n={id,label,q:[...qs],level,kind,source};nodes.push(n);
      for(const from of parents)edges.push({from,to:id,q:qs.filter(q=>last[q]===from)});
      for(const q of qs)last[q]=id;
    }
    program.ops.forEach((op,i)=>add("G"+(i+1)+" "+op.g.toUpperCase(),op.q,"gate",i));
    for(let q=0;q<program.n;q++)add("out q"+q,[q],"out");
    return {nodes,edges,depth:Math.max(...nodes.map(n=>n.level))};
  }
  function math(tex){return Foundation.watchMath(QuantumMath.tex(tex,tex,true));}
  function panel(k,title){const s=node("section",null,"ns-section qb-section");s.append(node("p",k,"eyebrow"),node("h2",title));return s;}
  function link(text,url){const a=node("a",text);a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a;}
  function card(title,text){const c=node("section",null,"ns-note");c.append(node("h3",title),node("p",text));return c;}
  function field(form,label,value){const l=node("label"),c=node("input");c.type="number";c.value=value;c.step="any";l.append(node("span",label),c);form.append(l);return c;}
  function table(headers,rows,caption){
    const wrap=node("div",null,"ns-table"),t=node("table"),head=node("thead"),hr=node("tr"),body=node("tbody");
    wrap.tabIndex=0;wrap.setAttribute("role","region");wrap.setAttribute("aria-label",caption);headers.forEach(text=>{const th=node("th",text);th.scope="col";hr.append(th);});head.append(hr);
    rows.forEach(row=>{const tr=node("tr");row.forEach((text,i)=>{const c=node(i?"td":"th",text);if(!i)c.scope="row";tr.append(c);});body.append(tr);});t.append(node("caption",caption),head,body);wrap.append(t);return wrap;
  }
  const palette=["#0000aa","#de0000","#187777","#547c38","#94631c","#526483","#8d405d"];
  let graphSerial=0;
  function vector(title,blocks){
    const fig=node("figure",null,"qb-vector"),row=node("div",null,"qb-vector-row");
    row.tabIndex=0;row.setAttribute("role","region");row.setAttribute("aria-label",title+"; scroll horizontally with Left and Right arrow keys");
    fig.append(node("figcaption",title),row);
    blocks.forEach(([label,value,description],i)=>{
      const block=node("div",null,"qb-feature-block");block.style.setProperty("--feature-color",palette[i%palette.length]);
      block.setAttribute("role","group");block.setAttribute("aria-label",label);
      block.append(node("code",value),node("span",label));
      if(description)block.append(node("small",description));
      row.append(block);
    });
    return fig;
  }
  function featureGraph(program,settings={duration:.1,t1:80,t2:60,gateError:.01,readoutError:.02}){
    const {duration,t1,t2,gateError,readoutError}=settings;
    survival(0,t1,t2);
    if(![duration,gateError,readoutError].every(Number.isFinite)||duration<0||gateError<0||gateError>1||readoutError<0||readoutError>1)throw Error("Use nonnegative duration and error probabilities between 0 and 1.");
    const g=graph(program),types=["in","out",...new Set(program.ops.map(o=>o.g))];
    for(const n of g.nodes){
      const op=n.source==null?null:program.ops[n.source],parents=g.edges.filter(e=>e.to===n.id);
      n.start=Math.max(0,...parents.map(e=>g.nodes[e.from].end));n.duration=op?duration:0;n.end=n.start+n.duration;
      const slot=[n.duration/t1,n.duration/t2,op?gateError:0,readoutError];
      if(![n.start,n.end,...slot].every(Number.isFinite))throw Error("Duration and coherence times must produce finite features.");
      const angle=op&&sim.rotated.includes(op.g)?op.a:0;
      // Use the same range reduction as the simulated gate, even for very large angles.
      const principal=Math.atan2(Math.sin(angle),Math.cos(angle));
      const fullTurn=[2,4].some(k=>Math.abs(angle)===k*Math.PI);
      const wrapped=fullTurn?0:principal>=Math.PI-2*Number.EPSILON?-Math.PI:principal;
      n.features={type:types.map(t=>+(t===(op?.g||n.kind))),first:slot,second:n.q.length>1?[...slot]:[0,0,0,0],twoQubit:+(n.q.length===2),layer:n.level/Math.max(1,g.depth),index:n.id/Math.max(1,g.nodes.length-1),angles:[wrapped,0,0]};
    }
    for(const e of g.edges){
      e.id=e.from+":"+e.to;e.idle=Math.max(0,g.nodes[e.to].start-g.nodes[e.from].end);
      const factors=survival(e.idle,t1,t2);e.features=[...factors,...(e.q.length>1?factors:[0,0]),(g.nodes[e.to].level-g.nodes[e.from].level)/Math.max(1,g.depth)];
    }
    return {...g,types};
  }
  function execute(program,shots){
    sim.check(program.n,program.ops);
    if(!Number.isInteger(shots)||shots<1||shots>8192)throw Error("Use 1-8192 whole shots.");
    const probabilities=sim.probabilities(sim.evolve(program.n,program.ops)),counts=sim.sample(probabilities,shots);
    // With free angles, a near-cancellation may be real. Confirm zeros using
    // Pauli gates for exact half turns (equivalent up to a global phase).
    const exactTurns=program.ops.every(({g,a})=>a==null||a%(g==="cp"?Math.PI:Math.PI/2)===0);
    const floor=sim.display.amplitudeRoundoff(program.ops.length)**2;
    let displayProbabilities=exactTurns?probabilities.map(p=>p<=floor?0:p):probabilities.slice();
    if(!exactTurns&&probabilities.some(p=>p>0&&p<=floor)){
      const ops=program.ops.flatMap(op=>{
        if(!["rx","ry","rz"].includes(op.g)||op.a%Math.PI!==0)return [op];
        return op.a%(2*Math.PI)===0?[]:[{g:op.g.slice(1),q:op.q}];
      });
      const check=sim.probabilities(sim.evolve(program.n,ops));
      displayProbabilities=probabilities.map((p,i)=>p<=floor&&check[i]===0?0:p);
    }
    return {n:program.n,shots,probabilities,displayProbabilities,counts,features:counts.map(c=>observation(c,shots))};
  }
  function graphLayout(g){
    // Reserve a row through every skipped column, just like a node. Wires
    // travelling together share one route, not several coincident paths.
    const half=50,layers=Array.from({length:g.depth+1},()=>[]);
    for(const n of g.nodes)layers[n.level].push(n);
    for(const edge of g.edges){
      for(let l=g.nodes[edge.from].level+1;l<g.nodes[edge.to].level;l++)layers[l].push(edge);
    }
    const rank=layers[0].map(n=>n.id);
    const center=item=>item.q.reduce((sum,q)=>sum+rank[q],0)/item.q.length;
    const positions=new Map(),routes=new Map(g.edges.map(e=>[e,[]]));
    let bottom=0;
    for(const items of layers){
      // Carry the incoming wire order forward so a join does not force
      // unrelated links to cross back through it in the following column.
      items.sort((a,b)=>center(a)-center(b));
      let row=0;
      for(const item of items){
        const y=44+(row+(item.q.length-1)/2)*76;
        item.q.slice().sort((a,b)=>rank[a]-rank[b]).forEach(q=>rank[q]=row++);
        if(routes.has(item))routes.get(item).push(y);
        else positions.set(item.id,{y,height:44});
        bottom=Math.max(bottom,y);
      }
    }
    // Sort ports by their neighbours on each face, independently of gate
    // operand order. Keep adjacent ports farther apart than a hit radius.
    const portYs=new Map(g.edges.map(e=>[e,{}]));
    for(const n of g.nodes){
      const pos=positions.get(n.id);
      for(const side of ["from","to"]){
        const outgoing=side==="from";
        const adjacent=e=>routes.get(e).at(outgoing?0:-1)??positions.get(outgoing?e.to:e.from).y;
        const links=g.edges.filter(e=>e[side]===n.id).sort((a,b)=>adjacent(a)-adjacent(b));
        pos.height=Math.max(pos.height,28*(links.length-1)+16);
        links.forEach((e,i)=>{portYs.get(e)[side]=pos.y+(i-(links.length-1)/2)*28;});
      }
    }
    // Steeper diagonals need a wider channel to leave the middle of
    // each curve clear of the other 44px hit strokes.
    let gap=80;
    for(const [edge,ys] of routes){
      const {from,to}=portYs.get(edge);
      ys.unshift(from);ys.push(to);
      for(let i=1;i<ys.length;i++)gap=Math.max(gap,Math.ceil(1.55*Math.abs(ys[i]-ys[i-1])));
    }
    const pitch=2*half+gap;
    for(const n of g.nodes)positions.get(n.id).x=66+n.level*pitch;
    function path(e){
      const ys=routes.get(e);
      let x=positions.get(e.from).x+half,d="M"+x+" "+ys[0];
      for(let i=1;i<ys.length;i++){
        // Cross early when two links swap rows, not at their midpoints.
        const bend=x+gap*.1;
        d+=" C"+bend+" "+ys[i-1]+" "+bend+" "+ys[i]+" "+(x+gap)+" "+ys[i];
        x+=pitch;
        if(i<ys.length-1)d+=" H"+x;
      }
      return d;
    }
    return {positions,path,width:Math.max(620,g.depth*pitch+132),height:Math.max(150,bottom+44)};
  }
  function drawGraph(host,program,settings){
    host.replaceChildren();
    const controls=node("details",null,"qb-feature-settings"),form=node("form",null,"ns-controls"),fields={},error=node("p",null,"qb-caution");
    controls.append(node("summary","Feature inputs: user-defined, not device calibration"),form);error.hidden=true;error.setAttribute("role","alert");
    for(const [key,label] of [["duration","Gate duration (microseconds)"],["t1","T1 (microseconds)"],["t2","T2 (microseconds)"],["gateError","Gate error probability"],["readoutError","Readout error probability"]]){
      fields[key]=field(form,label,settings[key]);fields[key].min=0;
      fields[key].dataset.featureInput=key;
      if(key.endsWith("Error"))fields[key].max=1;
    }
    form.onsubmit=e=>e.preventDefault();
    const picture=node("figure",null,"qb-graph"),detail=node("div",null,"qb-selected-features");detail.dataset.qbridgeNode="";detail.setAttribute("aria-live","polite");detail.setAttribute("aria-atomic","true");
    picture.tabIndex=0;picture.setAttribute("role","group");picture.setAttribute("aria-label","Scrollable logical dependency graph");
    host.append(controls,error,picture,detail);
    let selected={kind:"node",id:program.n},g;
    function paint(){
      try{
        if(Object.values(fields).some(f=>!f.value.trim()))throw Error("Complete the feature inputs.");
        for(const key of Object.keys(fields))settings[key]=Number(fields[key].value);
        g=featureGraph(program,settings);error.hidden=true;
      }catch(e){error.hidden=false;error.textContent=e.message;picture.replaceChildren();detail.replaceChildren();delete detail.dataset.featureKind;return;}
      const {positions,path,width,height}=graphLayout(g);
      const NS="http://www.w3.org/2000/svg",arrow="qb-arrow-"+(++graphSerial);
      const svg=(tag,attrs={},text)=>{const e=document.createElementNS(NS,tag);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));if(text)e.textContent=text;return e;};
      const drawing=svg("svg",{viewBox:"0 0 "+width+" "+height,width,height,role:"group","aria-label":"Circuit dependency graph: select a node or an edge"});
      const defs=svg("defs"),marker=svg("marker",{id:arrow,viewBox:"0 0 8 8",refX:8,refY:4,markerWidth:6,markerHeight:6,orient:"auto"});
      marker.append(svg("path",{d:"M0 0 L8 4 L0 8 Z",fill:"context-stroke"}));defs.append(marker);drawing.append(defs);
      function choose(kind,id){selected={kind,id};show();}
      for(const e of g.edges){
        const d=path(e);
        const group=svg("g",{role:"button",tabindex:0,"aria-label":"Inspect edge "+g.nodes[e.from].label+" to "+g.nodes[e.to].label+", shared wires: "+e.q.map(q=>"q"+q).join(", "),"data-edge":e.id});
        group.append(svg("title",{},"Shared wires: "+e.q.map(q=>"q"+q).join(", ")),svg("path",{d,class:"qb-edge-hit"}),svg("path",{d,class:"qb-edge","marker-end":"url(#"+arrow+")"}));
        group.onclick=()=>choose("edge",e.id);group.onkeydown=ev=>{if(["Enter"," "].includes(ev.key)){ev.preventDefault();choose("edge",e.id);}};drawing.append(group);
      }
      for(const n of g.nodes){
        const {x,y,height}=positions.get(n.id),b=svg("g",{transform:"translate("+x+","+y+")",role:"button",tabindex:0,"aria-label":"Inspect "+n.label,"data-node":n.id});
        b.append(svg("rect",{x:-50,y:-height/2,width:100,height,rx:6,class:"qb-node"}),svg("text",{x:0,y:5,"text-anchor":"middle"},n.label));
        b.onclick=()=>choose("node",n.id);b.onkeydown=e=>{if(["Enter"," "].includes(e.key)){e.preventDefault();choose("node",n.id);}};drawing.append(b);
      }
      picture.replaceChildren(node("figcaption","Select a node or edge · Tab, then Enter / Space"),drawing);show();
    }
    function show(){
      detail.replaceChildren();
      for(const e of picture.querySelectorAll("[data-node],[data-edge]")){
        const active=selected.kind==="node"?e.dataset.node===String(selected.id):e.dataset.edge===selected.id;
        e.classList.toggle("qb-selected",active);e.setAttribute("aria-pressed",String(active));
      }
      if(selected.kind==="edge"){
        const e=g.edges.find(x=>x.id===selected.id);if(!e)return;
        detail.dataset.featureKind="edge";detail.append(node("h4","Edge features · "+g.nodes[e.from].label+" → "+g.nodes[e.to].label),node("small","Shared wires: "+e.q.map(q=>"q"+q).join(", ")+" · idle gap: "+fmt(e.idle)+" microseconds"));
        if(e.q.length>2){detail.append(node("p","Decompose gates with more than two wires before constructing two-slot edge features.","qb-caution"));return;}
        detail.append(vector("Edge vector",[
            ["First shared wire",e.features.slice(0,2).map(fmt).join(", "),"Energy and phase retained: exp(−gap/T1), exp(−gap/T2)."],
            ["Second shared wire",e.features.slice(2,4).map(fmt).join(", "),"Same factors, or zeros if absent."],
            ["Layer difference",fmt(e.features[4]),"Levels apart divided by graph depth."]
          ]));return;
      }
      const n=g.nodes[selected.id]||g.nodes[0],f=n.features;detail.dataset.featureKind="node";
      detail.append(node("h4","Node features · "+n.label),node("small","Wires: "+n.q.map(q=>"q"+q).join(", ")+" · start "+fmt(n.start)+" microseconds"));
      if(n.q.length>2){detail.append(node("p","Decompose this gate into one- and two-qubit gates before constructing two-slot node features.","qb-caution"));return;}
      detail.append(vector("Node vector",[
        ["node_type",f.type.join(", "),"One slot per type; only the selected type is 1."],
        ["First wire",f.first.map(fmt).join(", "),"Duration/T1, duration/T2, gate and readout error probabilities."],
        ["Second wire",f.second.map(fmt).join(", "),"Same four values for the other wire, or zeros if absent."],
        ["flag_is_two_qubit",String(f.twoQubit),"1 for a two-qubit gate, 0 otherwise."],
        ["layer_norm",fmt(f.layer),"Node level divided by graph depth."],
        ["index_norm",fmt(f.index),"Position in dependency order: id / (nodes − 1), starting at 0."],
        ["gate_params",f.angles.map(fmt).join(", "),"Gate angles in radians, wrapped to [−π, π)."]
      ]),node("small","Local type slots: "+g.types.join(", ")+". Absent wire / parameter slots = 0."));
    }
    form.oninput=paint;paint();
    return ()=>{
      if(!error.hidden)return "Invalid graph inputs: "+error.textContent;
      const {duration,t1,t2,gateError,readoutError}=settings;
      const inputs="Graph inputs: duration="+duration+" µs, T1="+t1+" µs, T2="+t2+" µs, gate error="+gateError+", readout error="+readoutError;
      const edge=selected.kind==="edge"?g.edges.find(e=>e.id===selected.id):null;
      const focus=edge?"edge "+g.nodes[edge.from].label+" to "+g.nodes[edge.to].label+", idle gap "+fmt(edge.idle)+" µs":"node "+g.nodes[selected.id].label;
      return inputs+"\nLogical graph: "+g.nodes.length+" nodes, "+g.edges.length+" edges; inspecting "+focus+".";
    };
  }
  const mounts=new WeakMap();
  function render(root,terms){
    mounts.get(root)?.();root.replaceChildren();const page=node("article",null,"noise-studio qb-lesson");page.dataset.qbridgeLesson="";root.append(page);
    const cfg=NoiseStudio.state.get("qbridge"),settings={duration:.1,t1:80,t2:60,gateError:.01,readoutError:.02};
    const intro=node("header",null,"ns-intro");intro.append(node("p","QBridge","eyebrow"),node("h2","From observed outcomes to an estimated ideal distribution"),
      node("p","Build a circuit, sample its output, and inspect the two feature groups QBridge uses to estimate an ideal distribution."),
      node("small","Feature demonstration only. No trained model or denoised prediction runs here."));page.append(intro);
    const help=node("section",null,"ns-note qb-words");
    for(const [word,meaning] of [
      ["POS and POF","For outcome t, probability of success (POS) is count / shots bounded to [0.000001, 0.999999]. Probability of failure (POF) is 1 − count / shots, using the original frequency."],
      ["Logit","logit(p) = ln(p / (1 − p)) turns a probability into a score. Bounding POS keeps this score finite even at zero or all shots."],
      ["DAG","A directed acyclic graph has no loop. Arrows follow each wire from its input through successive gates to its output. Each input, gate or output is a node."],
      ["Graph transformer","A neural network reads the nodes and edges and produces a graph embedding: a list of numbers summarizing the whole circuit."],
      ["MLP and LN","A multilayer perceptron (MLP) learns to combine numbers through layers of connected units. Layer normalization (LN) centers and rescales the numbers in a vector."]
    ]){
      const item=node("p");item.append(node("strong",word+": "),meaning);help.append(item);
    }
    (terms||intro).append(help);
    const build=panel("01 / Circuit","Build the circuit"),builder=node("div"),origin=node("p"),follow=node("button","Use the shared noise circuit again");
    follow.type="button";
    function originText(){const s=NoiseStudio.state.get("qbridge");origin.textContent=s.linked?"Using the shared Compare executions circuit.":"Independent QBridge teaching circuit.";follow.hidden=s.linked;}
    follow.onclick=()=>{NoiseStudio.state.follow("qbridge");render(root,terms);};originText();build.append(origin,follow,builder);page.append(build);
    const features=panel("02 / Features","Two feature groups"),obs=node("section",null,"qb-feature-family qb-observation"),graphGroup=node("section",null,"qb-feature-family qb-graph-family");
    obs.dataset.featureFamily="observation";graphGroup.dataset.featureFamily="graph";
    obs.append(node("p","A / Observation features","eyebrow"),node("h3","Run the circuit, then select an outcome"));
    const form=node("form",null,"ns-controls"),shots=field(form,"Shots",1000),run=node("button","Run ideal shots"),outcome=node("select"),outcomeLabel=node("label"),status=node("p"),distribution=node("div"),obsResult=node("div");
    shots.step=1;shots.min=1;shots.max=8192;shots.required=true;run.type="submit";run.className="primary";form.append(run);outcomeLabel.className="qb-outcome";outcomeLabel.append(node("span","Outcome t"),outcome);outcome.setAttribute("aria-label","Outcome t");outcome.disabled=true;
    obsResult.dataset.qbridgeFeatures="";obsResult.setAttribute("aria-live","polite");status.setAttribute("role","status");status.dataset.qbridgeStatus="";
    obs.append(node("small","Teaching counts are ideal; deployed QBridge takes noisy-device counts."),form,status,distribution,outcomeLabel,obsResult);
    graphGroup.append(node("p","B / Graph features","eyebrow"),node("h3","Node features + Edge features"),node("small","This graph keeps idle wires. Each gate starts as soon as its inputs are ready. All gates share your settings. The deployed model uses a circuit rewritten for a specific device and a fixed list of gate types."));
    const graphHost=node("div");graphGroup.append(graphHost);features.append(obs,graphGroup);page.append(features);
    let workbench,report=null;
    function clear(){
      report=null;outcome.disabled=true;outcome.replaceChildren();distribution.replaceChildren();obsResult.replaceChildren();
      status.textContent="Run the complete current circuit to calculate observation features.";
      run.disabled=!shots.value.trim()||!Number.isInteger(+shots.value)||+shots.value<1||+shots.value>8192;
      shots.setAttribute("aria-invalid",String(run.disabled));
      if(run.disabled)status.textContent="Use 1-8192 whole shots.";
    }
    function showOutcome(){
      if(!report)return;const i=+outcome.value,f=report.features[i];
      obsResult.replaceChildren(vector("Observation vector · "+sim.display.bits(i,report.n)+" · "+report.counts[i]+" / "+report.shots+" shots",[
        ["POS",fmt(f.pos),"Bounded success rate."],["POF",fmt(f.pof),"1 − count / shots."],["logit(POS)",fmt(f.logOdds),"Log of success odds."],["1 / sqrt(shots)",fmt(f.shotScale),"Typical scale of sampling noise."]
      ]));
    }
    form.onsubmit=e=>{
      e.preventDefault();clear();if(run.disabled)return;
      try{
        report=execute(workbench.get(),+shots.value);outcome.replaceChildren(...report.counts.map((c,i)=>new Option(sim.display.bits(i,report.n)+" · "+c+" counts",i)));outcome.disabled=false;
        outcome.value=report.counts.indexOf(Math.max(...report.counts));status.textContent="Completed "+report.shots+" ideal shots of the current circuit. Read bitstrings left to right: "+Array.from({length:report.n},(_,q)=>"q"+q).join(" ")+".";
        const histogram=node("figure",null,"qb-histogram"),legend=node("div",null,"qb-legend");
        legend.append(node("span","Exact ideal probability","qb-key-probability"),node("span","Sampled frequency","qb-key-frequency"));
        histogram.append(node("figcaption","Distribution of measured outcomes"),legend);
        report.counts.forEach((c,i)=>{const row=node("div",null,"qb-hist-row"),bars=node("div",null,"qb-hist-bars"),p=node("span",null,"qb-probability"),f=node("span",null,"qb-frequency");
          p.style.width=100*Math.min(1,report.displayProbabilities[i])+"%";f.style.width=100*c/report.shots+"%";bars.append(p,f);bars.setAttribute("aria-hidden","true");
          row.append(node("code",sim.display.bits(i,report.n)),bars,node("span",c+" / "+report.shots));histogram.append(row);
        });
        distribution.replaceChildren(histogram,table(["Outcome","Ideal p(t)","Count","Frequency"],report.counts.map((c,i)=>[sim.display.bits(i,report.n),fmt(report.displayProbabilities[i]),c,fmt(c/report.shots)]),"Outcome counts and frequencies"));
        showOutcome();
      }catch(err){clear();status.textContent=err.message;}
    };
    shots.oninput=clear;outcome.onchange=showOutcome;
    const model=panel("03 / Prediction","Combine the two feature groups"),flow=node("div",null,"qb-model-flow");
    flow.append(card("Graph features","Node + edge vectors → graph transformer → graph embedding"),card("Observation features","Outcome vector → learned scale and shift"),card("Prediction","Condition the graph embedding → outcome score → normalized distribution"));
    model.append(flow,math("\\tilde h_t=(1+\\gamma_t)\\odot\\mathrm{LN}(h_{\\mathrm{graph}})+\\beta_t"),
      math("r_t=\\mathrm{MLP}_{\\mathrm{graph}}(\\tilde h_t)+\\mathrm{MLP}_{\\mathrm{obs}}(x_{\\mathrm{obs},t})"),
      node("small","Training target: this circuit's ideal probabilities, including any programming bug."));page.append(model);
    const output=panel("04 / Output","Evaluate the estimated distribution");
    output.append(math("c_t=\\min(1,\\max(0,r_t)),\\qquad\\hat p_t=\\frac{c_t}{\\sum_u c_u}\\quad(\\sum_u c_u>0)"),
      math("H(p,q)=\\frac1{\\sqrt2}\\sqrt{\\sum_t(\\sqrt{p_t}-\\sqrt{q_t})^2},\\qquad\\mathrm{TVD}(p,q)=\\frac12\\sum_t|p_t-q_t|"),
      node("small","Denoising: compare with this circuit's ideal output. Correctness: compare with the intended specification."));page.append(output);
    const sources=panel("Reference","QBridge");sources.append(link("Backend-Aware Graph Learning for Denoising Outcome Distributions in Quantum Program Testing","https://arxiv.org/abs/2607.23211"));page.append(sources);
    let graphEvidence;
    workbench=CircuitWorkbench.mount(builder,{title:"Circuit workspace",program:cfg.program,maxQubits:5,maxOps:128,onChange:p=>{NoiseStudio.state.update("qbridge",{program:p});originText();clear();graphEvidence=drawGraph(graphHost,p,settings);}});
    clear();graphEvidence=drawGraph(graphHost,cfg.program,settings);
    Foundation.registerEvidence(page,()=>{
      const {n,ops}=workbench.get();
      const lines=[Foundation.circuitSummary(n,ops),origin.textContent,graphEvidence(),"Ideal shots: "+(shots.value||"(missing)")];
      if(!report)lines.push("No completed run for these settings. "+status.textContent);
      else{
        const i=Number(outcome.value),f=report.features[i],bits=j=>sim.display.bits(j,n);
        lines.push("Counts (q0 first): "+report.counts.map((c,j)=>bits(j)+"="+c).join(", "),
          "Selected outcome "+bits(i)+": "+report.counts[i]+" / "+report.shots+" shots; frequency="+fmt(f.empirical)+"; exact ideal P="+fmt(report.displayProbabilities[i]),
          "Observation: POS="+fmt(f.pos)+", POF="+fmt(f.pof)+", logit(POS)="+fmt(f.logOdds)+", 1 / sqrt(shots)="+fmt(f.shotScale));
      }
      lines.push("Feature demonstration only. No trained model or denoised prediction runs here.");
      return lines.join("\n");
    });
    let observer;const destroy=()=>{observer?.disconnect();workbench.destroy();help.remove();mounts.delete(root);};mounts.set(root,destroy);
    observer=new MutationObserver(()=>{if(page.parentElement!==root)destroy();});observer.observe(root,{childList:true});
  }
  return {render,graph,observation,survival,featureGraph,execute};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=QBridgeLesson;
