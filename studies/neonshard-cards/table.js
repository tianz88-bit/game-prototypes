// Table coordinates use the height of the inspection view as a unit.
// Cards retain identity when their deck order or hand arrangement changes.
export function createTable(THREE, names, createCard, camera, controls, inspect, motionAllowed) {
  const group=new THREE.Group(), deck=[...names], hand=[], objects=new Map();
  let fanned=false, running=null;
  const buttons=[...controls.querySelectorAll('[data-action]')];
  const status=controls.querySelector('output');
  const smooth=t=>t*t*(3-2*t);
  function dimensions(){
    const width=2*camera.position.z*Math.tan(camera.fov*Math.PI/360)*camera.aspect;
    const height=width/camera.aspect;
    const scale=Math.min(width/6.6,height/6.9,.59);
    return {scale,width:Math.min(width,8*scale),height:Math.min(height,7.2*scale)};
  }
  function poses(){
    const {scale,width,height}=dimensions(), map=new Map();
    deck.forEach((name,i)=>map.set(name,[hand.length?-width*.28:0,height*.18+i*.005,i*.022,0,Math.PI,-.07,scale]));
    hand.forEach((name,i)=>{
      const n=hand.length, u=n===1?0:2*i/(n-1)-1;
      map.set(name,[u*Math.min(width*.34,(n-1)*scale*.53),-height*.22-(fanned?.36*u*u:0)*scale,
        .24+i*.033,0,0,fanned?-.40*u:0,scale]);
    });
    return map;
  }
  function pose(mesh,p){
    mesh.position.fromArray(p);mesh.rotation.set(p[3],p[4],p[5],'YXZ');mesh.scale.setScalar(p[6]);
  }
  function snapshot(){
    return new Map([...objects].map(([k,m])=>[k,[m.position.x,m.position.y,m.position.z,m.rotation.x,m.rotation.y,m.rotation.z,m.scale.x]]));
  }
  function refresh(){
    status.textContent=deck.length+' in deck · '+hand.length+' in hand';
    buttons.forEach(b=>b.disabled=!!running || (b.dataset.action==='draw'&&!deck.length));
  }
  function layout(){const map=poses();for(const [n,m] of objects)pose(m,map.get(n))}
  function begin(){
    if(!objects.size)for(const n of names){const mesh=createCard(n);objects.set(n,mesh);group.add(mesh)}
    running=null;group.visible=true;layout();refresh();
  }
  function perform(action){
    if(running)return;
    const start=snapshot(),oldOrder=[...deck,...hand],split=Math.ceil(oldOrder.length/2);
    let moving=null;
    if(action==='draw'){if(!deck.length)return;moving=deck.pop();hand.push(moving)}
    if(action==='fan'){if(!hand.length)hand.push(...deck.splice(0).reverse());fanned=!fanned}
    if(action==='stack'||action==='shuffle'){
      deck.splice(0,deck.length,...oldOrder);hand.length=0;fanned=false;
      if(action==='shuffle'){
        const left=deck.splice(0,split),right=deck.splice(0);
        while(left.length||right.length){
          const pile=Math.random()*(left.length+right.length)<left.length?left:right;
          deck.push(pile.shift());
        }
        if(deck.every((n,i)=>n===oldOrder[i]))deck.push(deck.shift());
      }
    }
    running={action,start,oldOrder,moving,time:0,duration:action==='shuffle'?1.45:.80};
    controls.querySelector('[data-action=fan]').textContent=fanned?'Square hand':'Fan hand';
    if(!motionAllowed()){running=null;layout()}
    refresh();
  }
  function update(dt){
    if(!running)return;
    const anim=running;anim.time+=dt;
    const raw=motionAllowed()?Math.min(1,anim.time/anim.duration):1, dest=poses(),{scale}=dimensions();
    for(const [n,m] of objects){
      const from=anim.start.get(n),to=dest.get(n),i=anim.oldOrder.indexOf(n);
      let t=raw;
      if(anim.action==='stack'||anim.action==='fan')t=Math.min(1,Math.max(0,(raw-.016*i)/.88));
      const p=from.map((v,j)=>THREE.MathUtils.lerp(v,to[j],smooth(t)));
      if(anim.action==='shuffle'){
        // Gather, split the two packets, riffle alternately, then square.
        const gather=smooth(Math.min(1,raw/.28)), side=i<4?-1:1;
        const merge=Math.max(0,Math.min(1,(raw-.50-.024*(i%4))/.31));
        const spread=smooth(Math.max(0,Math.min(1,(raw-.23)/.23)))*(1-smooth(merge));
        for(let j=0;j<7;j++)p[j]=THREE.MathUtils.lerp(from[j],to[j],gather);
        p[0]+=side*scale*1.13*spread;p[5]+=side*.12*spread;
        p[2]+=.20*spread+.24*Math.sin(Math.PI*merge);p[3]+=.23*Math.sin(Math.PI*merge);
      }else if(n===anim.moving){p[2]+=.58*Math.sin(Math.PI*t);p[5]-=.20*Math.sin(Math.PI*t)}
      pose(m,p);
    }
    if(raw===1){running=null;layout();refresh()}
  }
  buttons.forEach(b=>b.onclick=()=>perform(b.dataset.action));
  function pick(ray){
    if(running)return;
    const hit=ray.intersectObjects([...objects.values()],true)[0];if(!hit)return;
    const owner=hit.object.parent.userData.name;
    if(deck.includes(owner))perform('draw');
    else if(hand.includes(owner))inspect(owner);
  }
  return {group,begin,update,pick,resize(){if(!running&&objects.size)layout()}};
}
