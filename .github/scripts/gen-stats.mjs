#!/usr/bin/env node
// Generates a catppuccin-mocha stats card (dist/stats.svg) straight from the
// GitHub API. No vercel, no third-party services — declarative or it didn't happen.
//
// Uses node:https (not fetch) so it runs on any node version the runners ship.

import { request } from "node:https";

const OWNER = process.env.GITHUB_REPOSITORY_OWNER || "rebizzz";

const get = (path, authed) =>
  new Promise((resolve, reject) => {
    const headers = {
      "User-Agent": "rebizzz-profile-stats",
      Accept: "application/vnd.github+json",
    };
    if (authed && process.env.GH_TOKEN) headers.Authorization = `Bearer ${process.env.GH_TOKEN}`;

    const req = request(`https://api.github.com${path}`, { headers }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            resolve(JSON.parse(body));
          } catch (err) {
            reject(new Error(`bad JSON from ${path}: ${err.message}`));
          }
        } else {
          reject(new Error(`GET ${path} → ${res.statusCode} ${body.slice(0, 200)}`));
        }
      });
    });
    req.setTimeout(20000, () => req.destroy(new Error(`timeout on ${path}`)));
    req.on("error", reject);
    req.end();
  });

// the workflow token is scoped to contents:write and may refuse user-endpoint
// reads; fall back to unauthenticated (we only make a handful of calls)
const gh = async (path) => {
  try {
    return await get(path, true);
  } catch (err) {
    console.error(`authed request failed: ${err.message}; retrying unauthenticated`);
    return get(path, false);
  }
};

console.error(`node ${process.version} · owner ${OWNER}`);

const user = await gh(`/users/${OWNER}`);

// collect all public repos (paginated, capped at 10 pages = 1000 repos)
const repos = [];
for (let page = 1; page <= 10; page++) {
  const batch = await gh(`/users/${OWNER}/repos?per_page=100&page=${page}`);
  repos.push(...batch);
  if (batch.length < 100) break;
}

const stars = repos.reduce((acc, r) => acc + r.stargazers_count, 0);
const forks = repos.reduce((acc, r) => acc + r.forks_count, 0);

const fmt = (n) => n.toLocaleString("en-US");
const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// catppuccin mocha
const C = {
  bg: "#1e1e2e",
  card: "#181825",
  border: "#313244",
  subtext: "#a6adc8",
  mauve: "#cba6f7",
  blue: "#89b4fa",
  pink: "#f5c2e7",
  peach: "#fab387",
};

const cells = [
  { label: "public repos", value: fmt(user.public_repos), color: C.blue },
  { label: "stars earned", value: fmt(stars), color: C.peach },
  { label: "forks earned", value: fmt(forks), color: C.pink },
  { label: "followers", value: fmt(user.followers), color: C.mauve },
];

const W = 495;
const H = 195;
const margin = 30;
const gap = 30;
const cellW = (W - margin * 2 - gap) / 2;
const cellH = 52;

const cellSvg = cells
  .map((c, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = margin + col * (cellW + gap);
    const cy = 62 + row * (cellH + 14);
    return `
    <rect x="${cx}" y="${cy}" width="${cellW}" height="${cellH}" rx="8" fill="${C.card}" stroke="${C.border}"/>
    <text x="${cx + 16}" y="${cy + 24}" font-family="'JetBrains Mono', 'Fira Code', monospace" font-size="12" fill="${C.subtext}">${esc(c.label)}</text>
    <text x="${cx + 16}" y="${cy + 43}" font-family="'JetBrains Mono', 'Fira Code', monospace" font-size="18" font-weight="700" fill="${c.color}">${esc(c.value)}</text>`;
  })
  .join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="${C.bg}" stroke="${C.border}"/>
  <text x="30" y="38" font-family="'JetBrains Mono', 'Fira Code', 'Cascadia Code', monospace" font-size="15" font-weight="700" fill="${C.mauve}">&#10148; ${esc(OWNER)} · stats</text>
  <circle cx="${W - 38}" cy="33" r="5" fill="${C.mauve}"/>
  <circle cx="${W - 54}" cy="33" r="5" fill="${C.blue}"/>
  <circle cx="${W - 70}" cy="33" r="5" fill="${C.peach}"/>
  ${cellSvg}
</svg>
`;

process.stdout.write(svg);
console.error(`stats: ${user.public_repos} repos · ${stars} stars · ${forks} forks · ${user.followers} followers`);