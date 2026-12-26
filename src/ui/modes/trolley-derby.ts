import * as THREE from 'three';
import type { ModeEntry, ModeShow, ShowContext } from '../../game/registry';
import { SHOP } from '../../maps/supermarket';
import { trolleyDerby } from '../../modes/trolleyDerby';
import { News, RULES, basketOf, derby } from '../../modes/trolleyDerby/rules';
import { LOOKS } from '../../render/looks';
import { canvasTexture, compact } from '../../render/materials';
import { checkoutBanner } from '../../render/rooms/supermarket';
import { TICK_RATE } from '../../sim/tuning';
import type { World } from '../../sim/world';
import './trolley-derby.css';

function newsText(news: number, name: string): string {
  switch (news) {
    case News.Go:
      return 'Push off the wall!';
    case News.CleanUp:
      return 'Clean-up in aisle 2';
    case News.Freezers:
      return 'The freezers are loose!';
    case News.Polisher:
      return 'Runaway floor polisher!';
    case News.Restock:
      return 'Free groceries by the checkout!';
    case News.Sock:
      return `${name} gets the grippy sock`;
    case News.Finish:
      return `${name} is through the checkout!`;
    case News.TooFew:
      return `${name} needs ${RULES.needItems} items`;
    default:
      return '';
  }
}

/** A yellow arrow on the floor, showing which way the race goes. */
function arrow(x: number, y: number, angle: number): THREE.Mesh {
  const s = new THREE.Shape();
  for (const [px, py] of [[-0.6, 0.45], [-0.1, 0.45], [0.45, 0], [-0.1, -0.45], [-0.6, -0.45], [-0.05, 0]]) s.lineTo(px, py);
  const m = new THREE.Mesh(
    new THREE.ShapeGeometry(s),
    new THREE.MeshBasicMaterial({ color: 0xff2f6d, transparent: true, opacity: 0.32, depthWrite: false }),
  );
  m.rotation.set(-Math.PI / 2, 0, -angle);
  m.position.set(x, 0.006, y);
  m.renderOrder = -1;
  return m;
}

/** How many groceries someone has, over their head. It turns red when there are too few to finish. */
class Badge {
  readonly sprite: THREE.Sprite;
  private readonly canvas: HTMLCanvasElement;
  private readonly texture: THREE.CanvasTexture;
  private shown = -1;

  constructor(private readonly colour: string) {
    this.texture = canvasTexture(160, 96, () => {});
    this.canvas = this.texture.image as HTMLCanvasElement;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, depthTest: false, toneMapped: false }));
    this.sprite.scale.set(0.7, 0.42, 1);
    this.sprite.renderOrder = 20;
  }

  show(items: number): void {
    if (items === this.shown) return;
    this.shown = items;
    const c = this.canvas.getContext('2d')!;
    c.clearRect(0, 0, 160, 96);
    c.beginPath();
    c.roundRect(6, 6, 148, 80, 26);
    c.fillStyle = items < RULES.needItems ? '#d9134f' : '#fff';
    c.fill();
    c.lineWidth = 9;
    c.strokeStyle = '#17121f';
    c.stroke();
    c.beginPath();
    c.arc(46, 46, 17, 0, Math.PI * 2);
    c.fillStyle = this.colour;
    c.fill();
    c.lineWidth = 6;
    c.stroke();
    c.fillStyle = items < RULES.needItems ? '#fff' : '#17121f';
    c.font = "52px 'Bowlby One', Impact, sans-serif";
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(String(items), 103, 50);
    this.texture.needsUpdate = true;
  }

  redraw(): void {
    const items = this.shown;
    this.shown = -1;
    if (items >= 0) this.show(items);
  }

  dispose(): void {
    this.texture.dispose();
    this.sprite.material.dispose();
  }
}

function show({ view, root, looks }: ShowContext): ModeShow {
  const togo = document.createElement('div');
  togo.className = 'card derby-togo';
  const news = document.createElement('div');
  news.className = 'card derby-news away';
  news.setAttribute('role', 'status');
  root.append(togo, news);

  const extras = new THREE.Group();
  const front = (SHOP.frontShelf + SHOP.depth) / 2;
  const middle = (SHOP.backShelf + SHOP.frontShelf) / 2;
  const back = (1 + SHOP.backShelf) / 2;
  for (const x of [5, 8.5, 12]) extras.add(arrow(x, front, 0));
  for (const x of [6, 10, 14]) extras.add(arrow(x, middle, Math.PI), arrow(x, back, Math.PI));
  extras.add(arrow(19.8, 9.2, -Math.PI / 2), arrow(2.2, 9.2, Math.PI / 2));
  const banner = checkoutBanner(SHOP.depth - SHOP.frontShelf - 0.35);
  banner.position.set(SHOP.gate, 0, front + 0.17);
  extras.add(compact(banner));
  view.stage.scene.add(extras);

  const look = (i: number) => LOOKS[(looks[i] ?? i) % LOOKS.length];
  const badges: Badge[] = [];
  // Numbers drawn before the lettering has loaded would keep the wrong one.
  void document.fonts.load("52px 'Bowlby One'").then(() => badges.forEach((b) => b.redraw()));

  return {
    draw(w: World) {
      const d = derby(w);
      const racing = d.toGo.filter((_, i) => !d.done[i]);
      const text = racing.length ? `${Math.ceil(Math.min(...racing))} m to go` : 'All home';
      if (togo.textContent !== text) togo.textContent = text;

      const fresh = d.clock - d.newsAt < RULES.newsSeconds * TICK_RATE;
      news.classList.toggle('away', !fresh);
      if (fresh) {
        const line = newsText(d.news, d.newsWho >= 0 ? look(d.newsWho).name : '');
        if (news.textContent !== line) news.textContent = line;
      }

      w.players.forEach((p, i) => {
        if (!badges[i]) {
          badges[i] = new Badge(look(i).colour);
          extras.add(badges[i].sprite);
        }
        const b = w.bodies[p.body];
        badges[i].sprite.visible = b.alive && !d.done[i];
        badges[i].sprite.position.set(b.x, b.z + 1.75, b.y);
        badges[i].show(basketOf(w, i));
      });
    },
    dispose() {
      for (const b of badges) b?.dispose();
      extras.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      extras.removeFromParent();
      togo.remove();
      news.remove();
    },
  };
}

export default { mode: trolleyDerby, show } satisfies ModeEntry;
