#!/usr/bin/env node
// Submit URLs to IndexNow (Bing, which also feeds Copilot and ChatGPT search).
// The key file must already be live at https://appcontinuity.com/<key>.txt.
//
// Usage:
//   node tools/indexnow.mjs
//   node tools/indexnow.mjs https://appcontinuity.com/articles/new-page/
//
// With no arguments, submits every loc in public/sitemap.xml.

import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const KEY = 'e53ebca6d999c82951d252ce2cc4cc11';
const HOST = 'appcontinuity.com';
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

async function sitemapUrls() {
  const xml = await readFile(join(ROOT, 'public/sitemap.xml'), 'utf8');
  return [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1].trim());
}

const args = process.argv.slice(2).filter((a) => a && !a.startsWith('-'));
const urlList = args.length ? args : await sitemapUrls();

if (!urlList.length) {
  console.error('No URLs to submit.');
  process.exit(1);
}

const body = JSON.stringify({ host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList });
const res = await fetch(ENDPOINT, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body,
});
const text = await res.text();
console.log(`IndexNow ${res.status} ${res.statusText}`);
if (text) console.log(text);
console.log(`Submitted ${urlList.length} URL(s) with key at ${KEY_LOCATION}`);
if (!res.ok && res.status !== 202) process.exit(1);
