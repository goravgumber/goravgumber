import fs from "node:fs";
import path from "node:path";

const username = process.env.GITHUB_USERNAME || "goravgumber";
const token = process.env.GITHUB_TOKEN;
const useSample = process.argv.includes("--sample");

if (!token && !useSample) {
  console.error("GITHUB_TOKEN is required unless --sample is passed.");
  process.exit(1);
}

async function fetchContributionDays(login, authToken) {
  const to = new Date();
  const from = new Date(to);
  from.setUTCDate(from.getUTCDate() - 30);

  const query = `
    query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) {
        contributionsCollection(from: $from, to: $to) {
          contributionCalendar {
            weeks {
              contributionDays {
                date
                contributionCount
              }
            }
          }
        }
      }
    }
  `;

  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${authToken}`,
      "Content-Type": "application/json",
      "User-Agent": "goravgumber-activity-graph",
    },
    body: JSON.stringify({
      query,
      variables: {
        login,
        from: from.toISOString(),
        to: to.toISOString(),
      },
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`GitHub GraphQL error ${response.status}: ${body}`);
  }

  const json = await response.json();
  if (json.errors?.length) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }

  const weeks = json.data?.user?.contributionsCollection?.contributionCalendar?.weeks ?? [];
  const days = weeks
    .flatMap((w) => w.contributionDays)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-31);

  if (!days.length) {
    throw new Error(`No contribution days returned for user "${login}".`);
  }

  return days;
}

function getSampleDays() {
  const counts = [2, 5, 3, 0, 4, 7, 1, 0, 3, 6, 8, 2, 4, 5, 1, 0, 3, 9, 4, 6, 2, 0, 5, 7, 3, 4, 8, 6, 2, 5, 4];
  const today = new Date("2026-11-28T00:00:00Z");
  return counts.map((contributionCount, idx) => {
    const d = new Date(today);
    d.setUTCDate(today.getUTCDate() - (counts.length - 1 - idx));
    return {
      date: d.toISOString().slice(0, 10),
      contributionCount,
    };
  });
}

function niceMax(maxVal) {
  if (maxVal <= 4) return 4;
  if (maxVal <= 8) return 8;
  if (maxVal <= 12) return 12;
  const step = Math.ceil(maxVal / 4 / 5) * 5;
  return step * 4;
}

function formatShortDate(isoDate) {
  const [, m, d] = isoDate.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[Number(m) - 1]} ${Number(d)}`;
}

function buildSmoothPath(points) {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

function renderSvg(days, theme) {
  const width = 900;
  const height = 280;
  const pad = { top: 64, right: 32, bottom: 48, left: 52 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const rawMax = Math.max(...days.map((d) => d.contributionCount), 0);
  const yMax = niceMax(rawMax);
  const total = days.reduce((sum, d) => sum + d.contributionCount, 0);

  const points = days.map((d, i) => {
    const x = pad.left + (days.length === 1 ? plotW / 2 : (i / (days.length - 1)) * plotW);
    const clampedY = Math.min(d.contributionCount, yMax);
    const y = pad.top + plotH - (clampedY / yMax) * plotH;
    return { x, y, ...d };
  });

  const linePath = buildSmoothPath(points);
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(2)} ${(pad.top + plotH).toFixed(2)} L ${points[0].x.toFixed(2)} ${(pad.top + plotH).toFixed(2)} Z`;

  const yTicks = 4;
  const gridLines = Array.from({ length: yTicks + 1 }, (_, i) => {
    const val = Math.round((yMax / yTicks) * (yTicks - i));
    const y = pad.top + (i / yTicks) * plotH;
    return `
      <line x1="${pad.left}" y1="${y.toFixed(2)}" x2="${width - pad.right}" y2="${y.toFixed(2)}" stroke="${theme.grid}" stroke-width="1" stroke-dasharray="${i === yTicks ? "none" : "4 4"}" />
      <text x="${pad.left - 10}" y="${(y + 4).toFixed(2)}" text-anchor="end" fill="${theme.muted}" font-size="11" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">${val}</text>
    `;
  }).join("");

  const xLabels = points
    .filter((_, i) => i === 0 || i === points.length - 1 || i % 5 === 0)
    .map((p) => {
      return `<text x="${p.x.toFixed(2)}" y="${height - 18}" text-anchor="middle" fill="${theme.muted}" font-size="11" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">${formatShortDate(p.date)}</text>`;
    })
    .join("");

  const dots = points
    .map((p) => {
      return `<circle cx="${p.x.toFixed(2)}" cy="${p.y.toFixed(2)}" r="3.2" fill="${theme.line}" stroke="${theme.bg}" stroke-width="1.5"><title>${p.date}: ${p.contributionCount} contribution${p.contributionCount === 1 ? "" : "s"}</title></circle>`;
    })
    .join("");

  const gradId = `areaGrad-${theme.name}`;
  const clipId = `plotClip-${theme.name}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${username}'s contribution activity over the last ${days.length} days">
  <defs>
    <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${theme.line}" stop-opacity="0.28" />
      <stop offset="100%" stop-color="${theme.line}" stop-opacity="0.02" />
    </linearGradient>
    <clipPath id="${clipId}">
      <rect x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" />
    </clipPath>
  </defs>

  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="8" fill="${theme.bg}" stroke="${theme.border}" />

  <text x="${pad.left}" y="30" fill="${theme.title}" font-size="15" font-weight="600" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">Recent Contribution Activity</text>
  <text x="${width - pad.right}" y="30" text-anchor="end" fill="${theme.muted}" font-size="12" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">${total} contributions in the last ${days.length} days</text>

  ${gridLines}
  ${xLabels}

  <path d="${areaPath}" fill="url(#${gradId})" clip-path="url(#${clipId})" />
  <path d="${linePath}" fill="none" stroke="${theme.line}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
  ${dots}
</svg>
`;
}

const themes = [
  {
    name: "dark",
    file: "activity-graph-dark.svg",
    bg: "#0d1117",
    border: "#30363d",
    grid: "#21262d",
    title: "#e6edf3",
    muted: "#8b949e",
    line: "#58a6ff",
  },
  {
    name: "light",
    file: "activity-graph-light.svg",
    bg: "#ffffff",
    border: "#d0d7de",
    grid: "#eaeef2",
    title: "#1f2328",
    muted: "#57606a",
    line: "#2da44e",
  },
];

async function main() {
  const days = useSample ? getSampleDays() : await fetchContributionDays(username, token);
  const outDir = path.resolve("dist");
  fs.mkdirSync(outDir, { recursive: true });

  for (const theme of themes) {
    const svg = renderSvg(days, theme);
    const outPath = path.join(outDir, theme.file);
    fs.writeFileSync(outPath, svg, "utf8");
    console.log(`Wrote ${outPath}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
