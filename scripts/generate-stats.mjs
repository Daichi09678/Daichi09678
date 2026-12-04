import fs from 'node:fs';
import path from 'node:path';

const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const GITHUB_USER = process.env.GITHUB_REPOSITORY_OWNER || 'Daichi09678';

if (!GITHUB_TOKEN) {
  console.error('Missing GITHUB_TOKEN environment variable.');
  process.exit(1);
}

const query = `
query ($login: String!) {
  user(login: $login) {
    followers {
      totalCount
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      nodes {
        stargazerCount
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
            }
          }
        }
      }
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            contributionCount
            date
          }
        }
      }
    }
  }
}
`;

function escapeXml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function computeGrade(commits, stars, repos) {
  const score = commits * 1.2 + stars * 8 + repos * 5;
  if (score >= 500) return { label: 'A+', dash: 186 };
  if (score >= 120) return { label: 'A', dash: 172 };
  if (score >= 60) return { label: 'A-', dash: 155 };
  if (score >= 25) return { label: 'B+', dash: 135 };
  return { label: 'B', dash: 115 };
}

function buildStatsSvg({ totalStars, totalCommits, publicRepos, followers, topLangs }) {
  const barMax = 356;
  const grade = computeGrade(totalCommits, totalStars, publicRepos);

  const langRows = topLangs.slice(0, 3).map((lang, idx) => {
    const labelY = 58 + idx * 34;
    const barY = 65 + idx * 34;
    const fillW = Math.max(4, Number(((barMax * lang.pct) / 100).toFixed(1)));
    return `  <text x="442" y="${labelY}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="12" fill="#CBD5E1">${escapeXml(lang.name)}  ${lang.pct}%</text>
  <rect x="442" y="${barY}" width="${barMax}" height="8" rx="4" fill="#26171E"/>
  <rect x="442" y="${barY}" width="${fillW}" height="8" rx="4" fill="#FF3B5C"/>`;
  }).join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 824 156" width="824" height="156" fill="none">
  <rect x="1" y="1" width="402" height="154" rx="10" fill="#140E12" stroke="#6B2737" stroke-width="1.2"/>
  <text x="20" y="30" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="700" fill="#FF3B5C">Marines&apos;s GitHub Stats</text>
  <text x="20" y="60" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="12.5" fill="#CBD5E1">Total Stars:  ${totalStars}</text>
  <text x="20" y="83" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="12.5" fill="#CBD5E1">Total Commits:  ${totalCommits}</text>
  <text x="20" y="106" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="12.5" fill="#CBD5E1">Public Repos:  ${publicRepos}</text>
  <text x="20" y="129" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="12.5" fill="#CBD5E1">Followers:  ${followers}</text>
  <circle cx="338" cy="82" r="32" fill="none" stroke="#26171E" stroke-width="4.5"/>
  <circle cx="338" cy="82" r="32" fill="none" stroke="#FF3B5C" stroke-width="4.5" stroke-dasharray="${grade.dash} 202" stroke-linecap="round" transform="rotate(-90 338 82)"/>
  <text x="338" y="89" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="20" font-weight="700" fill="#FFFFFF">${grade.label}</text>

  <rect x="421" y="1" width="402" height="154" rx="10" fill="#140E12" stroke="#6B2737" stroke-width="1.2"/>
  <text x="442" y="30" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="700" fill="#FF3B5C">Most Used Languages</text>
${langRows}
</svg>
`;
}

function buildContributionGraphSvg(weeklyTotals) {
  const vals = weeklyTotals.length >= 2 ? weeklyTotals : [0, 0];
  const maxVal = Math.max(1, ...vals);
  const x0 = 32;
  const wChart = 760;
  const baseY = 156;
  const chartH = 96;

  const pts = vals.map((v, i) => ({
    x: Number((x0 + (i * wChart) / (vals.length - 1)).toFixed(2)),
    y: Number((baseY - (v / maxVal) * chartH).toFixed(2)),
  }));

  let linePath = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = i > 0 ? pts[i - 1] : pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = i + 2 < pts.length ? pts[i + 2] : p2;
    const c1x = Number((p1.x + (p2.x - p0.x) / 6).toFixed(2));
    const c1y = Number(Math.min(baseY, Math.max(48, p1.y + (p2.y - p0.y) / 6)).toFixed(2));
    const c2x = Number((p2.x - (p3.x - p1.x) / 6).toFixed(2));
    const c2y = Number(Math.min(baseY, Math.max(48, p2.y - (p3.y - p1.y) / 6)).toFixed(2));
    linePath += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`;
  }
  const areaPath = `${linePath} L ${pts[pts.length - 1].x} ${baseY} L ${pts[0].x} ${baseY} Z`;
  const circles = pts
    .map((p) => `  <circle cx="${p.x}" cy="${p.y}" r="3.5" fill="#FF8FA3"/>`)
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 824 186" width="824" height="186" fill="none">
  <defs>
    <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FF3B5C" stop-opacity="0.42"/>
      <stop offset="100%" stop-color="#FF3B5C" stop-opacity="0.02"/>
    </linearGradient>
  </defs>
  <rect x="1" y="1" width="822" height="184" rx="10" fill="#140E12" stroke="#6B2737" stroke-width="1.2"/>
  <text x="22" y="30" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="700" fill="#FF3B5C">Marines&apos;s Contribution Graph</text>
  <line x1="24" y1="58" x2="800" y2="58" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="1"/>
  <line x1="24" y1="90" x2="800" y2="90" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="1"/>
  <line x1="24" y1="122" x2="800" y2="122" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="1"/>
  <line x1="24" y1="156" x2="800" y2="156" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="1"/>
  <path d="${areaPath}" fill="url(#areaGrad)"/>
  <path d="${linePath}" fill="none" stroke="#FF3B5C" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
${circles}
</svg>
`;
}

async function main() {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      'Content-Type': 'application/json',
      'User-Agent': 'marines-readme-stats-generator',
    },
    body: JSON.stringify({ query, variables: { login: GITHUB_USER } }),
  });

  if (!res.ok) {
    throw new Error(`GitHub GraphQL HTTP ${res.status}: ${await res.text()}`);
  }

  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(`GitHub GraphQL errors: ${JSON.stringify(json.errors)}`);
  }

  const user = json.data?.user;
  if (!user) {
    throw new Error(`User "${GITHUB_USER}" not found in GraphQL response.`);
  }

  const repos = user.repositories?.nodes || [];
  const totalStars = repos.reduce((sum, r) => sum + (r.stargazerCount || 0), 0);
  const publicRepos = user.repositories?.totalCount ?? repos.length;
  const followers = user.followers?.totalCount ?? 0;

  const contrib = user.contributionsCollection;
  const totalCommits =
    (contrib?.totalCommitContributions || 0) +
    (contrib?.restrictedContributionsCount || 0);

  const langTotals = new Map();
  for (const repo of repos) {
    for (const edge of repo.languages?.edges || []) {
      const name = edge.node?.name;
      if (!name) continue;
      langTotals.set(name, (langTotals.get(name) || 0) + (edge.size || 0));
    }
  }

  const sortedLangs = [...langTotals.entries()].sort((a, b) => b[1] - a[1]);
  const top3 = sortedLangs.slice(0, 3);
  const top3Sum = top3.reduce((s, [, sz]) => s + sz, 0) || 1;
  const topLangs = top3.map(([name, sz]) => ({
    name,
    pct: Math.round((sz / top3Sum) * 100),
  }));

  const weeks = contrib?.contributionCalendar?.weeks || [];
  const last15Weeks = weeks.slice(-15).map((w) =>
    (w.contributionDays || []).reduce((sum, d) => sum + (d.contributionCount || 0), 0)
  );

  const assetsDir = path.resolve(process.cwd(), 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.writeFileSync(
    path.join(assetsDir, 'github-stats.svg'),
    buildStatsSvg({ totalStars, totalCommits, publicRepos, followers, topLangs }),
    'utf8'
  );
  fs.writeFileSync(
    path.join(assetsDir, 'contribution-graph.svg'),
    buildContributionGraphSvg(last15Weeks),
    'utf8'
  );

  console.log(`Updated stats SVGs for ${GITHUB_USER}: stars=${totalStars}, commits=${totalCommits}, repos=${publicRepos}, followers=${followers}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
