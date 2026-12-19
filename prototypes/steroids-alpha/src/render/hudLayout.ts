/** Shared screen-space HUD geometry; independent of world projection and input. */
export function flightHeader(w:number,touch:boolean){
 const compact=touch||w<700,gap=8,right=w-12,warpW=compact?90:124,shopW=compact?88:148,boardW=compact?58:148,menuW=compact?58:130,chatW=compact?52:100,y=w<520?66:30;
 // The menu button takes the old shop slot (owner, 17 December 2026: the menu opens during play).
 return{tight:w<700,warp:{x:right-warpW/2,y,w:warpW,h:36},shop:{x:right-warpW-gap-boardW-gap-shopW/2,y,w:shopW,h:36},menu:{x:right-warpW-gap-boardW-gap-menuW/2,y,w:menuW,h:36},
  // Quick chat (owner, 18 December 2026) sits left of the menu button.
  chat:{x:right-warpW-gap-boardW-gap-menuW-gap-chatW/2,y,w:chatW,h:36},board:{x:right-warpW-gap-boardW/2,y,w:boardW,h:36},drawer:{x:w-12-Math.min(330,w-24),y:y+46,w:Math.min(330,w-24)}};
}
export function objectiveBox(w:number,touch:boolean,open:'shop'|'board'|null){
 const drawer=flightHeader(w,touch).drawer,leftShop=Math.min(330,w*.5-32);
 const pw=touch&&open==='shop'?Math.min(380,w-leftShop-36):open?Math.max(120,Math.min(380,drawer.x-24)):Math.min(380,w-24);
 return{x:touch&&open==='shop'?w-12-pw/2:open?12+pw/2:w/2,y:w<520?90:54,w:pw,compact:touch||w<1000};
}
export function combatNotice(w:number,h:number,touch:boolean,anchor:{x:number;y:number;radius:number},safeRight=w-12){
 const above=anchor.y-anchor.radius-17,below=above<108;
 const right=touch?safeRight:w-12;
 return{x:below?Math.min(anchor.x,right-90):anchor.x,y:below?Math.min(h-42,anchor.y+anchor.radius+20):above};
}
export function flightControls(w:number,h:number,m:number,dr:number,fr:number){
 const short=h<400,column=w<600&&h>=500;
 const right=w-(short?Math.min(m+dr,56):m+dr),base=h-(short?Math.min(m+Math.max(dr,fr),55):m+Math.max(dr,fr));
 const gap=short?88:w<600?88:104,step=short?Math.min(87,Math.max(82,(base-93)/2)):90;
 const at=(x:number,y:number,r:number,hit:number)=>({x,y,r,hw:r*hit,hh:r*hit});
 return{fire:at(column?right:right-gap,base,fr*.74,1.2),dash:at(right,column?base-90:base,dr*.74,1.3),missile:at(column?right:right-gap,column?base-180:base-step,30,1.25),mine:at(right,column?base-270:base-2*step,30,1.25),
  // Max speed (owner, 21 November 2026): held, right beside Dash.
  boost:at(column?right-gap:right,base-step,32,1.25)};
}

/**
 * Level cards (owner, 19 December 2026: "make them occupy 75% height from the top so they are closer to
 * the ship and further from the bottom ... for mobile, the 3 buttons appear above the right hand side
 * controls, near the 50% screen height"). PC: one row centred, its middle at 75% of the screen height.
 * Touch: one row right-aligned over the right-hand controls, its middle at half height unless the
 * controls reach higher, then just above them (never under the header buttons). controls: the
 * right-hand pads on screen. top is the tray's top edge, for anything that must sit above it.
 */
export function levelStrip(w: number, h: number, touch: boolean, controls: readonly { x: number; y: number; hw: number; hh: number }[] = []) {
 const cardHeight = touch ? 52 : 60, gap = 8, header = 23;
 if (!touch) {
  const width = Math.min(552, w - 24), y = Math.round(h * .75 - cardHeight / 2);
  return { x: (w - width) / 2, y, top: y - header, width, cardWidth: (width - gap * 2) / 3, cardHeight, gap };
 }
 const right = controls.filter(c => c.x > w / 2);
 const padTop = Math.min(h, ...right.map(c => c.y - c.hh)), edge = Math.min(w - 12, Math.max(0, ...right.map(c => c.x + c.hw)) || w - 12);
 const width = Math.min(330, w * .46, edge - 12);
 const floor = flightHeader(w, true).warp.y + 34, lowest = Math.min(h / 2 + cardHeight / 2, padTop - 12);
 if (lowest - cardHeight >= floor) return { x: edge - width, y: lowest - cardHeight, top: lowest - cardHeight - header, width, cardWidth: (width - gap * 2) / 3, cardHeight, gap };
 // No room above the pads (short screens with every weapon): at half height, just left of the pads beside it.
 const y = Math.max(floor, Math.round(h / 2 - cardHeight / 2));
 const clear = Math.min(edge, ...right.filter(c => c.y + c.hh > y - 11 && c.y - c.hh < y + cardHeight + 5).map(c => c.x - c.hw - 10));
 const w2 = Math.max(150, Math.min(width, clear - 12));
 return { x: clear - w2, y, top: y - header, width: w2, cardWidth: (w2 - gap * 2) / 3, cardHeight, gap };
}

/** Bottom hints and banners sit above the level-card row while it shows (rowTop), else at the screen bottom. */
export function hintBox(w:number,h:number,touch:boolean,rowTop:number|null=null){
 const pw=touch?Math.min(300,w*.42):Math.min(440,w-40);
 return{x:touch&&rowTop===null?12+pw/2:w/2,w:pw,bottom:rowTop===null?h-12:rowTop-8};
}
