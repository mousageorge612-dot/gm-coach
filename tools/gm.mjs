#!/usr/bin/env node
// GM Coach helper for coding agents (ChatGPT Codex etc.).
// Logs in with the dedicated coach account and talks to Supabase exactly like the dashboard does
// (same RLS = coach_* tables only). No secret is stored in the repo:
//   GM_CODEX_PASSWORD  env var, or the file ~/.gm_codex_pw (written by the Codex setup script).
//   GM_CODEX_EMAIL     optional, default codex-agent@clients.georgemousa.com
//
// Usage:
//   node tools/gm.mjs get   "coach_exercises?select=id,name_ar,name_en,muscle,pattern&name_en=ilike.*leg%20press*"
//   node tools/gm.mjs post  coach_programs  plan.json          (insert; prints the new row)
//   node tools/gm.mjs patch "coach_programs?id=eq.59" patch.json (update; prints the row)
//   node tools/gm.mjs create-client client.json
//       client.json = {"username":"robert","password":"robert4821","name":"روبير","gender":"male",
//                      "package":"m1","start_date":"2026-12-15","end_date":"2027-01-15","goal":"...","phone":"09..."}
//   node tools/gm.mjs whoami
// DELETE is intentionally not supported.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const URL_ = 'https://lwnjdcwlxbanjbkmbvoc.supabase.co';
const KEY = 'sb_publishable_noH86NX1wSd4t6--8_cMbA_AqYIMub1'; // public key, same as assets/core.js
const EMAIL = process.env.GM_CODEX_EMAIL || 'codex-agent@clients.georgemousa.com';

function password() {
  if (process.env.GM_CODEX_PASSWORD) return process.env.GM_CODEX_PASSWORD.trim();
  const f = path.join(os.homedir(), '.gm_codex_pw');
  if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8').trim();
  die('No password: set GM_CODEX_PASSWORD or create ~/.gm_codex_pw (see AGENTS.md, section 9).');
}
function die(m) { console.error(m); process.exit(1); }
function readJson(file) {
  const t = file === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(file, 'utf8');
  try { return JSON.parse(t); } catch (e) { die('Bad JSON in ' + file + ': ' + e.message); }
}

async function login() {
  const r = await fetch(URL_ + '/auth/v1/token?grant_type=password', {
    method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: password() }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) die('Login failed: ' + (j.error_description || j.msg || r.status));
  return j.access_token;
}

async function call(token, method, url, body, extra) {
  const r = await fetch(url, { method, headers: { apikey: KEY, Authorization: 'Bearer ' + token,
    'Content-Type': 'application/json', ...(extra || {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) die(method + ' ' + url.replace(URL_, '') + ' -> ' + r.status + ' ' + t);
  try { console.log(JSON.stringify(JSON.parse(t), null, 2)); } catch { console.log(t); }
}

const [cmd, a, b] = process.argv.slice(2);
if (!cmd) die('Commands: get <path> | post <table> <file.json> | patch <path> <file.json> | create-client <file.json> | whoami');
const token = await login();
const rest = (p) => URL_ + '/rest/v1/' + p.replace(/^\/+/, '');
const rep = { Prefer: 'return=representation' };

if (cmd === 'whoami') await call(token, 'GET', URL_ + '/auth/v1/user');
else if (cmd === 'get') await call(token, 'GET', rest(a));
else if (cmd === 'post') await call(token, 'POST', rest(a), readJson(b), rep);
else if (cmd === 'patch') {
  if (!/[?&][a-z_]+=eq\./.test(a)) die('patch needs a filter like "coach_programs?id=eq.59"');
  await call(token, 'PATCH', rest(a), readJson(b), rep);
}
else if (cmd === 'create-client') await call(token, 'POST', URL_ + '/functions/v1/coach-admin', { action: 'create_client', ...readJson(a) });
else die('Unknown command ' + cmd);
