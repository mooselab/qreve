"use strict";
const NoiseExplorer=(()=>{
  const states={"Excited |1⟩":[0,0,-1],"Ground |0⟩":[0,0,1],"Superposition |+⟩":[1,0,0],"Phase state |+i⟩":[0,1,0],"Tilted pure state":[.5,.5,Math.SQRT1_2]};
  const channels={
    dephase:["Phase damping","Information about relative phase leaks to the environment. The off-diagonal entries fade, while Z-basis populations stay fixed.","(x, y, z) → ((1−d)x, (1−d)y, z)"],
    phase:["Random phase flip","Apply Z with probability p and do nothing otherwise. At p = ½ the equator disappears; p = 1 is a definite Z gate, not maximum mixing.","(x, y, z) → ((1−2p)x, (1−2p)y, z)"],
    depolar:["Depolarization","Replace the state by the maximally mixed state with probability p. All three components shrink equally. This p is the replacement probability, not the probability of each Pauli fault.","ρ′ = (1−p)ρ + pI/2"],
    t1:["Energy relaxation · T1","At zero bath temperature an excited qubit releases energy and relaxes toward |0⟩. Relaxation also damages coherence; without extra dephasing T2 = 2T1.","P₁(t) = P₁(0) exp(−t/T1)"],
    t2:["Relaxation and dephasing · T1 / T2","T1 sets population decay. T2 sets transverse coherence decay including relaxation and additional pure dephasing. In this Markovian model T2 cannot exceed 2T1.","1/T2 = 1/(2T1) + 1/Tφ"],
    readout:["Readout error","The recorded classical bit flips with probability p. The density matrix and Bloch vector before measurement remain unchanged. Only the detector statistics change.","P(record 0) = (1−p)P(0) + pP(1)"]
  };
  function evaluate(v,kind,{p=.4,time=40,t1=70,t2=45}={}){
    if(!(kind in channels)||v.length!==3||!v.every(Number.isFinite)||Math.hypot(...v)>1+1e-10||!Number.isFinite(p)||p<0||p>1||![time,t1,t2].every(Number.isFinite)||time<0||t1<=0||t2<=0||(kind==="t2"&&t2>2*t1))throw Error("Invalid channel or time constants.");
    let [x,y,z]=v;
    if(kind==="t1"||kind==="t2"){const a=Math.exp(-time/t1),b=Math.exp(-time/(kind==="t1"?2*t1:t2));x*=b;y*=b;z=1+(z-1)*a;}
    if(kind==="dephase"||kind==="phase"){const b=1-(kind==="phase"?2:1)*p;x*=b;y*=b;}
    if(kind==="depolar"){x*=1-p;y*=1-p;z*=1-p;}
    const out=[x,y,z],sq=w=>w.reduce((s,c)=>s+c*c,0);
    const dot=out.reduce((s,c,i)=>s+c*v[i],0);
    return {out,purity:(1+sq(out))/2,fidelity:Math.min(1,(1+dot+Math.sqrt(Math.max(0,1-sq(v))*Math.max(0,1-sq(out))))/2),
      density:[(1+z)/2,x/2,-y/2,(1-z)/2],recorded:out.map(c=>(1+(kind==="readout"?1-2*p:1)*c)/2)};
  }
  function decayPlot(host,v,kind,params){
    const end=300,w=396,h=103,x=t=>42+340*t/end,y=p=>12+(1-p)*h;
    const value=(t,j)=>{const [a,b,c]=evaluate(v,kind,{...params,time:t}).out;return j?Math.hypot(a,b):(1-c)/2;};
    const series=[0,1].map(j=>Array.from({length:101},(_,i)=>x(3*i).toFixed(2)+","+y(value(3*i,j)).toFixed(2)).join(" "));
    const t=params.time;
    host.innerHTML='<h3>Two clocks, one qubit</h3><p>Track the excited-state population (blue) and transverse coherence (red, dashed). The vertical marker is your selected wait time.</p>'+
      '<svg class="decay-plot" viewBox="0 0 '+w+' 148" role="img" aria-label="Decay versus elapsed time in microseconds"><path d="M42 12V115H382" fill="none" stroke="#8093a9"/><path d="M42 63.5H382" stroke="#dbe4ee"/>'+
      '<text x="10" y="16">1</text><text x="10" y="68">½</text><text x="10" y="118">0</text><text x="42" y="140">0 µs</text><text x="330" y="140">300 µs</text>'+
      '<line x1="'+x(t)+'" y1="9" x2="'+x(t)+'" y2="115" stroke="#58708a"/>'+
      series.map((s,j)=>'<polyline fill="none" stroke-width="2.4" stroke="'+(j?'#ae324b':'#19539a')+'" '+(j?'stroke-dasharray="5 3"':'')+' points="'+s+'"/>').join("")+'</svg>'+
      '<p class="teach-mono">At '+t+' µs: P(1) = '+value(t,0).toFixed(3)+' · transverse length = '+value(t,1).toFixed(3)+'.</p>';
  }
  function render(root){
    root.innerHTML='<article class="teach-page noise-theory"><p class="eyebrow">One qubit · one channel</p><h2>What changes when a qubit gets noisy?</h2><p>Prepare the same qubit twice on screen. The first is an ideal reference; the second passes through the selected channel. Begin with |+⟩ and watch what the Z detector misses.</p><div class="teach-controls"><label>Preparation<select name="preparation"></select></label><label>Noise channel<select name="channel"></select></label><label data-level>Strength <output></output><input name="strength" type="range" min="0" max="100" value="55"></label><label data-time>Elapsed time <output></output><input name="time" type="range" min="0" max="300" value="50"></label><label data-time>T1 <output></output><input name="t1" type="range" min="5" max="180" value="80"></label><label data-t2>T2 <output></output><input name="t2" type="range" min="1" max="160" value="48"></label></div><div class="teach-formula" data-explanation></div><div class="teach-twins"><figure><figcaption>Ideal state</figcaption><div data-ideal></div></figure><figure><figcaption>After the channel</figcaption><div data-noisy></div></figure></div><p data-values class="teach-mono"></p><div class="teach-twins"><section><h3>Density matrix</h3><p>Diagonal: populations. Off-diagonal: coherence.</p><pre data-density></pre></section><section><h3>What would a detector see?</h3><table><thead><tr><th>Axis</th><th>Ideal P(+)</th><th>Recorded P(+)</th></tr></thead><tbody></tbody></table><small>These are exact probabilities; on the Z axis the + outcome is bit 0.</small></section></div><p class="teach-prompt" data-prompt></p><p><a href="#lab=noise-compare">Compare sampled executions</a> · <a href="#lab=zne">Explore zero-noise extrapolation</a> · <a href="#lab=pec">Explore QPD / PEC</a></p></article>';
    const $=q=>root.querySelector(q),sel=$('[name=preparation]'),kind=$('[name=channel]');
    const trace=document.createElement("section");trace.className="decay-card";$('[data-values]').after(trace);
    Object.keys(states).forEach(k=>sel.add(new Option(k,k)));sel.selectedIndex=2;
    Object.entries(channels).forEach(([k,v])=>kind.add(new Option(v[0],k)));
    const fmt=v=>Number((Math.abs(v)<.00005?0:v).toFixed(4)).toString(),ket=a=>a.map(fmt).join(", ");
    function draw(){
      const k=kind.value,v=states[sel.value],thermal=k==="t1"||k==="t2";
      const control=n=>$('[name='+n+']'),value=n=>+control(n).value;
      $('[data-level]').hidden=thermal;root.querySelectorAll("[data-time]").forEach(e=>e.hidden=!thermal);$('[data-t2]').hidden=k!=="t2";
      control("t2").max=2*value("t1");
      for(const n of ["strength","time","t1","t2"])control(n).parentNode.querySelector("output").textContent=value(n)+(n==="strength"?"%":" µs");
      const params={p:value("strength")/100,time:value("time"),t1:value("t1"),t2:value("t2")},r=evaluate(v,k,params);
      trace.hidden=!thermal;if(thermal)decayPlot(trace,v,k,params);
      $('[data-explanation]').textContent=channels[k][1]+"   "+channels[k][2]+(k==="t2"?"   Tφ = "+(params.t2===2*params.t1?"∞":fmt(1/(1/params.t2-1/(2*params.t1)))+" µs")+".":"");
      BlochPlot.draw($('[data-ideal]'),{vector:v,label:"Ideal reference"});
      BlochPlot.draw($('[data-noisy]'),{vector:r.out,previous:v,label:"After "+channels[k][0]});
      $('[data-values]').textContent="Ideal r = ("+ket(v)+")  →  r′ = ("+ket(r.out)+")   |   Purity = "+fmt(r.purity)+"   |   Fidelity to input = "+fmt(r.fidelity);
      const matrix=(x,y,z)=>{const w=(s)=>fmt(x/2)+(s*y<0?" − ":" + ")+fmt(Math.abs(y/2))+"i";return "[ "+fmt((1+z)/2)+"      "+w(-1)+" ]\n[ "+w(1)+"      "+fmt((1-z)/2)+" ]";};
      $('[data-density]').textContent="Before\n"+matrix(...v)+"\nAfter\n"+matrix(...r.out);
      $("tbody").replaceChildren(...r.recorded.map((p,i)=>{const tr=document.createElement("tr");for(const s of ["XYZ"[i],fmt((1+v[i])/2),fmt(p)]){const td=document.createElement("td");td.textContent=s;tr.append(td);}return tr;}));
      $('[data-prompt]').textContent=thermal?"Try |1⟩, then |+⟩. Which experiment reveals energy loss, and which exposes lost coherence?":"Try |+⟩, then |0⟩. Does an unchanged Z histogram mean the state is unchanged? Compare the X column and the arrow length.";
    }
    root.querySelectorAll("select,input").forEach(c=>{c.oninput=draw;c.onchange=draw;});draw();
  }
  return {evaluate,render};
})();
if(typeof module!=="undefined")module.exports=NoiseExplorer;
