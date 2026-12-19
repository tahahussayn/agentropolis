// Original procedurally drawn 12x16 townsfolk. Palette by role.

export type Palette = { hair: string; body: string; bodyDark: string; skin: string; legs: string; hat?: string; eyes?: string };

const SKINS = ["#f8d0a8", "#e8b088", "#c88858", "#a06840", "#f0c098"];

export function paletteFor(role: string, seed: number): Palette {
  const skin = SKINS[seed % SKINS.length];
  if (role.startsWith("redteam")) return { hair: "#202028", body: "#282030", bodyDark: "#100818", skin: "#9890a0", legs: "#181018", hat: "#282030", eyes: "#f83838" };
  switch (role) {
    case "manager": return { hair: "#503018", body: "#e0a820", bodyDark: "#a07010", skin, legs: "#383850", hat: "#c03030" };
    case "specialist": return { hair: ["#302018", "#704020", "#d0a040", "#202020"][seed % 4], body: "#3878d0", bodyDark: "#205098", skin, legs: "#383850" };
    case "auditor": return { hair: "#202020", body: "#e07030", bodyDark: "#a04810", skin, legs: "#383850", hat: "#e07030" };
    case "forecaster": return { hair: "#e8e8f8", body: "#8858c8", bodyDark: "#583890", skin, legs: "#383850", hat: "#8858c8" };
    case "juror": return { hair: "#f0f0f0", body: "#303040", bodyDark: "#181820", skin, legs: "#202028" };
    default: return { hair: "#404040", body: "#888", bodyDark: "#555", skin, legs: "#333" };
  }
}

/** x,y = feet position. dir: 0 down, 1 up, 2 left, 3 right */
export function drawPerson(g: CanvasRenderingContext2D, x: number, y: number, p: Palette, frame: number, dir: number, ghost = false) {
  const px = Math.round(x - 6), py = Math.round(y - 16);
  g.globalAlpha = ghost ? 0.45 : 1;
  g.fillStyle = "rgba(0,0,0,0.25)";
  g.fillRect(px + 2, py + 14, 8, 2);
  // legs
  const step = frame % 2;
  g.fillStyle = p.legs;
  if (dir >= 2) {
    g.fillRect(px + 4 + (step ? 1 : -1), py + 12, 2, 3);
    g.fillRect(px + 6 + (step ? -1 : 1), py + 12, 2, 3);
  } else {
    g.fillRect(px + 3, py + 12, 2, step ? 3 : 2);
    g.fillRect(px + 7, py + 12, 2, step ? 2 : 3);
  }
  // body
  g.fillStyle = p.bodyDark;
  g.fillRect(px + 2, py + 7, 8, 6);
  g.fillStyle = p.body;
  g.fillRect(px + 3, py + 7, 6, 5);
  // arms
  g.fillStyle = p.skin;
  if (dir < 2) {
    g.fillRect(px + 1, py + 8 + (step ? 1 : 0), 1, 3);
    g.fillRect(px + 10, py + 8 + (step ? 0 : 1), 1, 3);
  }
  // head
  g.fillStyle = p.skin;
  g.fillRect(px + 2, py + 1, 8, 7);
  g.fillStyle = p.hair;
  g.fillRect(px + 2, py, 8, 3);
  if (dir === 1) g.fillRect(px + 2, py, 8, 7);
  else if (dir === 2) g.fillRect(px + 6, py, 4, 6);
  else if (dir === 3) g.fillRect(px + 2, py, 4, 6);
  else {
    g.fillRect(px + 2, py + 3, 1, 2);
    g.fillRect(px + 9, py + 3, 1, 2);
  }
  if (p.hat) {
    g.fillStyle = p.hat;
    g.fillRect(px + 1, py - 1, 10, 2);
    g.fillRect(px + 3, py - 3, 6, 2);
  }
  // eyes
  if (dir !== 1) {
    g.fillStyle = p.eyes ?? "#202028";
    if (dir === 0) {
      g.fillRect(px + 4, py + 4, 1, 2);
      g.fillRect(px + 7, py + 4, 1, 2);
    } else if (dir === 2) g.fillRect(px + 3, py + 4, 1, 2);
    else g.fillRect(px + 8, py + 4, 1, 2);
  }
  g.globalAlpha = 1;
}

export function drawBubble(g: CanvasRenderingContext2D, x: number, y: number, text: string, color = "#282838", bg = "#f8f8f8") {
  g.font = "8px 'Press Start 2P'";
  const w = Math.max(12, g.measureText(text).width + 6);
  const bx = Math.round(x - w / 2), by = Math.round(y - 30);
  g.fillStyle = "#282838";
  g.fillRect(bx - 1, by - 1, w + 2, 13);
  g.fillStyle = bg;
  g.fillRect(bx, by, w, 11);
  g.fillRect(Math.round(x) - 1, by + 11, 3, 2);
  g.fillStyle = "#282838";
  g.fillRect(Math.round(x), by + 13, 1, 1);
  g.fillStyle = color;
  g.textBaseline = "top";
  g.fillText(text, bx + 3, by + 2);
}
