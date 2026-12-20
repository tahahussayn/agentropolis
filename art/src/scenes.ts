// Draws the repo artwork with the game's own map and sprite code, so art and app never drift apart.
import "../../web/node_modules/@fontsource/press-start-2p/latin-400.css";
import { drawStatic, H, W } from "../../web/src/city/map";
import { drawBubble, drawPerson, lookFor } from "../../web/src/city/sprites";

const PX = "'Press Start 2P'";
const INK = "#1c1c2c", PAPER = "#f8f0d8", YELLOW = "#f8d030", BG = "#1b2030";
const ROLES: [string, string, string][] = [
  ["manager", "MANAGER", "splits up jobs"],
  ["specialist", "SPECIALIST", "does the work"],
  ["auditor", "AUDITOR", "challenges it"],
  ["forecaster", "FORECASTER", "bets on it"],
  ["juror", "JUROR", "judges it"],
  ["redteam", "RED TEAM", "tries to cheat"],
];

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  return { c, g };
}

function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, shadow = 0) {
  g.font = `${size}px ${PX}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  if (shadow) {
    g.fillStyle = INK;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [1, 1], [-1, 1], [1, -1], [-1, -1], [0, 2]])
      g.fillText(s, x + dx * shadow, y + dy * shadow);
  }
  g.fillStyle = color;
  g.fillText(s, x, y);
  g.textAlign = "left";
}

/** The whole town at 1x, with a fixed cast standing in their districts. */
function town(people = true) {
  const { c, g } = canvas(W, H);
  drawStatic(g, 4000, true);
  if (!people) return c;
  const cast: [string, number, number, number, number, string?][] = [
    ["specialist", 3, 70, 168, 0, "?"], ["specialist", 12, 110, 170, 3], ["redteam", 4, 170, 166, 2, "?"],
    ["manager", 9, 205, 172, 2], ["specialist", 21, 560, 166, 0], ["specialist", 30, 640, 170, 3],
    ["manager", 2, 350, 140, 3], ["forecaster", 6, 80, 402, 0, "%"], ["forecaster", 15, 130, 410, 3],
    ["forecaster", 22, 185, 402, 0], ["juror", 1, 570, 404, 0], ["juror", 8, 605, 408, 0],
    ["juror", 17, 640, 404, 0], ["auditor", 5, 690, 406, 2, "!"], ["auditor", 13, 300, 235, 3],
    ["specialist", 40, 455, 250, 2], ["redteam", 11, 385, 408, 0],
  ];
  for (const [role, seed, x, y, dir, say] of cast.sort((a, b) => a[2] - b[2])) {
    drawPerson(g, x, y, lookFor(role, seed), 0, dir);
    if (say) drawBubble(g, x, y, say);
  }
  return c;
}

/** Town crop, darkened, with the title and the six roles in front. */
function hero(w: number, h: number, crop: number, titleY: number, title: number) {
  const { c, g } = canvas(w, h);
  const sw = w / 2, sh = h / 2;
  g.drawImage(town(false), (W - sw) / 2, crop, sw, sh, 0, 0, w, h);
  g.fillStyle = "rgba(20,24,44,0.62)";
  g.fillRect(0, 0, w, h);
  text(g, "AGENTROPOLIS", w / 2, titleY, title, YELLOW, 4);
  text(g, "A city where only bots work.", w / 2, titleY + title * 1.15, 20, PAPER, 2);
  text(g, "Every number is on-chain.", w / 2, titleY + title * 1.15 + 34, 20, PAPER, 2);
  ROLES.forEach(([role], i) => drawPerson(g, w / 2 + (i - 2.5) * 128, h - 34, lookFor(role, i * 7 + 3), 0, 0, { scale: 5 }));
  return c;
}

function castSheet() {
  const { c, g } = canvas(1280, 330);
  g.fillStyle = BG;
  g.fillRect(0, 0, 1280, 330);
  ROLES.forEach(([role, name, job], i) => {
    const x = 20 + i * 208;
    g.fillStyle = "#a8b8e0";
    g.fillRect(x, 20, 200, 290);
    g.fillStyle = PAPER;
    g.fillRect(x + 4, 24, 192, 282);
    drawPerson(g, x + 100, 220, lookFor(role, i * 7 + 3), 0, 0, { scale: 7 });
    text(g, name, x + 100, 250, 16, "#283050");
    text(g, job, x + 100, 280, 11, "#4a5888");
  });
  return c;
}

function cityMap() {
  const { c, g } = canvas(W * 2, H * 2);
  g.drawImage(town(), 0, 0, W * 2, H * 2);
  return c;
}

const scenes: Record<string, () => HTMLCanvasElement> = {
  banner: () => hero(1280, 420, 110, 90, 72),
  "social-preview": () => hero(1280, 640, 60, 190, 80),
  cast: castSheet,
  city: cityMap,
};

Math.random = () => 0.5; // no chimney randomness: identical output on every run
document.fonts.load(`16px ${PX}`).then(() => {
  const c = scenes[SCENE]();
  c.style.display = "block";
  document.body.style.margin = "0";
  document.body.append(c);
});
declare const SCENE: string;
