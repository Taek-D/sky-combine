// Pre-push check: no GRID / hackathon data, no secrets, no personal data, licence present.
// Usage: node scripts/prepush-check.mjs   (exit code 1 if anything fails)
import { execSync } from 'node:child_process';
import { readFileSync, statSync, existsSync } from 'node:fs';

const files = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter(Boolean);
const fail = [];
const ok = (m) => console.log('PASS', m);

// 1. hackathon data files (GRID licence forbids committing them)
const dataRe = /\.(zst|jsonl|parquet|sqlite|duckdb)$|stl-hackathon-2026-grid-starter/i;
const data = files.filter((f) => dataRe.test(f));
data.length ? fail.push(`data-like files tracked: ${data.join(', ')}`) : ok('no GRID/hackathon data files tracked');

// 2. secrets and env files
const envs = files.filter((f) => /(^|\/)\.env/.test(f) || /\.(pem|key|p12|pfx)$/.test(f));
envs.length ? fail.push(`env/key files tracked: ${envs.join(', ')}`) : ok('no .env or key files tracked');
const secretRe = /(api[_-]?key|secret|token|passwd|password)\s*[:=]\s*['"][^'"]{8,}['"]|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}/i;
const textFiles = files.filter((f) => !/\.(png|jpg|jpeg|webm|mp4|woff2?|ico)$/i.test(f) && f !== 'package-lock.json');
const hits = [];
for (const f of textFiles) {
  const t = readFileSync(f, 'utf8');
  if (secretRe.test(t)) hits.push(f);
}
hits.length ? fail.push(`possible secrets in: ${hits.join(', ')}`) : ok('no secret-looking strings');

// 3. personal data that should not be public
// generic patterns only; pass private strings at run time with PII_PATTERNS='a|b|c' (never commit them)
const piiRe = new RegExp(['01[016789]-?\\d{3,4}-?\\d{4}', '\\d+동\\s?\\d+호', process.env.PII_PATTERNS].filter(Boolean).join('|'));
const pii = textFiles.filter((f) => piiRe.test(readFileSync(f, 'utf8')));
pii.length ? fail.push(`personal data in: ${pii.join(', ')}`) : ok('no phone number, address or birth date');

// 4. big files
const big = files.filter((f) => existsSync(f) && statSync(f).size > 5 * 1024 * 1024);
big.length ? fail.push(`files over 5 MB: ${big.join(', ')}`) : ok('no file over 5 MB');

// 5. licence at the root
existsSync('LICENSE') && /MIT License/.test(readFileSync('LICENSE', 'utf8')) ? ok('LICENSE (MIT) at root') : fail.push('LICENSE missing');

// 6. build output and deps not tracked
const junk = files.filter((f) => /^(node_modules|\.next|out|test-results|playwright-report)\//.test(f));
junk.length ? fail.push(`build output tracked: ${junk.slice(0, 5).join(', ')}`) : ok('no node_modules/.next/out tracked');

if (fail.length) {
  for (const m of fail) console.log('FAIL', m);
  process.exit(1);
}
console.log('All checks passed.');
