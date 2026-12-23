"use strict";
const SchmidtView=(()=>{
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null){if(tag==="pre")n.textContent=text;else QuantumMath.setText(n,String(text));}if(cls)n.className=cls;return n;};
  const button=(text,fn)=>{const b=el("button",text);b.type="button";b.onclick=fn;return b;};
  const num=x=>x===0?"0":Math.abs(x)<1e-5?x.toExponential(3):Number(x.toPrecision(7)).toString();
  const numericalZero=s=>s.eligible&&s.amplitudes[1]>0;
  const secondValue=s=>numericalZero(s)?"approximately 0":num(s.amplitudes[1]);
  const second=s=>"\\(a_2\\) "+(numericalZero(s)?"":"= ")+secondValue(s);
  const eq=tex=>{const p=el("div",null,"qm-equation");p.append(QuantumMath.tex(tex,tex,true));return p;};
  const restName=s=>s.rest.length?"the subsystem {"+s.rest.map(q=>"q"+q).join(", ")+"}":"the empty remainder";
  const conclusion=s=>"q"+s.wire+(s.eligible?" is not entangled with ":" is entangled with ")+restName(s)+(s.eligible?" (numerical result).":".");
  const texNum=x=>num(x).replace(/e([+-]?\d+)/,"\\times 10^{$1}");
  const square=x=>String.raw`\left(`+x+String.raw`\right)^2`;
  const complex=(r,i)=>!i?texNum(r):!r?texNum(i)+"i":texNum(r)+(i<0?"-":"+")+texNum(Math.abs(i))+"i";
  const familiarComplex=(r,i)=>{
    const formatted=Ket.format.complex(r,i);
    return formatted.startsWith("≈")?complex(r,i):QuantumMath.toLatex(QuantumMath.scalar(formatted));
  };
  const matrixTex=rows=>String.raw`\begin{bmatrix}`+rows.map(row=>row.join(" & ")).join(String.raw`\\`)+String.raw`\end{bmatrix}`;
  function generalCards(host){
    const cards=el("div",null,"schmidt-calculation");cards.dataset.schmidtPrinciples="";
    for(const [title,text,formulas] of [
      ["1. Arrange the amplitudes","For a pure joint state, split off one qubit \\(q\\). \\(R\\) contains every other wire. Rows of \\(M\\) correspond to \\(q=0\\) and \\(q=1\\); columns enumerate the basis states of \\(R\\).",[String.raw`M\in\mathbb C^{2\times 2^{n-1}}`]],
      ["2. Read the Schmidt amplitudes","The singular values of \\(M\\) are the nonnegative Schmidt amplitudes. The paired Schmidt vectors are orthonormal; there are at most two terms. One term means \\(q\\) has its own pure statevector.",[String.raw`M=U\Sigma V^{\dagger}`,String.raw`|\psi\rangle=\sum_{k=1}^{r}a_k|u_k\rangle_q|v_k\rangle_R`,String.raw`a_1\geq a_2\geq0`,String.raw`a_1^2+a_2^2=1`]],
      ["3. Cross-check the reduced state","Multiply \\(M\\) by its conjugate transpose. The eigenvalues are the squared Schmidt amplitudes. Local purity is a cross-check, not the selection rule: rounding purity to 1 can hide weak entanglement.",[String.raw`\rho_q=MM^{\dagger}`,String.raw`\lambda_k=a_k^2`,String.raw`\mathcal P=\operatorname{Tr}(\rho_q^2)=\lambda_1^2+\lambda_2^2`]]
    ]){const c=el("section");c.append(el("h4",title),el("p",text),...formulas.map(eq));cards.append(c);}host.append(cards);
    host.append(el("p","For the selected split \\(q\\mid R\\), the mathematical conclusion is:"),eq(String.raw`\begin{aligned}a_2=0&\ \Longleftrightarrow\ \text{separable}\\a_2>0&\ \Longleftrightarrow\ \text{entangled}\end{aligned}`),
      el("p","The exact condition is zero, not a physical threshold. This test concerns one qubit versus the entire remaining subsystem. It does not identify individual entangled pairs: in a GHZ state every qubit is entangled with the other two as a subsystem, while each two-qubit reduced state is separable."));
    const details=el("details");details.dataset.schmidtNumerics="";details.append(el("summary","Implementation details: floating-point arithmetic"),
      el("p","The mathematical criterion is \\(a_2=0\\). The implementation uses \\(a_2\\leq "+texNum(Schmidt.EPSILON)+"\\) only to handle numerical error, not as a physical entanglement boundary. A computed pass provides numerical evidence of separability, not proof of exact equality. A nonzero value treated as numerical zero is displayed as approximately 0; the statevector and calculation are not changed. Arbitrarily weak nonzero entanglement is still entanglement."),
      el("p","The engine obtains Schmidt amplitudes directly with reorthogonalized QR and a small singular-value calculation. It does not recover the small amplitude by subtracting nearly equal eigenvalues or from rounded purity."));host.append(details);
  }
  function stateAt(host,state,n,text){
    const source=el("div",null,"schmidt-state-source");source.dataset.schmidtState="";source.append(el("p",text));
    const support=Array.from({length:state.length/2},(_,j)=>j).filter(j=>state[2*j]!==0||state[2*j+1]!==0),shown=support.slice(0,8);
    const terms=shown.map(j=>{
      const re=state[2*j],im=state[2*j+1],coefficient=re===1&&!im?"":im||re<0?"("+familiarComplex(re,im)+")":familiarComplex(re,im);
      return coefficient+String.raw`\lvert`+Ket.display.bits(j,n)+String.raw`\rangle`;
    });
    source.append(eq(String.raw`\lvert\psi\rangle\approx `+terms.join("+")+(shown.length<support.length?String.raw`+\cdots`:"")),
      el("p","Basis labels read left to right: "+Array.from({length:n},(_,q)=>"q"+q).join(" ")+"."+(shown.length<support.length?" State preview: first eight nonzero terms only; all amplitudes are used below.":"")));host.append(source);
  }
  function calculationCards(host,s){
    const steps=el("div",null,"schmidt-calculation");steps.dataset.schmidtNumbers="";host.append(steps);
    const part=(title)=>{const c=el("section");c.append(el("h4",title));steps.append(c);return c;};
    const matrix=part("1. Amplitude matrix \\(M\\)"),limit=Math.min(8,s.columns);
    const rows=s.rows.map(row=>Array.from({length:limit},(_,j)=>familiarComplex(row[2*j],row[2*j+1])));
    if(limit<s.columns)rows.forEach(row=>row.push(String.raw`\cdots`));
    matrix.append(el("p","Take the current circuit's amplitudes and put each into the row matching q"+s.wire+". \\(M\\) has 2 rows and "+s.columns+" column"+(s.columns===1?"":"s")+"; no gate or measurement is applied in this rearrangement."),
      eq("M\\approx"+matrixTex(rows)),
      el("p","Rows: q"+s.wire+" = 0, 1. Columns shown: "+Array.from({length:limit},(_,j)=>s.rest.length?Ket.display.bits(j,s.rest.length):"empty").join(", ")+". Read each column label left to right in wire order: "+(s.rest.map(q=>"q"+q).join(" ")||"none")+"."+(limit<s.columns?" Only the first eight columns are displayed; the calculation uses ALL columns.":"")),
      el("p","Familiar fractions and radicals are shown when recognized by the display formatter. Neither this formatting nor the rounded decimals below change the underlying amplitudes."));
    const svd=part("2. Computed Schmidt amplitudes"),a=s.amplitudes.map(texNum),w=s.weights.map(texNum);
    // Apply the existing rank decision to both displays, never threshold a weight on its own.
    if(numericalZero(s))a[1]=w[1]="0";
    svd.append(el("p","Apply the singular-value calculation to this complete 2 by "+s.columns+" matrix. Keep both amplitudes, largest first"+(s.columns===1?" (pad the second with zero for an empty remainder)":"")+". Displayed decimals are rounded; the decision uses the unrounded amplitude."),
      eq(String.raw`\begin{aligned}a_1&\approx `+a[0]+String.raw`\\a_2&\approx `+a[1]+String.raw`\end{aligned}`),
      el("p","\\(a_1\\) = "+num(s.amplitudes[0])+"; "+second(s)+"."),
      el("p","Normalization check: add the two squared amplitudes."),eq(w[0]+"+"+w[1]+"\\approx "+texNum(s.weights[0]+s.weights[1])),
      el("p",s.eligible?"The second amplitude is numerically zero: one Schmidt term is resolved. This is numerical evidence of a product across this split, not proof of an exact zero.":"The second amplitude is resolved as nonzero: two Schmidt terms are needed. The selected qubit cannot have its own pure statevector."));
    const raw=el("details");raw.dataset.schmidtRaw="";raw.append(el("summary","Unrounded \\(a_2\\)"),el("p",String(s.amplitudes[1])));svd.append(raw);
    const reduced=part("3. Reduced density matrix");
    reduced.append(el("p","For entry (i, j), multiply the value in row i by the complex conjugate of the value in row j "+(s.columns===1?"in the only column.":"in each column, then add the "+s.columns+" products.")+" The lower-left entry is the conjugate of the upper-right."));
    // Bound only the rendered sums, never the engine's calculation or its decision.
    for(const [i,j] of [[0,0],[0,1],[1,1]]){
      const terms=[];
      for(let k=0;k<s.columns;k++){
        const x=s.rows[i].slice(2*k,2*k+2),y=s.rows[j].slice(2*k,2*k+2);
        if(!x.some(Boolean)||!y.some(Boolean))continue;
        terms.push(i===j?String.raw`\left|`+complex(...x)+String.raw`\right|^2`:"("+complex(...x)+")\\overline{("+complex(...y)+")}");
      }
      const sum=terms.slice(0,4).join("+")+(terms.length>4?String.raw`+\cdots`:"")||"0";
      const entry="(\\rho_{q_"+s.wire+"})_{"+i+j+"}",value=complex(...s.rho[2*i+j]);
      reduced.append(eq(s.columns===1?
        "\\begin{gathered}"+entry+"\\\\\\approx "+sum+"\\\\\\approx "+value+"\\end{gathered}":
        entry+"\\approx "+sum+"\\approx "+value));
    }
    reduced.append(el("p","Zero products are omitted. Long sums show the first four nonzero terms; every column is included in the computed result."),
      eq("\\rho_{q_"+s.wire+"}\\approx"+matrixTex([s.rho.slice(0,2),s.rho.slice(2)].map(row=>row.map(z=>complex(...z))))),
      eq(String.raw`\lambda_1\approx `+square(a[0])+"\\approx "+w[0]),
      eq(String.raw`\lambda_2\approx `+square(a[1])+"\\approx "+w[1]),
      eq(String.raw`\begin{aligned}\mathcal P&\approx `+square(w[0])+String.raw`\\&\quad+`+square(w[1])+String.raw`\\&\approx `+texNum(s.purity)+String.raw`\end{aligned}`),
      el("p","Eigenvalues: "+num(s.weights[0])+", "+(numericalZero(s)?"approximately 0":num(s.weights[1]))+". Purity = "+num(s.purity)+". "+(s.eligible?"The reduced state is numerically pure.":"The reduced state is mixed; its displayed purity may still round to 1 for very weak entanglement.")));
    const verdict=el("div",null,"schmidt-verdict "+(s.eligible?"is-separable":"is-entangled"));verdict.dataset.schmidtConclusion="";
    verdict.append(el("strong",conclusion(s)),el("p",second(s)+". "+(s.rest.length?"This conclusion is about the whole remainder, not separate entangled pairs. The remaining wires may also be entangled among themselves.":"There is no other qubit in this register.")));host.append(verdict);
  }
  function inspect(host,s,{title="Work through the current circuit",state,stop,program}={}){
    host.replaceChildren();host.dataset.schmidtRank=s.rank;host.dataset.schmidtSecond=s.amplitudes[1];
    host.append(el("h3",title),el("p","Test q"+s.wire+" against "+restName(s)+". This is a one-qubit-versus-rest split, not a pairwise test."));
    if(state){
      const gate=stop&&program?.ops[stop-1];
      stateAt(host,state,s.n,gate?"Start from the all-zero register and apply G1 through G"+stop+" in order. The last applied gate is "+gate.g.toUpperCase()+" on "+gate.q.map(q=>"q"+q).join(", ")+(gate.a===undefined?"":" with angle "+num(gate.a)+" radians")+". Use the resulting pure state below; later gates have not run.":"No gate has run. Use the all-zero input state below.");
    }
    calculationCards(host,s);
  }
  function wireSummary(host,state,n,selected){
    const results=[];
    const section=el("section",null,"schmidt-wire-summary"),wrap=el("div",null,"practice-table"),table=el("table"),head=el("thead"),tr=el("tr"),body=el("tbody");section.dataset.schmidtWires="";
    section.append(el("h3","Which qubits separate from the rest?"),el("p","Each row is an independent one-qubit-versus-rest test of this same circuit state. This is not a table of entangled pairs. In particular, an unconnected wire can separate even when the remaining subsystem is entangled."));
    table.append(el("caption","All wires at the current checkpoint (computed amplitudes)"));["Split","\\(a_2\\)","Conclusion"].forEach(text=>tr.append(el("th",text)));head.append(tr);
    for(let q=0;q<n;q++){
      const s=q===selected.wire?selected:Schmidt.split(state,q),row=el("tr"),label=el("th","q"+q+" | "+(s.rest.length?"{"+s.rest.map(r=>"q"+r).join(", ")+"}":"empty remainder"));label.scope="row";row.dataset.schmidtWire=q;row.dataset.eligible=s.eligible;
      row.append(label,el("td",secondValue(s)),el("td",conclusion(s)));body.append(row);
      results.push("q"+q+" | rest: a2 "+(numericalZero(s)?"":"= ")+secondValue(s)+". "+conclusion(s));
    }
    table.append(head,body);wrap.append(table);section.append(wrap);host.append(section);
    return results;
  }
  function scanPrinciples(host){
    host.append(el("p","Start from the all-zero register and apply the reference gates in numbered order. After each gate, test EVERY qubit that gate acts on against all remaining qubits. Gates sharing a column are still inspected one numbered gate at a time."));
    const terms=el("details",null,"qmon-details");
    terms.append(el("summary","Five terms in the Schmidt scan"));
    for(const word of ["singular value","orthonormal","conjugate transpose","eigenvalue","GHZ state"]){
      const line=el("p");line.append(el("strong",word+": "),LessonFrame.glossary[word]);terms.append(line);
    }
    host.append(terms);
    generalCards(host);
  }
  function scanCalculation(host,row){
    const section=el("section");section.dataset.schmidtCalculation=row.stop+":"+row.wire;section.dataset.eligible=row.eligible;
    section.append(el("h4","q"+row.wire+" | rest: "+(row.eligible?"Eligible":"Not eligible")));
    calculationCards(section,row);host.append(section);
  }
  function scanner(host,program,{onSelect,actions,continuation}){
    const cursor=Schmidt.createScan(program),root=el("div",null,"schmidt-scanner");root.dataset.qmonScan="";host.replaceChildren(root);scanPrinciples(root);
    const summary=el("p",null,"schmidt-summary"),nav=el("div",null,"sp-actions"),slider=el("input"),label=el("output"),board=el("div"),detail=el("div",null,"schmidt-current"),selection=el("div",null,"qmon-selection"),wire=el("select"),verdict=el("p"),coneText=el("p");
    wire.setAttribute("aria-label","Checkpoint qubit");selection.append(wire,verdict,coneText);if(actions)selection.append(actions);verdict.setAttribute("role","status");verdict.dataset.qmonEligibility="";
    slider.type="range";slider.min=0;slider.max=program.ops.length;slider.value=0;slider.setAttribute("aria-label","Reference selection scan gate");
    const list=el("details"),wrap=el("div",null,"practice-table"),t=el("table"),head=el("thead"),hr=el("tr"),body=el("tbody");
    list.append(el("summary","All points computed so far"),wrap);["Gate","Tested qubit","\\(a_1\\)","\\(a_2\\)","Decision","Select"].forEach(x=>hr.append(el("th",x)));head.append(hr);t.append(head,body);wrap.append(t);
    let at=0,selected=null,timer=null,disposed=false,pic;
    const previous=button("Previous scan gate",()=>go(at-1)),next=button("Next scan gate",()=>go(at+1)),auto=button("Scan all gates",()=>{if(timer){pause();return;}if(at===program.ops.length)show(0);tick();});
    function pause(){clearTimeout(timer);timer=null;auto.textContent="Scan all gates";}
    function tick(){if(disposed)return;show(at+1);if(at<program.ops.length){auto.textContent="Pause scan";timer=setTimeout(tick,450);}else pause();}
    function choose(row){go(row.stop,row.wire);}
    function updateSelection(row){
      selected=row||null;selection.dataset.eligible=Boolean(row?.eligible);wire.disabled=!row;
      const current=cursor.result().records.filter(r=>r.stop===at);
      wire.replaceChildren(...current.map(r=>new Option("q"+r.wire+" - "+(r.eligible?"Eligible":"Not eligible"),r.wire)));if(row)wire.value=row.wire;
      verdict.textContent=row?(row.eligible?"Eligible":"Not eligible"):"No gate selected. Use Next scan gate to begin.";
      coneText.hidden=!row?.eligible;
      coneText.textContent="";
      if(row?.eligible){const cone=QMonLesson.cone(program.ops,row.stop,row.wire);coneText.textContent="Causal cone highlighted above: "+cone.indices.map(i=>"G"+(i+1)).join(", ")+". Trace backward from q"+row.wire+", include the earlier inputs of each connected multi-qubit gate, then replay these marked gates in forward order. Click Reconstruct candidate below to insert the two reads, resets and CUT replays.";}
      pic.update(at,cursor.result().records,row);onSelect(row||null);
    }
    function show(value,preferredWire=selected?.wire){
      at=Math.max(0,Math.min(program.ops.length,value));
      // Reviewing a checkpoint moves the view, not the scan's high-water mark.
      const scan=cursor.seek(Math.max(at,cursor.result().at));
      slider.value=at;label.textContent="Scanned "+scan.at+" / "+program.ops.length+" gates"+(at<scan.at?" · viewing "+(at?"G"+at:"input"):"");previous.disabled=at===0;next.disabled=at===program.ops.length;auto.disabled=!program.ops.length;
      summary.textContent=scan.records.length+" gate-qubit locations computed; "+scan.eligible.length+" eligible monitoring points. No result is computed for a later gate until the scan reaches it.";
      body.replaceChildren();scan.records.forEach(row=>{const tr=el("tr");tr.dataset.schmidtPoint=row.stop+":"+row.wire;tr.dataset.eligible=row.eligible;
        ["G"+row.stop+" · "+row.gate.toUpperCase(),"q"+row.wire,num(row.amplitudes[0]),row.eligible&&row.amplitudes[1]>0?"approximately 0":num(row.amplitudes[1]),row.eligible?"Eligible":"Not eligible"].forEach(x=>tr.append(el("td",x)));
        const td=el("td"),b=button("Select G"+row.stop+" q"+row.wire,()=>choose(row));td.append(b);tr.append(td);body.append(tr);
      });
      detail.replaceChildren();const current=scan.records.filter(r=>r.stop===at);
      if(at){detail.append(el("h3","Computed after G"+at+" · "+program.ops[at-1].g.toUpperCase()));stateAt(detail,scan.states[at],program.n,"Apply reference gates G1 through G"+at+" to the all-zero input. Use this same current state for each gate operand tested below; later gates have not run.");current.forEach(r=>scanCalculation(detail,r));}
      else detail.append(el("p","All qubits are initialized to |0>. No gate has run in this input state."));
      updateSelection(current.find(r=>r.wire===preferredWire)||current[0]);
    }
    function go(value,q){pause();show(value,q);}
    function restart(){cursor.seek(0);go(0);}
    nav.append(button("Restart scan",restart),previous,slider,next,auto,label);root.append(summary,nav,board,selection);if(continuation)root.append(continuation);root.append(detail,list);
    pic=QMonDiagram.candidates(board,program,{onStep:s=>go(s),onSelect:choose});slider.oninput=()=>go(+slider.value);wire.onchange=()=>{pause();updateSelection(cursor.result().records.find(r=>r.stop===at&&r.wire===+wire.value));};show(0);
    return {restart,select:go,destroy(){disposed=true;pause();},get:()=>cursor.result()};
  }
  const memory=new WeakMap();
  function render(root){
    const defaults={n:3,ops:[{g:"ry",q:[0],a:Math.PI/3},{g:"cx",q:[0,1]}]};
    const saved=memory.get(root)||{program:defaults,wire:0};memory.set(root,saved);
    const page=el("article",null,"sp-lab schmidt-lesson");page.dataset.entanglementCheck="";root.replaceChildren(page);
    const question=el("section");question.dataset.schmidtQuestion="";page.append(question);
    question.append(el("p","01 / The question","sp-kicker"),el("h2","Can this qubit have its own statevector?"),
      el("p","A pure joint state is separable across \\(q\\mid R\\) if it can be written as one state of \\(q\\) times one state of the rest. Otherwise \\(q\\) is entangled with the rest. A histogram, or a CNOT drawn on the circuit, does not answer that question."),
      eq(String.raw`|\psi\rangle=|u\rangle_q\otimes|v\rangle_R`));
    generalCards(question);
    const guide=el("ol",null,"schmidt-guide");["Build or edit a circuit. All wires start in |0>; only unitary gates run here.","Choose a qubit and a circuit checkpoint. The rest means every other wire, even if it is far away.","Read the two Schmidt amplitudes, then cross-check the reduced density matrix and purity."].forEach(x=>guide.append(el("li",x)));page.append(guide);
    const controls=el("div",null,"sp-actions"),board=el("div"),form=el("label"),wire=el("select"),status=el("p",null,"schmidt-summary"),report=el("section",null,"schmidt-inspection");
    form.append(el("span","Qubit to test"),wire);wire.setAttribute("aria-label","Qubit to test");controls.append(form);page.append(el("p","02 / Build and inspect","sp-kicker"),controls,board,status,report);
    let editor;
    function update(){
      const program=editor?.get()||saved.program,stop=editor?.getStep()??program.ops.length;
      if(wire.options.length!==program.n){wire.replaceChildren(...Array.from({length:program.n},(_,q)=>new Option("q"+q,q)));}
      saved.wire=Math.min(saved.wire,program.n-1);wire.value=saved.wire;
      const state=Ket.evolve(program.n,program.ops.slice(0,stop)),s=Schmidt.split(state,saved.wire);
      status.textContent="After "+stop+" / "+program.ops.length+" gates. Testing q"+saved.wire+" | rest. Overall state: pure (ideal unitary evolution).";
      inspect(report,s,{state,stop,program});
      const results=wireSummary(report,state,program.n,s);
      Foundation.registerEvidence(page,()=>[Foundation.circuitSummary(program.n,program.ops),status.textContent,...results].join("\n"));
      const plot=el("div",null,"schmidt-bloch");report.append(plot);BlochPlot.draw(plot,{vector:Ket.bloch(state,saved.wire),label:"q"+saved.wire+" reduced state"});
    }
    editor=CircuitWorkbench.mount(board,{title:"Build the state to test",program:saved.program,maxQubits:10,maxOps:64,onChange:p=>{saved.program=p;update();},onStep:update});
    wire.onchange=()=>{saved.wire=Number(wire.value);update();};
    const presets={"Product state":{n:3,ops:[{g:"ry",q:[0],a:.7},{g:"rz",q:[0],a:.4},{g:"h",q:[1]}]},
      "Bell pair + unrelated wire":{n:3,ops:[{g:"h",q:[0]},{g:"cx",q:[0,1]}]},
      "GHZ state":{n:3,ops:[{g:"h",q:[0]},{g:"cx",q:[0,1]},{g:"cx",q:[0,2]}]},
      "Unequal entanglement":defaults,"Three-qubit entanglement":{n:3,ops:[...defaults.ops,{g:"cx",q:[0,2]}]},
      "Entangle, then undo":{n:3,ops:[...defaults.ops,{g:"cx",q:[0,1]}]}};
    for(const [name,program] of Object.entries(presets))controls.append(button(name,()=>{editor.set(program);saved.program=editor.get();update();}));
    const warning=el("section",null,"schmidt-warning");warning.append(el("h2","A mixed local state is not always evidence of entanglement"),
      el("p","The equivalence above requires the WHOLE state to be pure. With noise, a random preparation or an ignored measurement, the whole state can already be mixed."),
      eq(String.raw`\rho_{\rm classical}=\tfrac12|00\rangle\langle00|+\tfrac12|11\rangle\langle11|`),
      el("p","This state has local purity 1/2 on both wires but is separable: it is a classical mixture of product states. For arbitrary mixed joint states, Schmidt decomposition of one statevector is not the right test. A local purity below 1 alone cannot certify entanglement."));
    const links=el("p");for(const [label,key] of [["Return to purity and mixed states","local-purity"],["Use this test to select QMon checkpoints","qmon"]]){const a=el("a",label);a.href="#lab="+key;links.append(a,document.createTextNode(" "));}warning.append(links);page.append(warning);
    const code=el("details");code.append(el("summary","Compute the same test with NumPy"),el("pre","# psi: normalized pure statevector in Qiskit's native bit order\n# q: the selected qubit; n: total qubit count\ntensor = np.asarray(psi).reshape((2,) * n)\nM = np.moveaxis(tensor, n - 1 - q, 0).reshape(2, -1)\na = np.linalg.svd(M, compute_uv=False)\na2 = a[1] if len(a) > 1 else 0.0\n# Numerical evidence, not proof of exact separability\nnumerical_candidate = a2 <= "+Schmidt.EPSILON+"\nrho_q = M @ M.conj().T\npurity = np.trace(rho_q @ rho_q).real"));question.append(code);
    code.querySelector("pre").prepend(document.createTextNode("import numpy as np\n\n"));
    update();const observer=new MutationObserver(()=>{if(page.parentNode!==root){editor.destroy();observer.disconnect();}});observer.observe(root,{childList:true});
  }
  return {inspect,scanner,render};
})();
