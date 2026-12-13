import myuse from './art/myuse-stage.webp?url'
import {marks,slip} from './slip.js'
import gemma from './art/gemma-stage.webp?url'
import ginni from './art/ginni-stage.webp?url'
import seeker from './art/seeker-stage.webp?url'
import {lyrics} from './express.js'

import tee from './art/tee-stage.webp?url'
import claudia from './art/claudia-stage.webp?url'
import {ending} from './tomorrow.js'
export const sheets={M:myuse,P:tee,C:claudia,G:gemma,I:ginni,S:seeker}
// Bounds in atlas pixels, focal point, neck, waist, gesture pivot.
// Ginni's outstretched hand extends beyond the middle of her sheet.
export const poses={
  M1:[0,768,336,293,382,394,777,279,691],
  M2:[768,1536,1176,247,1184,384,788,1094,543],
  P1:[0,694,288,186,362,303,731,380,690],
  P2:[694,1536,1217,165,1236,296,685,1010,300],
  C1:[0,768,332,165,396,270,644,204,607],
  C2:[768,1536,1115,148,1168,264,680,1308,543],
  G1:[0,768,514,258,503,367,694,603,423],
  G2:[768,1536,1124,225,1128,335,695,1295,335],
  I1:[0,669,351,231,342,329,686,315,539],
  I2:[669,1536,1185,232,1187,343,677,1060,418],
  S1:[0,768,372,202,395,312,705,569,384],
  S2:[768,1536,1169,248,1163,353,723,1402,523]
}

// 0 is the full-body mark, 1 the response, 2 the rally. Cuts land on
// phrase starts. Each panel keeps its own mark until its next cue.
const cues={M:marks,
  P:[[13.12,1],[30.5,2],[61,0],[69.32,2],[88,1],[94.3,2],[106.76,0],[113.26,2],
     [125.5,1],[133.8,0],[146.1,1],[161.48,0],[169.94,2],[182.27,1],[188.34,2],
     [193.6,0],[206.28,2],[219.16,1]],
  C:[[37.74,1],[50,0],[56.36,2],[61,1],[82.4,2],[88,0],[94.3,1],[100.49,2],
     [113.26,1],[119.85,2],[133.8,0],[152.5,1],[166.53,2],[174.9,1],[182.27,2],
     [188.34,0],[199.9,1],[206.28,2],[219.16,1],[236.6,2]],
  G:[[10.45,1],[11.8,2],[18.76,0],[26.45,1],[29.93,0],[37.08,1],[42.48,0],
     [45.84,2],[50.12,0],[53.94,1],[57.87,0],[59.77,2],[63.6,1],[67.02,0],
     [79.95,2],[99.72,1],[115.92,0],[119.41,2],[123.79,1],[127.47,0],[133.28,2],
     [137.12,0],[140.69,2],[159.46,1],[161.36,0],[166.59,2]],
  I:[[15.28,2],[33.68,1],[38.6,0],[40.45,1],[44.08,2],[50.12,0],[57.87,2],
     [63.6,1],[67.02,2],[83.44,0],[85.88,1],[92.79,0],[96.44,2],[101.31,1],
     [115.92,2],[119.41,0],[123.79,2],[131.39,0],[137.12,1],[140.69,2],[161.36,0]],
  S:[[5.82,1],[44.08,2],[45.84,0],[53.94,1],[57.87,2],[67.02,0],[76.34,1],
     [102.28,0],[107.06,1],[110.53,2],[117.65,0],[119.41,1],[123.79,2],
     [127.47,1],[131.39,2],[137.12,0],[140.69,1],[153.12,0],[157.04,2],[161.36,1]]
}
export function markAt(key,t){
  const cue=cues[key].findLast(([at])=>at<=t)
  return cue?.[1]?key+cue[1]:key
}

// Anticipation and follow-through over the first beat of a lyric.
// The motion is sampled from song time, so seeking also restores the pose.
export function gesture(mark,t,n,drive,phase,spine,neck,arm){
  if(mark[0]==='M'){
    const reach=mark==='M2'
    // Ease into the lyric without snapping back at short cue boundaries.
    const start=slip[n][0],duration=Math.min(1.6,slip[n][5]-start,(slip[n+1]?.[0]??Infinity)-start)
    const progress=duration>0?Math.max(0,Math.min(1,(t-start)/duration)):0
    const attack=Math.sin(Math.PI*progress)**2*drive
    spine.rotation.z*=.53
    neck.rotation.z=drive*.028*Math.sin(phase*.25)+(reach?-.038:.045)*attack
    if(reach){
      arm.position.y+=.038*attack
      arm.rotation.z=-.11*attack+.032*drive*Math.sin(phase*.25)
    }
    return
  }
  if('PC'.includes(mark[0])){
    const breath=Math.sin(Math.min(Math.PI,(t-ending[n][0])*1.85))*drive
    neck.rotation.z+=breath*(mark==='P2'?-.12:.092)
    spine.rotation.z+=breath*(mark==='C2'?-.065:.03)
    if(mark==='C2')arm.rotation.z+=.15*breath
    if(mark==='P2')neck.rotation.z*=.52
    return
  }
  const elapsed=t-lyrics[n][0]
  const attack=Math.sin(Math.min(Math.PI,elapsed*6.6))
  const slow=Math.sin(phase*.5-.55)
  const pulse=Math.cos(2*phase-.58)
  switch(mark){
    case 'G1': // lean toward the audience with the cupped hand
      spine.rotation.z-=drive*(.08*attack+.038*slow)
      neck.rotation.z+=drive*(.13*attack-.05*slow)
      break
    case 'G2': // overhead fist pump
      arm.position.y+=drive*(.044*attack-.028*pulse)
      arm.rotation.z=drive*(.14*slow+.095*attack)
      neck.rotation.z+=.065*drive*slow
      break
    case 'I1': // folded arms stay locked together during a skeptical head cock
      spine.rotation.z*=.48
      neck.rotation.z-=drive*(.135*attack+.055*slow)
      break
    case 'I2': // offer a hand, then draw it back
      arm.position.x-=drive*(.034*attack+.011*slow)
      arm.rotation.z=drive*(-.08*attack+.09*slow)
      spine.rotation.y+=drive*.12*attack
      break
    case 'S1': // headphones, hands and head travel together
      neck.rotation.z*=.67
      spine.rotation.z+=.075*slow*drive
      neck.position.y-=.016*drive*attack
      break
    case 'S2': // count time with the raised finger
      arm.rotation.z=drive*(.16*Math.sin(phase)+.06*attack)
      arm.position.y-=drive*.018*pulse
      neck.rotation.z+=drive*.06*pulse
      break
  }
}
