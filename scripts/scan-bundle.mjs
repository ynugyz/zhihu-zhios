import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.resolve(__dirname, '../dist/client');

if (!fs.existsSync(clientDir)) {
  console.error(`[scan-bundle] FAIL: ${clientDir} does not exist. Run npm run build first.`);
  process.exit(1);
}

const TEXT_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.map']);

const FORBIDDEN_PATTERNS = [
  { label: 'ZHIHU_ACCESS_SECRET identifier', re: /ZHIHU_ACCESS_SECRET/i },
  { label: 'ZHIHU_OAUTH_APP_KEY identifier', re: /ZHIHU_OAUTH_APP_KEY/i },
  { label: 'X-OAuth-Token header', re: /X-OAuth-Token/i },
  { label: 'Bearer token literal', re: /Authorization["']?\s*:\s*["']Bearer\s+/i },
  { label: 'Private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { label: 'Generic sk- secret key', re: /\bsk-[A-Za-z0-9]{20,}\b/ },
  { label: 'isolated-private-repo-term', re: /eduskill\.mjs|X-EduSkill-Runtime/i }
];

const envSecrets = [process.env.ZHIHU_ACCESS_SECRET, process.env.ZHIHU_OAUTH_APP_KEY]
  .map((s) => (s || '').trim())
  .filter((s) => s.length >= 6);

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const files = walk(clientDir);
let scannedCount = 0;
const findings = [];

for (const file of files) {
  const ext = path.extname(file).toLowerCase();
  if (!TEXT_EXTS.has(ext)) continue;
  scannedCount++;
  const content = fs.readFileSync(file, 'utf8');
  const rel = path.relative(clientDir, file);

  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.re.test(content)) {
      findings.push(`${rel}: matched forbidden pattern [${rule.label}]`);
    }
  }
  for (const sec of envSecrets) {
    if (content.includes(sec)) {
      findings.push(`${rel}: leaked active environment secret value`);
    }
  }
}

if (scannedCount === 0) {
  console.error('[scan-bundle] FAIL: 0 client text assets found in dist/client.');
  process.exit(1);
}

if (findings.length > 0) {
  console.error('[scan-bundle] FAIL: Secret or forbidden token detected in client bundle:');
  for (const f of findings) console.error('  - ' + f);
  process.exit(1);
}

console.log(`[scan-bundle] PASS: Scanned ${scannedCount} client bundle files — 0 secrets/keys leaked.`);
