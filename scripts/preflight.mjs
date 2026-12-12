#!/usr/bin/env node
/**
 * preflight.mjs — can this key actually build a store here?
 *
 *   node preflight.mjs <site-url> <api-key> --country=<CC> --market=<CC>
 *
 * Answers five questions before any work starts, so a build cannot die half-done:
 *   1. does the plugin's API answer at this URL at all?
 *   2. what may this key do?
 *   3. is any door the build NEEDS missing or unreachable — and which OPTIONAL ones are absent?
 *   4. WHERE are the seller and the customer?               (--country / --market)
 *   5. what design systems does this install already have?  (icons, fonts, palette, presets)
 *
 * WHY 4 AND 5 ARE HERE RATHER THAN IN THE PROSE. Everything this skill asks for in a document can
 * be skipped, and has been: `match.mjs` was written after a by-eye build cost four rounds of
 * owner-pointed defects, it was declared mandatory inside SKILL.md, and the very next build with a
 * named reference site did not run it — no reference spec, no live spec, no match report exists
 * anywhere. An optional gate is not a gate. So the questions that decide the shape of a build are
 * asked by a script that exits non-zero, not by a paragraph.
 *
 *   (--mode was removed on 20-09-2026. A store is now always built in full and the archetype sets
 *   which boxes start ticked on the feature checklist -- see references/archetypes.md. Nothing
 *   chooses between building and offering any more, so nothing needed the flag.)
 *   --country   where the SELLER is.
 *   --market    where the CUSTOMER is. Kept separate on purpose — consumer-protection obligations
 *               usually follow the customer, so one question would silently pick the wrong
 *               jurisdiction for any cross-border seller. Pass the same value twice when they match.
 *
 * It PROBES each door with a real request rather than reading capability off `/me` alone. `/me` lists
 * the access types THIS key can use on each resource, but it leaves out a resource the key holds nothing
 * on, and the HTTPS gate (below) can refuse a door after `/me` passed. A slug match in `/me` once reported
 * a door "✓" that then returned 403.
 *
 * ⚠️ It DOES carry a curated list of the doors a build needs — see `NEEDED` below, and the note
 * above it explaining why the path cannot be derived from the slug. An earlier version of this
 * docblock claimed the opposite ("asks the API what exists rather than carrying a list of its own");
 * that was false about this very file, 45 lines above the list it denied. The list is the part that
 * needs maintaining when the plugin ships a new door; `/me`'s published path is preferred over the
 * hardcoded one whenever it declares it.
 *
 * Exit 0 = safe to start. Exit 1 = stop and tell the merchant what to grant.
 *
 * NOTE: this sets `process.exitCode` and returns; it never calls process.exit(). Killing the loop
 * while a fetch is still settling trips a libuv assertion on Windows, which prints a crash dump
 * underneath an otherwise clean report.
 */

const argv = process.argv.slice(2);
const positional = argv.filter((a) => !a.startsWith('--'));
const [rawUrl, apiKey] = positional;

/** `--name=value`, or `--name value`. Returns null when absent so a missing flag reads as missing. */
function flag(name) {
  const eq = argv.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3).trim() || null;
  const i = argv.indexOf(`--${name}`);
  if (i !== -1 && argv[i + 1] && !argv[i + 1].startsWith('--')) return argv[i + 1].trim();
  return null;
}

const country = flag('country');
const market = flag('market');

/**
 * Is the companion renderer installed?
 *
 * `codbrand-content-builder` renders every page's markup. Without it the build reaches phase 7 and
 * stops — which is exactly what happened on the first real run, silently, because nothing checked.
 * A missing companion is a setup problem with a one-line fix, so it is worth saying out loud before
 * any work starts rather than discovering it after the palette and designs are already written.
 *
 * Looked for where SKILL.md says to put it — BESIDE this skill, in the project's own skills folder,
 * wherever this script is run from — then in the project folder of the working directory, and last in the
 * global folder (the fallback SKILL.md allows only when there is no project). An earlier version looked in
 * the last two only, and told the merchant to copy it into the global folder SKILL.md tells them not to use.
 * "Beside" is taken from the path as invoked AND as resolved, the way handover.mjs finds the validator: node
 * resolves a linked skills folder (a symlink, a Windows junction) to its real folder in `import.meta.url`, and
 * the companion sits beside the link, not beside the real folder. Measured: run through a linked install from
 * a folder with no `.claude/skills/`, the check said the companion was missing while it was installed.
 */
function findCompanionSkill(name = 'codbrand-content-builder') {
  const home = process.env.HOME || process.env.USERPROFILE || '';
  const beside = [process.argv[1], fileURLToPath(import.meta.url)].filter(Boolean)
    .map((p) => join(dirname(dirname(dirname(resolve(p)))), name, 'SKILL.md'));
  const candidates = [
    ...beside,
    join(process.cwd(), '.claude', 'skills', name, 'SKILL.md'),
    join(home, '.claude', 'skills', name, 'SKILL.md'),
  ];
  return candidates.find((p) => existsSync(p)) || null;
}

/**
 * Doors the build genuinely needs: the PATH to probe, and what each is for.
 *
 * Each entry is [path, why]. The path is NOT derivable from the slug — `custom_blocks` is flat while
 * `checkout_shipping_rates` is `checkout/shipping_rates` — so it is written out. `/me` is preferred
 * when it declares one; this is the fallback for when it does not.
 *
 * And it very often does not, which is the whole point. `/me` omits any resource the key cannot use,
 * so exactly the doors worth probing — the ones whose scope is missing — are the ones with no
 * published path. An earlier version guessed by turning the last underscore into a slash; that gave
 * `custom/blocks` and `checkout_shipping/rates`, so a missing scope would have been reported as a
 * missing door, sending the merchant to fix the wrong thing.
 *
 * The last three are here because a store shipped to a Moroccan merchant promising "Free delivery on
 * orders over $50" and a "30-day money-back" guarantee — seeded English demo copy on the cart and
 * checkout that the build never saw, because nothing checked whether it could reach it. (A store
 * created on plugin 1.2.2074 or later seeds no promo block; its checkout labels and rates still need it.)
 */
const NEEDED = {
  'store_blueprint':                 ['store_blueprint',                'record the plan so a later run can tell your work from theirs'],
  'stores':                          ['stores',                         'read which designs each surface uses, and the site logo'],
  'store_settings':                  ['store_settings',                 'reading direction, site title, page width'],
  'section_manager_global_settings': ['section_manager/global_settings','write the designs'],
  'section_manager_instances':       ['section_manager/instances',      'create a design of your own when the one in use is shared'],
  'design_controls_color_palette':   ['design_controls/color_palette',  'the colour tokens'],
  'design_controls_font_manager':    ['design_controls/font_manager',   'the fonts'],
  'design_controls_presets':         ['design_controls/presets',        'the presets that paint colour, type and shape on every surface'],
  'design_controls_icons_manager':   ['design_controls/icons_manager',  'the icons, looked up by name'],
  'pages':                           ['pages',                          'create the content pages'],
  'media':                           ['media',                          'upload the logo and the images'],
  'products':                        ['products',                       'read and write the products'],
  'categories':                      ['categories',                     'read the catalogue structure'],
  'menus':                           ['menus',                          'the navigation menus themselves'],
  'menus_items':                     ['menus/items',                    'the links inside them — phase 8 cannot finish without this'],
  'custom_blocks':                   ['custom_blocks',                  'the seeded promo blocks on cart and checkout — ENGLISH DEMO COPY until rewritten'],
  'checkout_fields':                 ['checkout/fields',                'the checkout form fields, in their language'],
  'checkout_shipping_rates':         ['checkout/shipping_rates',        'delivery cost and the free-delivery threshold, in their currency'],
};

/**
 * Doors a build can finish WITHOUT, but whose absence changes what you can promise.
 *
 * These are probed and REPORTED, never fatal — which is the whole reason they are a separate list.
 * Putting one in NEEDED would stop a build that `codbrand-content-builder` explicitly says to
 * continue: *"With no key holding that grant, (b) is not available to you: continue with (c) … and
 * say in your report that the structural check did not run."* A gate that stops a build the
 * companion skill says to finish is a wrong gate.
 *
 * `content_builders_validate` is here because of a measured surprise (18-09-2026): the door is
 * deployed and working on demo.codbrand.pro, and the store's own build key answers **403
 * forbidden_scope** on it. Nothing said so until phase 7 — preflight probed fifteen doors and not
 * this one — which is precisely the late discovery this script exists to prevent.
 */
const OPTIONAL = {
  'content_builders_validate': {
    path: 'content_builders/validate',
    why: 'check page markup before publishing. Without it, codbrand-content-builder\'s structural ' +
         'check (b) cannot run; its strict check (c) still can, and your report must say (b) did not run.',
    /* PROBED WITH A POST, and that does not contradict "write scopes are not probed" further down.
     * This door is `read`-scoped and its own doc states it "changes nothing on the site" — it parses
     * the markup you hand it and answers. A GET returns 405 here, which says the door exists and
     * nothing at all about whether this key may use it; the first version of this probe reported
     * exactly that and was useless. Probing a door the way it is actually called is the only honest
     * test of whether the key can open it. */
    method: 'POST',
    body: { content: '<!-- wp:paragraph --><p>preflight</p><!-- /wp:paragraph -->' },
  },
};

/**
 * Slug in, URL path out — ASK `/me`, never guess.
 *
 * The two are frequently different: `design_controls_font_manager` is served at
 * `design_controls/font_manager`, and `section_manager_global_settings` at
 * `section_manager/global_settings`. Hardcoding paths here got two of them wrong on the first
 * attempt, which is exactly the transcription rot this skill avoids everywhere else.
 *
 * The fallback matters too: `menus_items` is a real resource that `/me` does not list, so it has no
 * published path. Converting the last underscore to a slash reaches it, and if that guess is wrong
 * the probe reports a 404 rather than silently skipping the door.
 */
function pathFor(slug, fallback, resources) {
  const declared = resources?.[slug]?.path;
  return (typeof declared === 'string' && declared) ? declared : fallback;
}

const line = (ok, text) => console.log(`  ${ok ? '✓' : '✗'} ${text}`);

import { existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';


/**
 * What design systems does this install already carry?
 *
 * The plugin ships four, all with full CRUD through the API: the colour palette, the font manager,
 * the icons library and the design presets. A build that does not know what is already there
 * duplicates it, or worse picks a value out of it blind.
 *
 * TWO REAL FAILURES THIS EXISTS TO STOP, both measured on the plugin's own demo store:
 *
 *   - An accordion on the product page rendered a TELEPHONE icon, because the shipped default for
 *     that block was icon id 12, and 12 is `phone`. Nothing had ever joined an id to its name, so
 *     nothing could see it. Its own sibling blocks used 42/43 (`chevron-down`/`chevron-up`).
 *   - A cart button pointed at icon id 17, which does not exist. `getIconCode()` returns null for an
 *     unknown id, silently, so the control rendered with no icon and nothing reported it.
 *
 * Opposite behaviours - one inherited a default, one wrote its own - with one cause: THE ID WAS
 * NEVER RESOLVED TO A MEANING. So this prints the names, and the rule that follows from them.
 */
async function censusDesignSystems(call, resources) {
  const systems = [
    ['icons',    'design_controls_icons_manager', 'design_controls/icons_manager'],
    ['fonts',    'design_controls_font_manager',  'design_controls/font_manager'],
    ['palette',  'design_controls_color_palette', 'design_controls/color_palette'],
    ['presets',  'design_controls_presets',       'design_controls/presets'],
  ];

  console.log('\nDesign systems already on this install — reuse before you create:\n');
  let icons = null;

  for (const [label, slug, fallback] of systems) {
    // EVERY page, not one call. The api clamps per_page to 100 without an error, so one read of a
    // bigger library listed only part of it, and an icon name missing from the list below is a name
    // a build would then re-create. handover.mjs had the same fault (21-09-2026).
    const path = pathFor(slug, fallback, resources);
    const rows = [];
    let failedStatus = 0;
    for (let page = 1; page <= 50; page++) {
      const res = await call(`${path}?per_page=100&page=${page}&order=ASC`);
      if (res.status !== 200) { failedStatus = res.status; break; }
      const batch = Array.isArray(res.body) ? res.body : (res.body?.items ?? res.body?.data ?? []);
      rows.push(...batch);
      if (batch.length < 100) break;
    }
    if (failedStatus) { line(false, `${label.padEnd(9)} could not read (HTTP ${failedStatus})`); continue; }
    line(true, `${label.padEnd(9)} ${rows.length}`);
    if (label === 'icons') icons = rows;
  }

  if (icons && icons.length) {
    const names = icons.map((i) => i.name).filter(Boolean).sort();
    console.log('\n  The icons, BY NAME — address them this way, never by a remembered number:\n');
    for (let i = 0; i < names.length; i += 6) {
      console.log('    ' + names.slice(i, i + 6).map((n) => n.padEnd(22)).join('').trimEnd());
    }
    console.log('\n  Look the NAME up and use the id the API returns. Two separate defects on this');
    console.log('  plugin\'s own demo came from writing a literal id: one inherited `12` (phone) onto');
    console.log('  an accordion, the other wrote `17`, which does not exist and rendered nothing.');
    console.log('  If no name fits, you may CREATE one — and record why in the blueprint.');
  }
}

async function main(base) {
  /* A side-effect-free POST, for the one kind of door a GET cannot honestly test. */
  const post = async (path, body) => {
    const res = await fetch(`${base}/${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json',
                 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    let parsed = null;
    try { parsed = await res.json(); } catch { /* the status is enough */ }
    return { status: res.status, body: parsed };
  };

  const call = async (path) => {
    const res = await fetch(`${base}/${path}`, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    });
    let body = null;
    try { body = await res.json(); } catch { /* non-JSON: status still tells us what happened */ }
    return { status: res.status, body };
  };

  /*
   * A 403 FROM THIS API IS NOT ALWAYS AUTH OR SCOPE. The HTTPS gate answers
   * 403 `cl_api_https_required` when the store sits behind a TLS proxy the plugin cannot recognise
   * — and on such a host it fires INTERMITTENTLY, so the same URL with the same key fails one call
   * and succeeds the next. Branching on the status alone therefore tells the merchant either that
   * their key is bad or that a door they own has no scope, and both send them to fix something that
   * was never wrong. Measured on a live Hostinger store, v1.2.750: 4 of 12 identical authenticated
   * GETs refused this way.
   *
   * Checked at all THREE 403 sites, not just `/me`: because the failure is intermittent, `/me` can
   * pass and a later door probe still catch it, which would print "this key has no access to it"
   * about a door the key can open.
   */
  const isHttpsRefusal = (res) => res.status === 403 && res.body?.code === 'cl_api_https_required';
  const HTTPS_HINT = 'the site is behind a TLS proxy the plugin cannot see through — your key is fine';
  /* A permission refusal names what is missing: `data.missing_grants`, each grant in words (row → column) and the
   * CodBrand permission(s) that open it, `permissions` (/docs/scopes_and_grants). Nothing is ticked on a key: the
   * shop's CodBrand Admin gives the permission (the STOP advice below says where). A rule is a list of choices, any
   * one of which opens it; a choice is one permission, or a list needing all of them. `permission_labels` is the
   * same rule with each permission named as CodBrand → Roles shows it, which is what the admin looks for: shown in
   * quotes. A plugin too old to send labels gets the ids; one too old to send `permissions` still names the grant;
   * one too old for `missing_grants` gets the caller's own words. */
  const permWords = (grant) => {
    const labelled = grant?.permission_labels != null;
    return [].concat((labelled ? grant.permission_labels : grant?.permissions) ?? [])
      .map((g) => [].concat(g).map((p) => (labelled ? `"${p}"` : p)).join(' + ')).filter(Boolean).join(' or ');
  };
  const missingFor = (res, fallback) => {
    const grants = res.body?.data?.missing_grants;
    if (!Array.isArray(grants) || !grants.length) return fallback;
    return 'missing ' + grants.map((g) => `${g.row} → ${g.column} (${g.scope})` +
      (permWords(g) ? `: give ${permWords(g)}` : '')).join('; ');
  };

  console.log(`\nPreflight → ${base}\n`);

  const me = await call('me');

  if (isHttpsRefusal(me)) {
    console.error('  ✗ the store refused the request as non-HTTPS (403 cl_api_https_required).');
    console.error(`    ${HTTPS_HINT}.`);
    console.error('    It often refuses only SOME requests, so retrying can appear to work.');
    console.error('    The site owner can resolve it with the `cl_api_is_ssl` filter.\n');
    return 1;
  }
  if (me.status === 401 || me.status === 403) {
    // By code: re-copying a key made before roles, or one whose person may not use the api, never works.
    const code = me.body?.code;
    if (code === 'cl_api_key_before_roles') {
      console.error('  ✗ this key was made before the store had roles, and it is refused for good (401 cl_api_key_before_roles).');
      console.error('    Make a new one in wp-admin: CodBrand → My AI assistant (your own key), or CodBrand → API keys.\n');
    } else if (code === 'cl_api_person_not_allowed') {
      console.error('  ✗ the key is right, but its person may not use the API (403 cl_api_person_not_allowed).');
      console.error('    The shop\'s CodBrand Admin gives that person\'s role the permission "Use the api" in CodBrand → Roles.\n');
    } else {
      console.error(`  ✗ the key was rejected (HTTP ${me.status}${code ? ` ${code}` : ''}).`);
      console.error('    Check it was copied whole — a key is shown once, at creation.\n');
    }
    return 1;
  }
  if (me.status === 404) {
    console.error('  ✗ no CodBrand API at this URL.');
    console.error('    This skill only works on a WordPress site running that plugin —');
    console.error('    not on Shopify, plain WooCommerce, or plain WordPress.\n');
    return 1;
  }
  if (me.status !== 200 || !me.body) {
    console.error(`  ✗ unexpected reply (HTTP ${me.status}). Is the site up?\n`);
    return 1;
  }

  line(true, 'API answers, key accepted');

  /* /me's shape varies by plugin version, so look for the slug anywhere in the payload rather
     than assuming which key holds the resource list. */
  if (me.body.theme) {
    line(true, `theme: ${me.body.theme}`);
  }

  /*
   * PROBE each door — do not read the capability off `/me` alone.
   *
   * `/me` lists this key's own access types per resource, but it leaves out a resource the key holds
   * nothing on, and the HTTPS gate below can refuse a door after `/me` passed. An earlier version of this
   * script matched the slug against the `/me` payload and reported a door "✓" that then returned 403
   * on the first real call — which is how a build got all the way to phase 8 before discovering it
   * could not write a single menu link.
   *
   * A GET is the honest test: 200 means the key can actually open the door, 403 means the scope is
   * missing, 404 means the door is not there at all.
   */
  console.log('\nDoors this build needs — probed, not assumed:\n');
  const missing = [];
  const forbidden = [];
  // Tracked SEPARATELY from `forbidden`: an HTTPS refusal is not a scope problem and must not tell
  // the merchant to go get a permission. It still has to stop the build — see the STOP gate.
  const httpsRefused = [];

  for (const [slug, [fallback, why]] of Object.entries(NEEDED)) {
    const path = pathFor(slug, fallback, me.body.resources);
    const res = await call(`${path}?per_page=1`);
    /*
     * 400 COUNTS AS REACHABLE. Some doors cannot be listed blind — `menus/items` needs a `menu_id`,
     * because "every link in every menu" is not a question it answers — and replies
     * `cl_api_missing_param`. That is the handler talking, which means the request already cleared
     * auth and scope (a 403 fires before it). The probe asks "can this key open the door", not "is
     * this a valid call", so treating a 400 as failure would report a working door as broken.
     */
    if (res.status === 200 || res.status === 400) {
      line(true, path);
    } else if (isHttpsRefusal(res)) {
      line(false, `${path.padEnd(32)} — HTTPS gate refused it, not a scope problem. ${HTTPS_HINT}`);
      httpsRefused.push(path);
    } else if (res.status === 403) {
      line(false, `${path.padEnd(32)} — ${missingFor(res, 'this key has no access to it')}. ${why}`);
      forbidden.push(`${path}${missingFor(res, '') && ` — ${missingFor(res, '')}`}`);
    } else if (res.status === 404) {
      line(false, `${path.padEnd(32)} — door not found (HTTP 404). ${why}`);
      missing.push(path);
    } else {
      line(false, `${path.padEnd(32)} — HTTP ${res.status}. ${why}`);
      missing.push(path);
    }
  }

  await censusDesignSystems(call, me.body.resources);

  /* The shape of this build, echoed back so it is on the record and in front of the agent. */
  console.log('\nThis build:\n');
  // One tick, then indented continuations -- a tick per line reads as three separate findings.
  line(true, 'BUILD IN FULL — products, categories, pages, reviews, and every feature the');
  console.log('      archetype reaches for. All of it is placeholder the merchant then edits.');
  console.log('      Show them the feature checklist with those boxes already ticked, and');
  console.log('      never ask an open question about a feature.');
  line(true, `seller in ${country} — legal pages are built from this and from the market below`);
  line(true, market === country
    ? `customers in ${market} (same as the seller)`
    : `customers in ${market} — DIFFERENT from the seller, so consumer obligations follow ${market}`);
  console.log('    → legal pages are BUILT BY DEFAULT and the merchant may decline them. Draft them');
  console.log('      clearly marked as unverified, say what you do not know, and never claim');
  console.log('      compliance. A confident generic Terms page is worse than an empty one.');

  /* The nice-to-haves. Probed the same way, reported, never fatal. */
  console.log('\nDoors that are optional — a missing one narrows what you can promise, not whether you can start:\n');
  for (const [slug, spec] of Object.entries(OPTIONAL)) {
    const path = pathFor(slug, spec.path, me.body.resources);
    const why = spec.why;
    const res = spec.method === 'POST' ? await post(path, spec.body) : await call(`${path}?per_page=1`);
    if (res.status === 200 || res.status === 400) {
      line(true, path);
    } else if (isHttpsRefusal(res)) {
      line(false, `${path.padEnd(32)} — HTTPS gate refused it, not a scope problem. ${HTTPS_HINT}`);
    } else if (res.status === 403) {
      line(false, `${path.padEnd(32)} — ${missingFor(res, 'this key has no access to it')}. ${why}`);
    } else {
      line(false, `${path.padEnd(32)} — HTTP ${res.status}. ${why}`);
    }
  }

  /* Has this store been built before? The answer changes how much you may touch. */
  const bp = await call('store_blueprint');
  if (bp.status === 200) {
    const n = Array.isArray(bp.body) ? bp.body.length : (bp.body?.items?.length ?? 0);
    console.log('');
    line(true, `store_blueprint readable — ${n} existing version(s)`);
    if (n > 0) {
      console.log('    → this store has been built before. READ its applied blueprint before');
      console.log('      changing anything, and ask the scoping question first.');
    }
  }

  /* The companion renderer — a local check, not an API one, but a build stops dead without it. */
  console.log('');
  const companion = findCompanionSkill();
  line(!!companion, companion
    ? 'codbrand-content-builder installed — it renders the pages'
    : 'codbrand-content-builder NOT installed — required to build any page');
  /* Not required: only a merchant who sells a supplier's or another store's products needs it. But
   * without it phase 5b invents a catalogue they already have, with pictures of products they do not. */
  if (findCompanionSkill('codbrand-tools')) {
    line(true, 'codbrand-tools installed — it imports a supplier\'s or another store\'s products');
  } else {
    console.log('  ! codbrand-tools NOT installed — needed only if the merchant sells products from a supplier or');
    console.log('    another store: phase 5b imports those with it. Install it beside this skill before then.');
  }

  if (forbidden.length || missing.length || httpsRefused.length) {
    // NAME THE RIGHT CULPRIT. This said "This key cannot complete a build" for every failure kind,
    // including a pure HTTPS refusal where the key and its scopes are provably fine -- reported from
    // a live build on 20-09-2026, where it sent someone to re-issue a key that was never the problem.
    // A wrong diagnosis costs more than none: it gets acted on.
    const onlyHttps = httpsRefused.length && !forbidden.length && !missing.length;
    console.error(onlyHttps
      ? '\nSTOP. This store cannot be built yet — and it is NOT your key.'
      : '\nSTOP. This key cannot complete a build.');

    if (httpsRefused.length) {
      console.error('\nThe store refused these as non-HTTPS (403 cl_api_https_required):\n');
      for (const m of httpsRefused) console.error(`    • ${m}`);
      console.error('\nYour key is fine and its scopes are fine. It often refuses only SOME requests,');
      console.error('so a retry that appears to work has not fixed anything: a build makes hundreds of');
      console.error('calls and a fraction will fail part-way through, leaving half-written pages.');

      // WHICH of the two causes is it? They go to DIFFERENT PEOPLE, so guessing is worse than asking.
      // WordPress core's own UNAUTHENTICATED index answers it: `url` is the RAW `siteurl` option,
      // while `home` is home_url(), whose scheme core rewrites to https whenever is_ssl() is true
      // (wp-includes/link-template.php). So a store can report `home` as https and still hold a
      // stored http URL -- exactly the misconfiguration that looks healthy on every node that keeps
      // the scheme and refuses on the one that does not. `url` is the reliable signal.
      const origin = base.replace(/\/wp-json\/cl-api\/v1$/, '');
      let stored = null;
      try {
        const probe = await fetch(`${origin}/wp-json/`);
        if (probe.ok) {
          const b = await probe.json();
          stored = { wpAddress: String(b.url || ''), siteAddress: String(b.home || '') };
        }
      } catch { /* leave it null and say so, rather than naming a cause we did not establish */ }

      if (stored && !stored.wpAddress.startsWith('https://')) {
        console.error("\n  CAUSE — the store's own WordPress URL is on http. THE MERCHANT FIXES THIS:\n");
        console.error(`      WordPress Address (URL) is ${stored.wpAddress}`);
        console.error('      Settings → General → set it to https://… and Save.');
        console.error('\n  One setting, correct regardless of this error. Until it changes the plugin');
        console.error('  cannot tell a real https request from a plain one. The Site Address above it');
        console.error(`  may already read ${stored.siteAddress} — core rewrites THAT one on the fly, so`);
        console.error('  it hides the problem rather than showing it. Trust the WordPress Address.');
      } else if (stored) {
        console.error('\n  CAUSE — the HOST drops the TLS scheme on some requests. NOT THE MERCHANT:\n');
        console.error(`      Both WordPress URLs are correct (${stored.wpAddress}).`);
        console.error('      So the store is configured right and the refusals come from in front of');
        console.error('      it: a front-end terminating TLS, then handing PHP a request that looks plain.');
        console.error('\n  This goes to the HOST. If responses carry a node id header (Hostinger sends');
        console.error('  x-hcdn-request-id), capture it on several failures and several successes — the');
        console.error('  failures usually all come from one node, which names the fault precisely enough');
        console.error('  for support to act on.');
      } else {
        console.error("\n  Could not read the site's own WordPress URLs to tell the two causes apart.");
        console.error('  Check Settings → General first: if the WordPress Address is on http that is the');
        console.error('  cause and the merchant fixes it. If it is https, the host is dropping the scheme.');
      }
      console.error('\n  Last resort only, and it trades the check away rather than fixing it: the site');
      console.error('  owner can force it with the `cl_api_is_ssl` filter.');
    }

    if (forbidden.length) {
      console.error('\nThe key has no access to:\n');
      for (const m of forbidden) console.error(`    • ${m}`);
      console.error('\nNothing is ticked on a key: a person\'s own key (CodBrand → My AI assistant) can do what');
      console.error('that person\'s CodBrand roles allow, a key made in CodBrand → API keys what its role allows.');
      console.error('Ask the shop\'s CodBrand Admin to give each permission named above in CodBrand → Roles, to');
      console.error('that role. It reaches the key on its next request: no new key is needed. (A key from');
      console.error('CodBrand → API keys kept to only some of its role\'s permissions is widened on its own form.)');
    }

    if (missing.length) {
      console.error('\nThese doors did not answer at all:\n');
      for (const m of missing) console.error(`    • ${m}`);
      console.error('\nThat usually means the plugin is older than this skill expects. Say so —');
      console.error('it is a different problem from a missing scope and has a different fix.');
    }

    console.error('\nDo not work around either — a half-built store is worse than none.\n');
    return 1;
  }

  /*
   * WRITE access is NOT proven above. A GET tells you the read scope is there; the write scope is a
   * separate grant, and probing it would mean creating something on the merchant's store. So say what
   * this check does and does not cover, rather than implying more than it tested.
   */
  console.log('\n  ! read access verified above; WRITE scopes are not probed — creating test rows on');
  console.log('    a merchant\'s store to check them would be worse than finding out on first use.');

  /*
   * Two things a build that is COPYING A REFERENCE SITE depends on. Both are stated here rather than
   * at the phase that needs them, for the same reason the companion-skill check is: a dependency
   * discovered at the phase that needs it has already cost the whole build.
   *
   * ⚠️ The browser requirement is ANNOUNCED, not detected — and the distinction is deliberate. This
   * is a bare-node script; it cannot see what tools the agent running it has. Printing a "✓" for
   * something untested is exactly the failure this file's own door-probe comment warns about, so it
   * asks instead of pretending. Answering it is the agent's job, honestly.
   */
  console.log('\nIf the merchant gave you a REFERENCE SITE to match:\n');
  console.log('  . capability comes from `settings_schema`, which ships beside `settings` on every');
  console.log('    design read — derive it there, never from a list carried in this skill.');
  console.log('    (references/reference-extraction.md → "Capability — ask the install")');
  console.log('  ? a BROWSER is required — measuring a reference means computed style on a rendered');
  console.log('    page, which this script cannot do and cannot detect that you can. If you have no');
  console.log('    browser, say so NOW: extract what static HTML gives (counts, order, labels), mark');
  console.log('    every computed-style row `unmeasurable`, and tell the merchant which parts of');
  console.log('    their reference went unchecked. An unmeasurable row never counts as a match.');

  /*
   * The live check (phase 10) drives a Chrome on this machine. Detected, not asked: it is a file on disk. Its absence
   * does not stop a build — joins.js pasted by hand into each page is the slower way — but it is said now, not at
   * the hand-over.
   */
  const browsers = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    `${process.env.LOCALAPPDATA || ''}/Google/Chrome/Application/chrome.exe`, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'].filter(Boolean);
  const chrome = browsers.find((p) => existsSync(p));
  console.log('\nThe live check (phase 10, scripts/live-check.mjs):\n');
  if (chrome) console.log(`  ✓ a browser it can drive: ${chrome}`);
  else {
    console.log('  ! no Chrome, Chromium or Edge found (set CHROME=<its path> if it is elsewhere): the live check will be');
    console.log('    joins.js pasted by hand into every page, at every width (references/spacing.md → "The check").');
  }

  if (!companion) {
    console.error('\nSTOP. The companion skill is missing.');
    console.error('This skill decides WHAT the store should be; `codbrand-content-builder` renders');
    console.error('the pages. Without it the build reaches the content phase and cannot continue.\n');
    console.error('Fetch it BESIDE this one, at the tag the store names for it (`GET /me` → `skills`), the way');
    console.error('SKILL.md fetched this skill — into the project you are working in, not the global folder:\n');
    console.error('    <the project you are working in>/.claude/skills/codbrand-content-builder/\n');
    console.error('Then run this preflight again.\n');
    return 1;
  }

  console.log('\nReady. Start at phase 0: read the store before deciding anything.\n');
  return 0;
}

const missingArgs = [];
if (!rawUrl || !apiKey) missingArgs.push('<site-url> and <api-key>');
if (!country) missingArgs.push('--country=<where the SELLER is>');
if (!market) missingArgs.push('--market=<where the CUSTOMER is>');

if (missingArgs.length) {
  console.error('\nusage: node preflight.mjs <site-url> <api-key> --country=<CC> --market=<CC>\n');
  console.error('missing:');
  for (const m of missingArgs) console.error(`  • ${m}`);
  console.error('\nNone of these is inferable, which is why the script refuses rather than guessing:');
  console.error('  --country  where the SELLER is.');
  console.error('  --market   where the CUSTOMER is. Separate on purpose: consumer obligations follow');
  console.error('             the customer, so collapsing the two silently picks the wrong');
  console.error('             jurisdiction for a cross-border seller. Pass the same value twice when');
  console.error('             they match.\n');
  process.exitCode = 1;
} else {
  const base = rawUrl.replace(/\/+$/, '').replace(/\/wp-json.*$/, '') + '/wp-json/cl-api/v1';
  main(base)
    .then((code) => { process.exitCode = code; })
    .catch((err) => {
      console.error(`\n  ✗ could not reach the site: ${err.message}`);
      console.error('    Check the URL, and that the site is reachable from this machine.\n');
      process.exitCode = 1;
    });
}
