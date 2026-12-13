/// <reference types="vite/client" />
import body from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-600-normal.woff2?url';
import heavy from '@fontsource/barlow-semi-condensed/files/barlow-semi-condensed-latin-800-normal.woff2?url';
import display from '@fontsource/tomorrow/files/tomorrow-latin-800-italic.woff2?url';
import barlowLicense from '@fontsource/barlow-semi-condensed/LICENSE?raw';
import tomorrowLicense from '@fontsource/tomorrow/LICENSE?raw';

// Keep OFL notices with the bundled WOFF2s in the itch build.
export function loadType(){
  const notices=document.createElement('script');
  notices.type='text/plain';
  notices.id='font-licenses';
  notices.textContent=[barlowLicense,tomorrowLicense].join('\n');
  document.head.appendChild(notices);
  if(!document.fonts || typeof FontFace==='undefined')return Promise.resolve();
  const faces=[['DeckText',body,'400'],['DeckText',heavy,'700'],['DeckTitle',display,'400']];
  return Promise.allSettled(faces.map(async ([family,url,weight])=>{
    const face=await new FontFace(family,'url('+url+')',{weight}).load();
    document.fonts.add(face);
  }));
}
