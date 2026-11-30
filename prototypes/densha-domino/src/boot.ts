import { initializePlatform, language } from './platform';

async function start(): Promise<void> {
  await initializePlatform();
  document.documentElement.lang = language;
  const { loadPlayerData } = await import('./playerData');
  await loadPlayerData();
  await import('./main');
}

void start().catch(error => {
  console.error('Kaiten Express startup failed', error);
  const status = document.getElementById('startup')!;
  status.textContent = 'Kaiten Express could not start. ';
  const button = document.createElement('button');
  button.textContent = 'Retry';
  button.addEventListener('click', () => location.reload());
  status.append(button);
});
