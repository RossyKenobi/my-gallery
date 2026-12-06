#!/usr/bin/env node
/**
 * Encrypts a standalone HTML file into an AES-256-GCM JSON payload under
 * src/data/artifacts/<slug>.enc.json for the /a/<slug> client-side vault.
 *
 * Usage:
 *   ARTIFACT_PASSCODE="your-passphrase" node scripts/encrypt-artifact.mjs \
 *     --in /path/to/artifact.html \
 *     [--slug <slug>]
 *
 * If ARTIFACT_PASSCODE is omitted, prompts interactively without echoing input.
 * Neither the plaintext HTML nor the passcode is ever written to the repo.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(REPO_ROOT, 'src', 'data', 'artifacts');

const PBKDF2_ITERATIONS = 600_000;
const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function randomToken(length = 12) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += SLUG_ALPHABET[bytes[i] % SLUG_ALPHABET.length];
  }
  return out;
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const cur = argv[i];
    if (cur === '--in' && argv[i + 1]) {
      args.in = argv[++i];
    } else if (cur === '--slug' && argv[i + 1]) {
      args.slug = argv[++i];
    } else if (cur === '--keep-salt') {
      args.keepSalt = true;
    } else if (cur === '--help' || cur === '-h') {
      args.help = true;
    }
  }
  return args;
}

function promptHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error('No TTY available; provide ARTIFACT_PASSCODE env var.'));
      return;
    }
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    const origWrite = rl._writeToOutput;
    rl._writeToOutput = function (str) {
      if (str.includes(question)) {
        origWrite.call(rl, question);
      }
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.in) {
    console.error(
      'Usage: ARTIFACT_PASSCODE="..." node scripts/encrypt-artifact.mjs --in <file.html> [--slug <slug>]'
    );
    process.exit(args.help ? 0 : 1);
  }

  const inputPath = path.resolve(args.in);
  if (!fs.existsSync(inputPath)) {
    console.error(`Input file not found: ${inputPath}`);
    process.exit(1);
  }

  const slug = (args.slug || randomToken(12)).toLowerCase().trim();
  if (!/^[a-z0-9][a-z0-9-]{3,63}$/.test(slug)) {
    console.error('Invalid slug: must be 4-64 lowercase alphanumeric chars or hyphens.');
    process.exit(1);
  }

  let passcode = process.env.ARTIFACT_PASSCODE;
  if (!passcode) {
    passcode = await promptHidden('Enter passphrase (min 6 chars): ');
  }
  passcode = passcode.trim();
  if (passcode.length < 6) {
    console.error('Passphrase must be at least 6 characters.');
    process.exit(1);
  }

  const html = fs.readFileSync(inputPath, 'utf8');
  const outPath = path.join(OUT_DIR, `${slug}.enc.json`);
  let salt = crypto.randomBytes(16);
  if (args.keepSalt && fs.existsSync(outPath)) {
    const prev = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    if (prev.salt) salt = Buffer.from(prev.salt, 'base64');
  }
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(
    Buffer.from(passcode, 'utf8'),
    salt,
    PBKDF2_ITERATIONS,
    32,
    'sha256'
  );

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(slug, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(html, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // WebCrypto AES-GCM expects ciphertext || 16-byte authTag
  const combined = Buffer.concat([encrypted, authTag]);

  const payload = {
    v: 1,
    slug,
    kdf: 'PBKDF2-SHA256',
    iter: PBKDF2_ITERATIONS,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    ct: combined.toString('base64'),
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');

  console.log(`Encrypted ${Buffer.byteLength(html, 'utf8')} bytes -> ${path.relative(REPO_ROOT, outPath)}`);
  console.log(`Route: /a/${slug}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
