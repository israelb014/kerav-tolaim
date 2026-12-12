import Phaser from 'phaser';
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/700.css';
import '@fontsource/rubik/800.css';
import '@fontsource/rubik/900.css';
import { W, H } from './core/consts';
import { BootScene } from './scenes/Boot';
import { MenuScene } from './scenes/Menu';
import { SetupScene } from './scenes/Setup';
import { SettingsScene } from './scenes/Settings';
import { ChallengesScene } from './scenes/Challenges';
import { GameScene } from './scenes/Game';
import { HudScene } from './scenes/Hud';
import { BackdropScene } from './scenes/Backdrop';
import { VictoryScene } from './scenes/Victory';
import { platform, registerServiceWorker, checkForUpdate } from './core/platform';
import { unlockAudio } from './core/audio';
import { input } from './core/input';
import { showUpdateDialog } from './ui/update';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: W,
  height: H,
  backgroundColor: '#0d2236',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  render: { antialias: true, roundPixels: false, maxTextures: platform() === 'android' ? 8 : -1, powerPreference: 'high-performance' },
  input: { gamepad: false, activePointers: 4 },
  fps: { target: 60, smoothStep: true },
  disableContextMenu: true,
  scene: [BootScene, MenuScene, SetupScene, SettingsScene, ChallengesScene, BackdropScene, GameScene, HudScene, VictoryScene],
});
(window as any).__game = game;
// one input frame per game step: poll pads before the scenes update, clear edges after all of them
game.events.on(Phaser.Core.Events.PRE_STEP, () => input.pollPad());
game.events.on(Phaser.Core.Events.POST_STEP, () => input.endFrame());

const unlock = () => unlockAudio();
window.addEventListener('pointerdown', unlock, { capture: true });
window.addEventListener('keydown', unlock, { capture: true });

registerServiceWorker();
setTimeout(() => checkForUpdate(showUpdateDialog), 2500);

// Android: immersive fullscreen + keep the game paused in the background
if (platform() === 'android') {
  const app = window.Capacitor?.Plugins?.App;
  app?.addListener?.('pause', () => game.loop.sleep());
  app?.addListener?.('resume', () => game.loop.wake());
}
