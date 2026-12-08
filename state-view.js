/* Logical indices remain little-endian; presentation labels read q0, q1, ... . */
"use strict";
const StateView = (() => {
  const K = typeof module !== "undefined" && module.exports ? require("./engine.js") : Ket;
  const PAGE = 12, TILE = 8, EPS = 1e-12;
  const views = new WeakMap(), matrices = new WeakMap();
  const bits = K.display.bits;
  const ket = (i, n) => "|" + bits(i, n) + "⟩";
  const fmt = x => x === 0 ? "0" : Math.abs(x) < 1e-4 ? x.toExponential(3) : String(+x.toPrecision(5));
  const range = n => Array.from({length:n}, (_,i) => i);
  function node(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function toolbar(...items) {
    const e = node("div", "sv-toolbar"); e.append(...items); return e;
  }
  function label(text, control) {
    const e = node("label"); e.append(text + " ", control); return e;
  }
  function button(text, action) {
    const e = node("button", "", text); e.type = "button"; e.onclick = action; return e;
  }
  function table(head, rows) {
    const wrap = node("div", "sv-scroll"), t = node("table", "sv-table");
    const h = t.createTHead().insertRow();
    for (const value of head) {
      const cell = node("th", "", value); cell.scope = "col"; h.append(cell);
    }
    const body = t.createTBody();
    for (const values of rows) {
      const row = body.insertRow();
      values.forEach((value,i) => {
        const cell = node(i ? "td" : "th");
        if (!i) cell.scope = "row";
        cell.append(value); row.append(cell);
      });
    }
    wrap.append(t); return wrap;
  }
  function pager(refresh, name) {
    let page = 0;
    const prev = button("Previous", () => { page--; refresh(); });
    const next = button("Next", () => { page++; refresh(); });
    const status = node("output"), bar = toolbar(prev, status, next);
    bar.setAttribute("role","group"); bar.setAttribute("aria-label",name+" pages");
    return {bar, reset() { page = 0; }, start(length) {
      const pages = Math.ceil(length / PAGE);
      page = Math.max(0, Math.min(page, pages - 1));
      prev.disabled = page === 0; next.disabled = page + 1 >= pages;
      status.textContent = length ? (page*PAGE+1) + "–" + Math.min((page+1)*PAGE,length) + " of " + length : "0 results";
      return page * PAGE;
    }};
  }
  function checkVector(v,n) {
    if (!Number.isInteger(n) || n < 1 || n > 10 || !v || v.length !== 2*(1<<n))
      throw Error("Expected a full interleaved statevector on 1 to 10 qubits.");
  }
  const complex = K.format.complex, expression = K.display.state;
  const plural = (count, word) => count + " " + word + (count === 1 ? "" : "s");
  // One test, used by every view of the circuit page (studio.js asks here too): in a pure
  // register a wire is entangled with the rest exactly when its Bloch arrow is shorter than 1.
  // "Shorter" means below 0.99999, far above rounding noise.
  const LINKED_BELOW = 0.99999;
  const linked = length => length < LINKED_BELOW;
  // Two decimals, but an arrow that counts as shorter than 1 never prints as "1.00".
  const arrow = length => linked(length) && length >= .995 ? length.toFixed(5) : (Math.abs(length) < .0005 ? 0 : length).toFixed(2);
  function entanglement(v,n) {
    if (n === 1) return "A single qubit has no other qubit to be entangled with.";
    const mixed = [];
    for (let q=0;q<n;q++) {
      const mask=1<<q; let p0=0,p1=0,re=0,im=0;
      for (let j=0;j<v.length/2;j++) if (!(j & mask)) {
        const k=j|mask,a=v[2*j],b=v[2*j+1],c=v[2*k],d=v[2*k+1];
        p0+=a*a+b*b; p1+=c*c+d*d; re+=a*c+b*d; im+=b*c-a*d;
      }
      // Wire q has the 2x2 reduced matrix [[p0, c], [c*, p1]]; its arrow length is sqrt(1 - 4 det).
      if (linked(Math.sqrt(Math.max(0, 1-4*(p0*p1-re*re-im*im))))) mixed.push("q"+q);
    }
    return mixed.length ? "Entanglement: each of " + mixed.join(", ") + " is entangled with the rest of the register: its Bloch arrow is shorter than 1 (below 0.99999). These amplitudes hold what no single sphere shows." :
      "No entanglement is detected at this precision: every wire's Bloch arrow has length 1 (at least 0.99999), so the register is a product of single-wire states. Multiple basis terms alone do not imply entanglement.";
  }
  function project(i, readout) {
    return readout.reduce((value,q,j) => value | (((i>>q)&1)<<j), 0);
  }
  function createView(root) {
    let data, rows, support, reference, distribution, observed, selected;
    const title=node("h3"), summary=node("p","sv-ket"), note=node("p","sv-note");
    const order=node("p","sv-note sv-order"), bars=node("figure","sv-bars");
    const guide=node("p","sv-note"), guideBox=node("details","sv-guide");
    guideBox.append(node("summary","","How to read amplitudes, signs and phases"),guide);
    const basis=node("div"), hist=node("div"), histTitle=node("summary");
    const search=node("input"); search.type="search"; search.placeholder="e.g. 010";
    const all=node("input"); all.type="checkbox";
    const pages=pager(drawBasis,"Basis amplitudes"), bins=pager(drawHistogram,"Readout distribution");
    search.oninput=all.onchange=()=>{pages.reset();drawBasis();};
    const readoutTable=node("details","sv-readout");
    readoutTable.append(histTitle,hist,bins.bar);
    root.replaceChildren(title,summary,note,order,bars,guideBox,
      toolbar(label("Find bits",search),label("Include zero / tiny amplitudes",all)),
      basis,pages.bar,readoutTable);
    // Signed bars with their mean: the picture used for phase inversion and inversion about
    // the mean. Only for small registers whose amplitudes are real up to a global phase.
    function drawBars() {
      const {v,n}=data, N=1<<n;
      // Preserve FigureView controls: removing them on input blur shifts buttons
      // further down the page between pointerdown and click.
      bars.querySelectorAll(':scope > svg, :scope > figcaption').forEach(child=>child.remove());
      bars.hidden=true;
      if (N>16) return;
      // Fix the unobservable global phase so that the mean amplitude is positive, as in the usual
      // Grover bar diagrams: phase inversion then visibly pushes the marked bar below zero.
      let sumRe=0, sumIm=0;
      for (let i=0;i<N;i++) { sumRe+=v[2*i]; sumIm+=v[2*i+1]; }
      const angle=Math.hypot(sumRe,sumIm)>1e-9 ? Math.atan2(sumIm,sumRe) : Math.atan2(v[2*reference+1],v[2*reference]);
      const c=Math.cos(angle), s=Math.sin(angle), real=[];
      for (let i=0;i<N;i++) {
        const re=v[2*i]*c+v[2*i+1]*s, im=v[2*i+1]*c-v[2*i]*s;
        if (Math.abs(im)>1e-9) return;
        real.push(Math.abs(re)<1e-12 ? 0 : re);
      }
      const mean=real.reduce((a,b)=>a+b,0)/N, ns="http://www.w3.org/2000/svg";
      const el=(tag,atts,text)=>{const e=document.createElementNS(ns,tag);for(const [k,val] of Object.entries(atts))e.setAttribute(k,val);if(text!==undefined)e.textContent=text;return e;};
      const slot=N>8 ? 34 : 68, left=44, width=left+N*slot+120, zero=78, unit=58, y=a=>zero-unit*a;
      const svg=el("svg",{viewBox:"0 0 "+width+" 164",width,height:164,role:"img",
        "aria-label":"Signed amplitudes of "+N+" basis states; their mean is "+K.format.real(mean)+". Coefficients are in the table below."});
      for (const tick of [1,0,-1]) svg.append(el("text",{x:left-8,y:y(tick)+3,"text-anchor":"end"},tick>0?"+1":String(tick)));
      svg.append(el("line",{x1:left,x2:left+N*slot,y1:zero,y2:zero,class:"sv-zero"}));
      real.forEach((a,i)=>{
        const x=left+i*slot+slot*.2, h=Math.abs(unit*a);
        if (h>.01) svg.append(el("rect",{x,y:a>0?zero-h:zero,width:slot*.6,height:h,class:a>0?"sv-bar-pos":"sv-bar-neg","data-amplitude":a}));
        if (N<=8 && a) svg.append(el("text",{x:x+slot*.3,y:a>0?zero-h-4:zero+h+11,"text-anchor":"middle"},K.format.real(a)));
        svg.append(el("text",{x:x+slot*.3,y:158,"text-anchor":"middle",class:"sv-bar-ket"},bits(i,n)));
      });
      svg.append(el("line",{x1:left,x2:left+N*slot,y1:y(mean),y2:y(mean),class:"sv-mean"}),
        el("text",{x:left+N*slot+5,y:y(mean)+3,class:"sv-mean-label"},"mean "+K.format.real(mean)));
      bars.dataset.mean=String(mean);
      bars.append(svg,node("figcaption","","Signed amplitudes, with the global phase chosen so that their mean (dashed line) is not negative. A bar's square is its probability, so flipping a bar below zero (phase inversion) changes no probability; reflecting every bar about the mean does."));
      bars.hidden=false;
    }
    function drawBasis() {
      const {v,n}=data, query=search.value.trim();
      const matches=(all.checked ? rows : support).filter(i=>bits(i,n).includes(query));
      const start=pages.start(matches.length), refAngle=Math.atan2(v[2*reference+1],v[2*reference]);
      const values=matches.slice(start,start+PAGE).map(i=>{
        const r=v[2*i],s=v[2*i+1],mag=Math.hypot(r,s);
        const delta=Math.atan2(s,r)-refAngle;
        let phase=Math.atan2(Math.sin(delta),Math.cos(delta))*180/Math.PI;
        if(phase<-180+1e-9)phase=180;   // a half turn prints as 180°, never as −180°
        const display=node("span","sv-phase");
        if(mag<=EPS)display.textContent="No phase";
        else{
          const dial=node("i");dial.setAttribute("aria-hidden","true");
          dial.style.setProperty("--phase",-phase+"deg");
          display.append(dial,fmt(Math.abs(phase)<1e-10 ? 0 : phase)+"°");
        }
        const coefficient=node("span","sv-coefficient",complex(r,s));
        coefficient.title="Numerical coefficient: "+r+(s<0?" − ":" + ")+Math.abs(s)+"i";
        return [ket(i,n),coefficient,fmt(r*r+s*s),display];
      });
      basis.replaceChildren(values.length ? table(["Basis","Amplitude α","Ideal |α|²","Relative phase"],values) :
        node("p","sv-note","No matching basis states. Try fewer bits or include zero / tiny amplitudes."));
    }
    function drawHistogram() {
      const start=bins.start(distribution.length), values=[];
      for (let i=start;i<Math.min(start+PAGE,distribution.length);i++) {
        const p=distribution[i], meter=node("span","sv-meter"), fill=node("i");
        fill.style.width=Math.min(100,100*p)+"%"; meter.append(fill);
        const ideal=node("span","sv-prob"); ideal.append(meter,fmt(p));
        const row=[selected.length ? bits(i,selected.length) : "(no bits)",ideal];
        if (observed) row.push(String(observed[i]));
        values.push(row);
      }
      const header=["Readout bits","Ideal probability"];
      // These counts come from the shots taken at the current step, not from the whole-circuit run.
      if (observed) header.push("Counts at this step ("+plural(data.shots,"shot")+")");
      hist.replaceChildren(table(header,values));
    }
    return input => {
      const {v,n,step,readout,counts}=input;
      const qs=readout==null ? range(n) : Array.from(readout);
      if (qs.some((q,j)=>!Number.isInteger(q)||q<0||q>=n||(j>0&&qs[j-1]>=q)))
        throw Error("Readout qubits must be distinct, ascending circuit indices.");
      if (counts!=null && counts.length!==(1<<n)) throw Error("Expected full basis counts.");
      if (!data || n!==data.n) { pages.reset(); search.value=""; all.checked=false; }
      if (!selected || selected.join()!==qs.join()) bins.reset();
      selected=qs; data=input; rows=range(1<<n); support=[]; reference=0;
      distribution=new Float64Array(1<<qs.length); observed=counts==null ? null : new Float64Array(distribution.length);
      let peak=-1, tiny=0;
      for (const i of rows) {
        const r=v[2*i],s=v[2*i+1],p=r*r+s*s,bin=project(i,qs);
        if (p>peak+1e-12) { reference=i; peak=p; }   // near-ties go to the lowest index
        if (Math.hypot(r,s)>EPS) support.push(i); else if (r||s) tiny++;
        distribution[bin]+=p; if (observed) observed[bin]+=counts[i];
      }
      title.textContent="Logical statevector · step "+step;
      summary.textContent=support.length<=6 ? expression(v,n,support,tiny>0) :
        support.length+" of "+rows.length+" basis amplitudes above 10⁻¹²";
      note.textContent=entanglement(v,n);
      order.hidden=n===1;
      order.textContent="Read each displayed bitstring from left to right: "+range(n).map(q=>"q"+q).join(", ")+". The first bit belongs to the top circuit wire. Internal Qiskit indexing is converted for display; the circuit has not been reversed.";
      guide.textContent="Read each basis label from left to right: q0, q1, ... . Each signed or complex coefficient α gives probability |α|². Phase is relative to "+ket(reference,n)+
        ": a minus sign means a 180° turn, and multiplying by i means +90°. Relative phase affects interference in later gates; a common phase does not. Phase is not reported for |α| ≤ 10⁻¹². Common coefficients use fractions or radicals (√2/2 ≈ 0.707107), matched at floating-point precision. Other coefficients use ≈ for rounded decimals. Hover over a table coefficient for its numerical value.";
      drawBars();
      histTitle.textContent="Full readout table at this step · left to right: "+(qs.length ? qs.map(q=>"q"+q).join(" ") : "no qubits selected");
      drawBasis(); drawHistogram();
    };
  }
  function createMatrix(root) {
    let data;
    const result=node("div"), caption=node("p","sv-note");
    function axis(name) {
      const select=node("select"); select.onchange=draw;
      return {select,label:label(name,select)};
    }
    const row=axis("Rows"),col=axis("Columns"),controls=toolbar(row.label,col.label);
    root.replaceChildren(caption,controls,result);
    function draw() {
      const {v,n,imag}=data, size=1<<n, a=Number(row.select.value), b=Number(col.select.value);
      const width=Math.min(TILE,size), header=["ρ",...range(width).map(j=>ket(b+j,n))];
      const values=range(width).map(i=>{
        const r=v[2*(a+i)],s=v[2*(a+i)+1];
        return [ket(a+i,n),...range(width).map(j=>{
          const u=v[2*(b+j)],w=v[2*(b+j)+1],f=imag ? s*u-r*w : r*u+s*w;
          const value=node("span","sv-entry",K.format.real(f)); value.title=String(f);
          value.style.backgroundColor="rgba("+(f<0 ? "218,118,85," : "91,154,133,")+Math.min(.6,Math.abs(f))+")";
          return value;
        })];
      });
      result.replaceChildren(table(header,values));
    }
    return (v,n,component)=>{
      if (!data || n!==data.n) {
        const size=1<<n;
        for (const {select} of [row,col]) {
          select.replaceChildren();
          for (let i=0;i<size;i+=TILE) {
            const opt=node("option","",i+"–"+Math.min(i+TILE-1,size-1)); opt.value=String(i); select.append(opt);
          }
        }
        controls.hidden=size<=TILE;
      }
      const imag=/^imag(?:inary)?$/i.test(component);
      data={v,n,imag};
      caption.textContent=(imag ? "Imaginary" : "Real")+" part of ρ[row, column] = α[row] × conjugate(α[column]). Decimal tile indices correspond to the binary basis labels.";
      draw();
    };
  }
  function render(input) {
    checkVector(input.v,input.n);
    const root=document.getElementById("state-view");
    if (!root) return;
    if (!views.has(root)) views.set(root,createView(root));
    views.get(root)(input);
  }
  function matrix(v,n,component="Real") {
    checkVector(v,n);
    const root=document.getElementById("matrix");
    if (!root) return;
    if (!matrices.has(root)) matrices.set(root,createMatrix(root));
    matrices.get(root)(v,n,component);
  }
  return {render,matrix,linked,arrow};
})();
if (typeof module!=="undefined") module.exports=StateView;
