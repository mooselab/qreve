"use strict";
const NoiseWorkspace=(()=>{
  const copy=x=>JSON.parse(JSON.stringify(x));
  const initial=()=>({program:{title:"Noise experiment",n:1,ops:[{g:"h",q:[0]},{g:"rz",q:[0],a:.6},{g:"h",q:[0]}]},
    noise:{kind:"depolar",p:.04,time:5,t1:80,t2:60},shots:1000,wire:0,basis:"Z",scales:[1,2,3],degree:1});
  function create(){
    let master=initial(),revision=1;const local=new Map();
    function get(key){const draft=local.get(key)||{};return {...copy(master),...copy(draft),linked:key==="noise-compare"||(!draft.program&&!draft.noise),revision};}
    function update(key,change){
      const previous=get(key),next={...previous,...copy(change)};delete next.linked;delete next.revision;
      if(key==="noise-compare"){master=next;revision++;}
      else{
        const draft=copy(local.get(key)||{});
        const changedModel=["program","noise"].some(k=>k in change&&JSON.stringify(change[k])!==JSON.stringify(previous[k]));
        if(changedModel){draft.program=copy(next.program);draft.noise=copy(next.noise);}
        for(const [k,v] of Object.entries(change))if(k!=="program"&&k!=="noise")draft[k]=copy(v);
        local.set(key,draft);
      }
      return get(key);
    }
    function follow(key){local.delete(key);return get(key);}
    return {get,update,follow};
  }
  return {create};
})();
if(typeof module!=="undefined")module.exports=NoiseWorkspace;
