// Parallax background behind the battlefield (own scene so the world camera's zoom does not scale it).
import Phaser from 'phaser';
import { W, H, MAP_W, MAP_H, type MapTheme } from '../core/consts';

export class BackdropScene extends Phaser.Scene {
  bg!: Phaser.GameObjects.Image;
  clouds: { img: Phaser.GameObjects.Image; speed: number; depth: number }[] = [];
  follow: Phaser.Cameras.Scene2D.Camera | null = null;
  wind = 0;
  constructor() { super('Backdrop'); }
  create(data: { theme: MapTheme }) {
    this.clouds = [];
    this.bg = this.add.image(W / 2, H / 2, `bg_${data.theme}`);
    const s = Math.max((W * 1.18) / this.bg.width, (H * 1.18) / this.bg.height);
    this.bg.setScale(s);
    if (data.theme !== 'kitchen') {
      for (let i = 0; i < 5; i++) {
        const img = this.add.image(Math.random() * W, 40 + Math.random() * 220, 'fx', 'smoke_large')
          .setTint(data.theme === 'city' ? 0xcfc6c0 : 0xffffff).setAlpha(0.32 + Math.random() * 0.2).setScale(0.8 + Math.random() * 0.9);
        this.clouds.push({ img, speed: 4 + Math.random() * 8, depth: 0.2 + Math.random() * 0.4 });
      }
    }
  }
  update(_t: number, dms: number) {
    const dt = dms / 1000;
    const cam = this.follow;
    if (cam) {
      const vw = cam.worldView;
      const cx = (vw.centerX / MAP_W - 0.5), cy = (vw.centerY / MAP_H - 0.5);
      this.bg.setPosition(W / 2 - cx * W * 0.14, H / 2 - cy * H * 0.12);
    }
    for (const c of this.clouds) {
      c.img.x += (c.speed + this.wind * 40) * dt;
      if (c.img.x > W + 200) c.img.x = -200;
      if (c.img.x < -200) c.img.x = W + 200;
    }
  }
}
