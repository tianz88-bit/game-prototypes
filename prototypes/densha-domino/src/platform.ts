import type {} from '@playgama/bridge/global';

export const isPlaygamaBuild = import.meta.env.VITE_KAITEN_PLAYGAMA === '1';
export const qaToolsEnabled = !isPlaygamaBuild || import.meta.env.VITE_KAITEN_QA === '1';
type Bridge = typeof window.bridge;
let bridge: Bridge | undefined;
let platformPaused = false;
let platformAudio = true;
let adInProgress = false;
let ready = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());

export let language = 'en';
export let touchDevice = false;

export async function initializePlatform(): Promise<void> {
  touchDevice = matchMedia('(pointer: coarse)').matches;
  document.addEventListener('visibilitychange', notify);
  if (!isPlaygamaBuild) return;
  document.addEventListener('contextmenu', event => event.preventDefault());
  const sdk = window.bridge;
  if (!sdk) throw new Error('Playgama Bridge did not load');
  await sdk.initialize();
  sdk.engine = 'phaser';
  bridge = sdk;
  // The current game ships one complete localization.
  const requestedLanguage = sdk.platform.language.toLowerCase().split('-')[0];
  language = ['en'].includes(requestedLanguage) ? requestedLanguage : 'en';
  touchDevice = sdk.device.type === 'mobile' || sdk.device.type === 'tablet';
  platformPaused = sdk.platform.isPaused;
  platformAudio = sdk.platform.isAudioEnabled;
  sdk.platform.on(sdk.EVENT_NAME.PAUSE_STATE_CHANGED, (paused: boolean) => { platformPaused = paused; notify(); });
  sdk.platform.on(sdk.EVENT_NAME.AUDIO_STATE_CHANGED, (enabled: boolean) => { platformAudio = enabled; notify(); });
}

export const getBridge = () => bridge;
export const gamePaused = () => platformPaused || document.hidden || adInProgress;
export const gameAudioAllowed = () => platformAudio && !gamePaused();
export const canReward = () => !!bridge?.advertisement.isRewardedSupported;

export function onPlatformState(listener: () => void): () => void {
  listeners.add(listener);
  listener();
  return () => { listeners.delete(listener); };
}

export function gameReady(): void {
  if (ready) return;
  ready = true;
  void bridge?.platform.sendMessage('game_ready').catch(() => {});
}

export function reportLevel(message: 'level_started' | 'level_completed' | 'level_failed', level: number): void {
  void bridge?.platform.sendMessage(message, { level: String(level) }).catch(() => {});
}

type AdResult = 'completed' | 'cancelled' | 'unavailable';

export function showAd(kind: 'rewarded' | 'interstitial', placement: string): Promise<AdResult> {
  const sdk = bridge;
  if (!sdk || gamePaused()) return Promise.resolve('unavailable');
  const ads = sdk.advertisement;
  const rewarded = kind === 'rewarded';
  if (!(rewarded ? ads.isRewardedSupported : ads.isInterstitialSupported)) return Promise.resolve('unavailable');
  const event = rewarded ? sdk.EVENT_NAME.REWARDED_STATE_CHANGED : sdk.EVENT_NAME.INTERSTITIAL_STATE_CHANGED;
  // Subscribe before requesting. Bridge can emit loading and failed synchronously when it skips an ad.
  return new Promise(resolve => {
    let accepted = false;
    let earned = false;
    let finished = false;
    function finish(result: AdResult): void {
      if (finished) return;
      finished = true;
      ads.off(event, onState);
      adInProgress = false;
      notify();
      resolve(result);
    }
    function onState(state: string): void {
      if (state === 'loading' || state === 'opened') {
        accepted = true;
        adInProgress = true;
        notify();
      }
      if (state === 'rewarded') earned = true;
      if (state === 'failed') finish(earned ? 'completed' : 'unavailable');
      if (state === 'closed') finish(!rewarded || earned ? 'completed' : 'cancelled');
    }
    ads.on(event, onState);
    try {
      if (rewarded) ads.showRewarded(placement);
      else ads.showInterstitial(placement);
    } catch {
      finish('unavailable');
    }
    if (!accepted) finish('unavailable');
  });
}
