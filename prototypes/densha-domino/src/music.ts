import type Phaser from 'phaser';
import { gameAudioAllowed, onPlatformState } from './platform';
import { player } from './playerData';

export interface MusicControls {
  sync: () => void;
  playGameplay: () => void;
}

/** A single player carries the user's audio permission from the title into play. */
export function startMusic(scene: Phaser.Scene, title: boolean): MusicControls | undefined {
  const audio = new Audio();
  const format = audio.canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3';
  const files = scene.cache.json.get('dd_manifest') as {path: string; hash?: string}[] | undefined;
  const gameplayTrack = files?.find(file => file.path === 'loose/gameplay-loop.' + format);
  if (!gameplayTrack) return;
  const titleTrack = files?.find(file => file.path === 'loose/title-loop.' + format) ?? gameplayTrack;
  audio.loop = true;
  audio.preload = 'none';
  audio.volume = .24;
  const sync = () => {
    if (player.sound.music && gameAudioAllowed()) {
      if (audio.paused) void audio.play().catch(() => {});
    } else audio.pause();
  };
  const cue = (track: {path: string; hash?: string}) => {
    const url = new URL('assets/' + track.path + (track.hash ? '?v=' + encodeURIComponent(track.hash) : ''), document.baseURI).href;
    if (audio.src !== url) audio.src = url;
    sync();
  };
  cue(title ? titleTrack : gameplayTrack);
  const unsubscribe = onPlatformState(sync);
  document.addEventListener('pointerdown', sync, true);
  document.addEventListener('pointerup', sync, true);
  document.addEventListener('keydown', sync, true);
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    unsubscribe();
    document.removeEventListener('pointerdown', sync, true);
    document.removeEventListener('pointerup', sync, true);
    document.removeEventListener('keydown', sync, true);
    audio.pause(); audio.removeAttribute('src'); audio.load();
  };
  // Also stop when the whole game is destroyed (rebuilt for a new screen shape).
  scene.events.once('shutdown', stop);
  scene.events.once('destroy', stop);
  return {
    sync,
    playGameplay: () => cue(gameplayTrack)
  };
}
