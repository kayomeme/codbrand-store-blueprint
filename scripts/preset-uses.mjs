#!/usr/bin/env node
/**
 * preset-uses.mjs — before you restyle a design preset, every place that uses it.
 *
 *   node scripts/preset-uses.mjs <site-url> <api-key> <preset id> [<preset id> …]
 *
 * Editing a preset changes every design that points at it: an icon design made bigger for one handle also grows the
 * search panel's close button that uses it, and the ✕ then covers the search field. This reads, for each preset, its
 * `is_system` and `used_count` (`/docs/settings_vs_presets`) and every design setting on the store that names it.
 * More than one use: make a copy for the one place and point that place at it — edit the shared preset only when every
 * use wants the change (references/selling-pages.md → "Shared designs").
 *
 * Read-only: GET requests only. Exit 0 = one use or none · 1 = shared (restyling it changes every use listed) ·
 * 2 = it could not read the store. No dependencies (Node 18+).
 */
const argv = process.argv.slice(2);
const [siteArg, key, ...ids] = argv;
if (!siteArg || !key || !ids.length || ids.some((x) => !/^\d+$/.test(x))) {
  console.log('usage: node scripts/preset-uses.mjs <site-url> <api-key> <preset id> [<preset id> …]');
  process.exit(2);
}
const API = `${siteArg.replace(/\/+$/, '')}/wp-json/cl-api/v1`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hide = (s) => String(s).split(key).join('<key>');
async function call(path) {
  await sleep(300); // hosts refuse bursts
  try {
    const r = await fetch(`${API}/${path.replace(/^\/+/, '')}`, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' } });
    let body = null;
    try { body = JSON.parse(await r.text()); } catch { /* not json */ }
    return { status: r.status, body, headers: r.headers };
  } catch (e) { return { status: 0, body: null, error: hide(e.message) }; }
}
const rowsOf = (b) => (Array.isArray(b) ? b : Array.isArray(b?.data) ? b.data : []);
async function walk(path) {
  const rows = [];
  for (let page = 1; page <= 50; page++) {
    const r = await call(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    if (r.status !== 200) return page === 1 ? { error: `HTTP ${r.status || r.error}` } : { rows };
    const batch = rowsOf(r.body);
    rows.push(...batch);
    const total = Number(r.headers?.get?.('x-wp-totalpages'));
    if (Number.isFinite(total) && total > 0 ? page >= total : batch.length < 100) break;
  }
  return { rows };
}

const list = await walk('section_manager/global_settings');
if (list.error) { console.log(`The designs could not be read (${list.error}): check the site address and the key.`); process.exit(2); }
const designs = [];
for (const d of list.rows) {
  const one = await call(`section_manager/global_settings/${d.type}/${d.id}`);
  const settings = one.body?.settings ?? one.body?.data?.settings;
  if (settings && typeof settings === 'object') designs.push({ label: `${d.type}/${d.id}`, title: d.title, active: d.is_active, settings });
}
let shared = false;
for (const id of ids) {
  const p = await call(`design_controls/presets/${id}`);
  const row = p.body?.data ?? p.body ?? {};
  if (p.status !== 200) { console.log(`preset ${id}: could not be read (HTTP ${p.status || p.error})`); shared = true; continue; }
  // A setting names a preset by its id: a `…preset` key, or a list of ids in one.
  const uses = [];
  for (const d of designs) {
    for (const [k, v] of Object.entries(d.settings)) {
      if (!/preset/i.test(k)) continue;
      const named = Array.isArray(v) ? v.map(String) : String(v ?? '').split(',').map((x) => x.trim());
      if (named.includes(String(id))) uses.push(`${d.label} "${d.title ?? ''}"${d.active === 'no' ? ' (switched off)' : ''} · ${k}`);
    }
  }
  const count = Number(row.used_count);
  console.log(`preset ${id} "${row.title ?? '?'}" (${row.type ?? '?'}${row.is_system === 'yes' || row.is_system === true ? ', a system preset' : ''}${Number.isFinite(count) ? `, used_count ${count}` : ''}):`);
  for (const u of uses) console.log(`  ${u}`);
  if (!uses.length) console.log(Number.isFinite(count) && count > 0 ? '  no design setting names it — used_count counts other places (pages, blocks, other presets)' : '  nothing uses it');
  if (uses.length > 1 || count > 1) { shared = true; console.log('  → SHARED: restyling it changes every use above. Make a copy for the one place and point that place at it.'); }
}
process.exit(shared ? 1 : 0);
