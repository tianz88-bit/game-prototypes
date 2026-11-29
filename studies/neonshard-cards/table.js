// Table coordinates use the height of the inspection view as a unit.
// Cards retain identity when their deck order or hand arrangement changes.
export function createTable(THREE, names, createCard, camera, controls, inspect, motionAllowed) {
  const group=new THREE.Group(), deck=[...names], hand=[], objects=new Map();
  let fanned=false, running=null;
  const buttons=[...controls.querySelectorAll('[data-action]')];
  const status=controls.querySelector('output');
  const easeOut=t=>1-(1-t)**3;
  const progress=(time,start,length)=>Math.min(1,Math.max(0,(time-start)/length));
  const blend=(from,to,t)=>from.map((v,j)=>THREE.MathUtils.lerp(v,to[j],easeOut(t)));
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
    let moving=null, riffle=null, cut=0;
    if(action==='draw'){if(!deck.length)return;moving=deck.pop();hand.push(moving)}
    if(action==='fan'){if(!hand.length)hand.push(...deck.splice(0).reverse());fanned=!fanned}
    if(action==='stack'||action==='shuffle'){
      deck.splice(0,deck.length,...oldOrder);hand.length=0;fanned=false;
      if(action==='shuffle'){
        const left=oldOrder.slice(0,split), right=oldOrder.slice(split);
        const packets=Math.random()<.5?[left,right]:[right,left];
        riffle=[];
        for(let i=0;i<split;i++){
          for(const packet of packets)if(i<packet.length)riffle.push(packet[i]);
        }
        // Deck order runs bottom to top. Transfer the upper packet underneath once.
        cut=Math.floor(oldOrder.length/2);
        deck.splice(0,deck.length,...riffle.slice(cut),...riffle.slice(0,cut));
      }
    }
    const durations={draw:.28,fan:.34,stack:.32,shuffle:1.18};
    running={action,start,oldOrder,moving,riffle,cut,split,time:0,duration:durations[action]};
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
      let p;
      if(anim.action==='shuffle'){
        const time=raw*anim.duration, rank=anim.riffle.indexOf(n);
        const side=i<anim.split?-1:1, local=i<anim.split?i:i-anim.split;
        const unit=.022, rise=.005;
        const stackPose=rank=>[0,to[1]+(rank-deck.indexOf(n))*rise,rank*unit,0,Math.PI,-.07,scale];
        const packet=stackPose(local);
        packet[0]=side*scale*1.15;packet[5]+=side*.09;
        const merged=stackPose(rank);
        if(time<.19){
          p=blend(from,packet,progress(time,0,.19));
        }else if(time<.78){
          // Each card leaves its packet in the same alternating order used by the deck.
          const step=progress(time,.20+rank*.056,.13);
          p=blend(packet,merged,step);
          p[2]+=.16*Math.sin(Math.PI*step);
        }else{
          const top=rank>=anim.cut;
          const apart=progress(time,.78,.14);
          const swap=progress(time,.92,.09);
          const close=progress(time,1.01,.17);
          // Separate horizontally before swapping depth, then seat the two packets.
          const sideTravel=(top?1.7:-.65)*scale*easeOut(apart)*(1-easeOut(close));
          p=blend(merged,to,swap);
          p[0]+=sideTravel;
          p[1]+=(top?.18:-.05)*scale*easeOut(apart)*(1-easeOut(close));
          p[5]+=(top?.09:-.035)*easeOut(apart)*(1-easeOut(close));
        }
      }else{
        const stagger=anim.action==='draw'?0:.045*i/Math.max(1,anim.oldOrder.length-1);
        const t=progress(anim.time,stagger,anim.duration-(anim.action==='draw'?0:.045));
        p=blend(from,to,t);
        if(n===anim.moving){
          const lift=Math.sin(Math.PI*easeOut(t));
          p[2]+=.45*lift;p[5]-=.14*lift;
        }
      }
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
