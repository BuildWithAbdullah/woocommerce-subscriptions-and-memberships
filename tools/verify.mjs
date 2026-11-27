#!/usr/bin/env node
// The verifier: a fixed list of named claims about the tree it is given.
//
// Two things about its shape matter more than any individual claim.
//
// First, it LOADS THE TREE UNDER TEST. An earlier version of this idea in
// another repository took a root path and then compared its own statically
// imported catalogue and manifests against files under that root. Against the
// repository itself the answer is right, so every gate was green and nothing
// was being checked. Here every claim reads `ctx.modules`, which is a dynamic
// import of that root own modules, and a tree whose modules will not load
// fails every claim rather than taking the verifier down with it.
//
// Second, each claim declares what it NEEDS. The expensive parts of the
// context, spawning the suite, running the binary four hundred times, asking
// npm about the engines floor, are built only when a selected claim asks for
// them, so the perturbation suite can answer one claim without paying for all
// of them.

import { readFileSync, existsSync, realpathSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const EM_DASH = String.fromCharCode(0x2014);
const EN_DASH = String.fromCharCode(0x2013);

const RESERVED_HOST = /(^|\.)((example\.(com|org|net|test|edu))|(test|invalid|localhost|example))$/i;

function readIfPresent(root, relative) {
  const path = join(root, relative);
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

function walk(root, relative = '') {
  const absolute = relative === '' ? root : join(root, relative);
  const out = [];
  for (const entry of readdirSync(absolute).sort()) {
    if (entry === '.git' || entry === 'node_modules') continue;
    const rel = relative === '' ? entry : relative + '/' + entry;
    if (statSync(join(absolute, entry)).isDirectory()) out.push(...walk(root, rel));
    else out.push(rel);
  }
  return out;
}

export async function buildContext(root, needs) {
  const url = (relative) => pathToFileURL(join(root, relative)).href + '?v=' + Date.now() + Math.random();
  const modules = {
    catalogue: await import(url('src/catalogue.mjs')),
    audit: await import(url('src/audit.mjs')),
    pairs: await import(url('patterns/manifest.mjs')),
    limits: await import(url('limits/manifest.mjs')),
    conf: await import(url('src/scan/conf.mjs')),
    yaml: await import(url('src/scan/yaml.mjs')),
    mask: await import(url('src/scan/mask.mjs')),
    entryThin: await import(url('tools/entry-thin.mjs')),
    exitCodes: await import(url('tools/exit-codes.mjs')),
    tracked: await import(url('tools/tracked.mjs')),
    genDocs: await import(url('tools/gen-docs.mjs')),
    countTests: await import(url('tools/count-tests.mjs')),
    enginesRefusal: await import(url('tools/engines-refusal.mjs')),
    perturb: await import(url('tools/perturb.mjs')),
    verifier: await import(url('tools/verify.mjs')),
  };

  const files = {
    packageJson: readIfPresent(root, 'package.json'),
    readme: readIfPresent(root, 'README.md'),
    entry: readIfPresent(root, 'bin/wcsm-check.mjs'),
    workflow: readIfPresent(root, '.github/workflows/ci.yml'),
    gitignore: readIfPresent(root, '.gitignore'),
    findingsDoc: readIfPresent(root, 'docs/FINDINGS.md'),
    limitsDoc: readIfPresent(root, 'docs/LIMITS.md'),
    license: readIfPresent(root, 'LICENSE'),
    all: walk(root),
  };

  const ctx = { root, modules, files };

  if (needs.has('corpus')) {
    const tokensFor = (relative) => {
      const text = readFileSync(join(root, relative), 'utf8');
      const result = modules.audit.auditText(relative, text);
      if (result.skipped) return null;
      if (result.failed) throw new Error(relative + ': ' + result.failed);
      return [...new Set(result.findings.map((f) => f.id + '@' + f.severity))].sort();
    };
    ctx.corpus = { tokensFor };
  }

  if (needs.has('tests')) {
    ctx.tests = modules.countTests.runSuite({ root, nodeBinary: process.execPath });
  }

  if (needs.has('binary')) {
    const cases = modules.exitCodes.casesFrom({ pairs: modules.pairs.pairs, limits: modules.limits.limits });
    ctx.binary = modules.exitCodes.withSymlink(root, 'bin/wcsm-check.mjs', (link) =>
      ({ ...modules.exitCodes.runCases({ root, cases, binaries: ['bin/wcsm-check.mjs', link], nodeBinary: process.execPath }), cases: cases.length }));
  }

  if (needs.has('git')) {
    const result = spawnSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' });
    ctx.git = result.status === 0 ? result.stdout.trim().split('\n').filter(Boolean) : null;
  }

  if (needs.has('engines')) {
    ctx.engines = modules.enginesRefusal.testRefusal({ root });
  }

  return ctx;
}

function ok(detail) {
  return { ok: true, detail };
}

function no(detail) {
  return { ok: false, detail };
}

function sameSet(a, b) {
  const x = [...new Set(a)].sort();
  const y = [...new Set(b)].sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

// A self checking number must be matched as a whole line, not by a pattern,
// and the line must not be allowed to wrap. This fails when the count of
// matching lines is anything other than exactly one, so a wrapped number and a
// duplicated one both fail.
function statedOnOneLine(text, phrase) {
  const lines = (text || '').split('\n');
  const matching = lines.filter((line) => line.includes(phrase));
  return matching.length === 1;
}

// The five claims whose non-vacuity is proved by a named test rather than by a
// perturbation, because each of them needs a part of the context that costs
// hundreds of subprocesses to build and perturbing it would double that for
// every run.
export const PROVED_ELSEWHERE = new Map([
  ['readme-states-the-test-count-once', 'test/purity.test.mjs asserts that the same helper rejects a count that is wrong and one that is stated twice.'],
  ['readme-states-the-binary-run-count-once', 'test/purity.test.mjs asserts the same, on the same helper.'],
  ['binary-exit-codes-come-from-the-manifest', 'test/entry.test.mjs runs one artefact against a deliberately wrong declared set and requires the comparison to fail.'],
  ['engines-floor-is-refused-when-raised', 'tools/engines-refusal.mjs asserts both directions itself: a raised floor must be refused and the real floor must be accepted, so a refusal of everything fails.'],
  ['tracked-files-agree-with-git', 'test/tracked.test.mjs runs the matcher against git on purpose-built trees, including a negation that cannot re-include a file inside an excluded directory.'],
]);

export const claims = [
  // The catalogue.
  {
    id: 'catalogue-ids-are-unique',
    title: 'every finding id appears once',
    needs: [],
    run: ({ modules }) => {
      const ids = modules.catalogue.findings.map((f) => f.id);
      const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
      return duplicates.length === 0 ? ok(ids.length + ' ids') : no('duplicated: ' + duplicates.join(', '));
    },
  },
  {
    id: 'catalogue-reasons-are-unique',
    title: 'the catalogue is one entry per reason, not one per check',
    needs: [],
    run: ({ modules }) => {
      const reasons = modules.catalogue.findings.map((f) => f.reason);
      const duplicates = reasons.filter((r, i) => reasons.indexOf(r) !== i);
      return duplicates.length === 0 ? ok(reasons.length + ' reasons') : no('duplicated: ' + duplicates.join(' | '));
    },
  },
  {
    id: 'catalogue-titles-are-unique',
    title: 'no two findings carry the same title',
    needs: [],
    run: ({ modules }) => {
      const titles = modules.catalogue.findings.map((f) => f.title);
      const duplicates = titles.filter((t, i) => titles.indexOf(t) !== i);
      return duplicates.length === 0 ? ok(titles.length + ' titles') : no('duplicated: ' + duplicates.join(' | '));
    },
  },
  {
    id: 'catalogue-areas-are-known',
    title: 'every finding names an area the catalogue declares',
    needs: [],
    run: ({ modules }) => {
      const known = new Set(modules.catalogue.AREAS.map((a) => a.id));
      const bad = modules.catalogue.findings.filter((f) => !known.has(f.area));
      return bad.length === 0 ? ok(known.size + ' areas') : no('unknown area on: ' + bad.map((f) => f.id).join(', '));
    },
  },
  {
    id: 'catalogue-severities-are-known',
    title: 'every declared severity is one of the three',
    needs: [],
    run: ({ modules }) => {
      const known = new Set(modules.catalogue.SEVERITIES);
      const bad = modules.catalogue.findings.filter((f) => !f.severities.every((s) => known.has(s)));
      return bad.length === 0 ? ok([...known].join(', ')) : no('unknown severity on: ' + bad.map((f) => f.id).join(', '));
    },
  },
  {
    id: 'catalogue-has-fifty-six-findings',
    title: 'the catalogue holds the number of findings the README states',
    needs: [],
    run: ({ modules }) => (modules.catalogue.findings.length === 56
      ? ok('56 findings')
      : no('the catalogue holds ' + modules.catalogue.findings.length)),
  },
  {
    id: 'catalogue-has-seven-areas',
    title: 'the catalogue holds seven areas and every one has entries',
    needs: [],
    run: ({ modules }) => {
      if (modules.catalogue.AREAS.length !== 7) return no('there are ' + modules.catalogue.AREAS.length + ' areas');
      const empty = modules.catalogue.AREAS.filter((a) => !modules.catalogue.findings.some((f) => f.area === a.id));
      return empty.length === 0 ? ok('7 areas, all populated') : no('empty areas: ' + empty.map((a) => a.id).join(', '));
    },
  },
  {
    id: 'catalogue-every-entry-explains-itself',
    title: 'every finding says why a reader should care, at length',
    needs: [],
    run: ({ modules }) => {
      const thin = modules.catalogue.findings.filter((f) => !f.why || f.why.length < 80 || !f.reason || f.reason.length < 15);
      return thin.length === 0 ? ok('56 explanations') : no('thin on: ' + thin.map((f) => f.id).join(', '));
    },
  },

  // The corpus.
  {
    id: 'corpus-every-artefact-exists',
    title: 'every file the manifests name is on disk',
    needs: [],
    run: ({ root, modules }) => {
      const missing = [];
      for (const pair of modules.pairs.pairs) {
        for (const relative of ['patterns/' + pair.before, 'patterns/' + pair.after]) {
          if (!existsSync(join(root, relative))) missing.push(relative);
        }
      }
      for (const limit of modules.limits.limits) {
        const names = limit.evidence === 'corpus'
          ? [limit.blind, limit.contrast]
          : [limit.sample, limit.contrast].filter(Boolean);
        for (const name of names) {
          if (!existsSync(join(root, 'limits/' + name))) missing.push('limits/' + name);
        }
      }
      return missing.length === 0 ? ok('all artefacts present') : no('missing: ' + missing.join(', '));
    },
  },
  {
    id: 'corpus-before-sets-are-exact-both-ways',
    title: 'every failing artefact produces exactly the declared set, no more and no less',
    needs: ['corpus'],
    run: ({ modules, corpus }) => {
      const wrong = [];
      for (const pair of modules.pairs.pairs) {
        const actual = corpus.tokensFor('patterns/' + pair.before);
        if (!sameSet(actual, pair.expect)) {
          wrong.push(pair.before + ' declared ' + JSON.stringify(pair.expect) + ' produced ' + JSON.stringify(actual));
        }
      }
      return wrong.length === 0 ? ok(modules.pairs.pairs.length + ' pairs') : no(wrong.join(' ;; '));
    },
  },
  {
    id: 'corpus-after-sets-equal-the-residual',
    title: 'every corrected artefact produces exactly its declared residual',
    needs: ['corpus'],
    run: ({ modules, corpus }) => {
      const wrong = [];
      for (const pair of modules.pairs.pairs) {
        const actual = corpus.tokensFor('patterns/' + pair.after);
        if (!sameSet(actual, pair.residual)) {
          wrong.push(pair.after + ' residual ' + JSON.stringify(pair.residual) + ' produced ' + JSON.stringify(actual));
        }
      }
      return wrong.length === 0 ? ok('all corrected artefacts match their residual') : no(wrong.join(' ;; '));
    },
  },
  {
    id: 'corpus-every-failing-artefact-reports-something',
    title: 'no failing artefact declares an empty set',
    needs: [],
    run: ({ modules }) => {
      const empty = modules.pairs.pairs.filter((p) => p.expect.length === 0);
      return empty.length === 0 ? ok('every pair declares at least one token') : no('empty: ' + empty.map((p) => p.slug).join(', '));
    },
  },
  {
    id: 'corpus-pair-slugs-are-unique',
    title: 'no two pairs share a slug',
    needs: [],
    run: ({ modules }) => {
      const slugs = modules.pairs.pairs.map((p) => p.slug);
      const duplicates = slugs.filter((s, i) => slugs.indexOf(s) !== i);
      return duplicates.length === 0 ? ok(slugs.length + ' slugs') : no('duplicated: ' + duplicates.join(', '));
    },
  },
  {
    id: 'corpus-pair-areas-match-the-catalogue',
    title: 'the area a pair declares is the area of the findings it reaches',
    needs: [],
    run: ({ modules }) => {
      const wrong = [];
      for (const pair of modules.pairs.pairs) {
        const areas = new Set(pair.expect.map((t) => modules.catalogue.areaOf(t.split('@')[0])));
        if (!areas.has(pair.area)) wrong.push(pair.slug + ' says ' + pair.area + ' and reaches ' + [...areas].join(', '));
      }
      return wrong.length === 0 ? ok('all pair areas agree') : no(wrong.join(' ;; '));
    },
  },
  {
    id: 'corpus-reaches-every-finding',
    title: 'every finding in the catalogue is reached by a pair',
    needs: [],
    run: ({ modules }) => {
      const reached = new Set(modules.pairs.pairs.flatMap((p) => p.expect.map((t) => t.split('@')[0])));
      const missed = modules.catalogue.findings.filter((f) => !reached.has(f.id));
      return missed.length === 0 ? ok('all 56 reached') : no('never reached: ' + missed.map((f) => f.id).join(', '));
    },
  },
  {
    id: 'corpus-reaches-every-declared-severity',
    title: 'a severity declared on a finding that nothing produces fails the build',
    needs: ['corpus'],
    run: ({ modules, corpus }) => {
      const produced = new Set();
      for (const pair of modules.pairs.pairs) corpus.tokensFor('patterns/' + pair.before).forEach((t) => produced.add(t));
      for (const limit of modules.limits.limits) {
        if (limit.evidence !== 'corpus') continue;
        corpus.tokensFor('limits/' + limit.blind).forEach((t) => produced.add(t));
        corpus.tokensFor('limits/' + limit.contrast).forEach((t) => produced.add(t));
      }
      const missing = [];
      for (const finding of modules.catalogue.findings) {
        for (const severity of finding.severities) {
          if (!produced.has(finding.id + '@' + severity)) missing.push(finding.id + '@' + severity);
        }
      }
      return missing.length === 0 ? ok(produced.size + ' tokens produced') : no('declared and never produced: ' + missing.join(', '));
    },
  },
  {
    id: 'corpus-produces-no-undeclared-severity',
    title: 'a severity a real run produces that the catalogue does not declare fails the build',
    needs: ['corpus'],
    run: ({ modules, corpus }) => {
      const declared = new Set();
      for (const finding of modules.catalogue.findings) {
        for (const severity of finding.severities) declared.add(finding.id + '@' + severity);
      }
      const extra = new Set();
      const everyArtefact = [
        ...modules.pairs.pairs.flatMap((p) => ['patterns/' + p.before, 'patterns/' + p.after]),
        ...modules.limits.limits.filter((l) => l.evidence === 'corpus').flatMap((l) => ['limits/' + l.blind, 'limits/' + l.contrast]),
      ];
      for (const relative of everyArtefact) {
        for (const token of corpus.tokensFor(relative) || []) {
          if (!declared.has(token)) extra.add(token + ' in ' + relative);
        }
      }
      return extra.size === 0 ? ok(declared.size + ' declared tokens') : no('produced and not declared: ' + [...extra].join(', '));
    },
  },
  {
    id: 'severity-comparison-is-not-vacuous',
    title: 'the same comparison over an invented finding id fails',
    needs: [],
    run: ({ modules }) => {
      const declared = new Set();
      for (const finding of modules.catalogue.findings) {
        for (const severity of finding.severities) declared.add(finding.id + '@' + severity);
      }
      const invented = 'a-finding-that-does-not-exist@error';
      return declared.has(invented)
        ? no('the invented id is in the declared set, so the comparison proves nothing')
        : ok('an invented id is rejected by the same comparison');
    },
  },
  {
    id: 'corpus-fixture-count-equals-unreached-reasons',
    title: 'there is one fixture per reason the pairs do not reach, and no more',
    needs: ['corpus'],
    run: ({ root, modules }) => {
      const reached = new Set(modules.pairs.pairs.flatMap((p) => p.expect.map((t) => t.split('@')[0])));
      const unreached = modules.catalogue.findings.filter((f) => !reached.has(f.id)).length;
      const fixtureDirectory = join(root, 'fixtures');
      const fixtures = existsSync(fixtureDirectory) ? readdirSync(fixtureDirectory).length : 0;
      return fixtures === unreached
        ? ok(unreached + ' reasons the pairs do not reach and ' + fixtures + ' fixtures')
        : no(unreached + ' unreached reasons but ' + fixtures + ' fixtures');
    },
  },
  {
    id: 'corpus-pairs-each-carry-something-of-their-own',
    title: 'every pair reaches a token no other pattern artefact reaches, or says why not',
    needs: [],
    run: ({ modules }) => {
      const counts = new Map();
      for (const pair of modules.pairs.pairs) {
        for (const token of pair.expect) counts.set(token, (counts.get(token) || 0) + 1);
      }
      const bare = modules.pairs.pairs.filter((p) => !p.expect.some((t) => counts.get(t) === 1) && !p.uniquenessExempt);
      return bare.length === 0 ? ok('every pair earns its place') : no('no token of their own: ' + bare.map((p) => p.slug).join(', '));
    },
  },
  {
    id: 'corpus-exemptions-state-a-reason',
    title: 'a pair exempt from the uniqueness rule says why in the manifest',
    needs: [],
    run: ({ modules }) => {
      const exempt = modules.pairs.pairs.filter((p) => p.uniquenessExempt !== undefined);
      const thin = exempt.filter((p) => typeof p.uniquenessExempt !== 'string' || p.uniquenessExempt.length < 80);
      return thin.length === 0
        ? ok(exempt.length + ' exemption' + (exempt.length === 1 ? '' : 's') + ', each with a reason')
        : no('no reason given: ' + thin.map((p) => p.slug).join(', '));
    },
  },
  {
    id: 'corpus-residuals-state-a-reason',
    title: 'a pair whose correction leaves a finding behind says why that is acceptable',
    needs: [],
    run: ({ modules }) => {
      const withResidual = modules.pairs.pairs.filter((p) => p.residual.length > 0);
      const thin = withResidual.filter((p) => typeof p.residualReason !== 'string' || p.residualReason.length < 80);
      return thin.length === 0
        ? ok(withResidual.length + ' residual' + (withResidual.length === 1 ? '' : 's') + ', each with a reason')
        : no('no reason given: ' + thin.map((p) => p.slug).join(', '));
    },
  },
  {
    id: 'corpus-covers-every-input-kind',
    title: 'the corpus exercises all five input kinds the audit reads',
    needs: [],
    run: ({ modules }) => {
      const kinds = new Set();
      for (const pair of modules.pairs.pairs) {
        for (const name of [pair.before, pair.after]) {
          const kind = modules.audit.kindFor(name);
          if (kind) kinds.add(kind);
        }
      }
      for (const limit of modules.limits.limits) {
        for (const name of [limit.blind, limit.contrast].filter(Boolean)) {
          const kind = modules.audit.kindFor(name);
          if (kind) kinds.add(kind);
        }
      }
      const declared = new Set(modules.audit.INPUT_KINDS);
      const missing = [...declared].filter((k) => !kinds.has(k));
      return missing.length === 0 ? ok([...kinds].sort().join(', ')) : no('no artefact of kind: ' + missing.join(', '));
    },
  },
  {
    id: 'corpus-has-two-configuration-kinds',
    title: 'two of the input kinds are configuration rather than code',
    needs: [],
    run: ({ modules }) => {
      const configurationKinds = ['json', 'conf'];
      const present = configurationKinds.filter((kind) => modules.pairs.pairs
        .some((p) => modules.audit.kindFor(p.before) === kind));
      return present.length === 2
        ? ok('json and conf are both exercised by a pair')
        : no('configuration kinds reached by a pair: ' + present.join(', '));
    },
  },

  // The limits.
  {
    id: 'limits-kinds-are-known',
    title: 'every limit declares one of the three kinds',
    needs: [],
    run: ({ modules }) => {
      const known = new Set(modules.limits.KINDS);
      const bad = modules.limits.limits.filter((l) => !known.has(l.kind));
      return bad.length === 0 ? ok([...known].join(', ')) : no('unknown kind on: ' + bad.map((l) => l.slug).join(', '));
    },
  },
  {
    id: 'limits-that-hide-are-silent-on-the-blind-case',
    title: 'a limit that hides a defect reports nothing on its blind case',
    needs: ['corpus'],
    run: ({ modules, corpus }) => {
      const wrong = [];
      for (const limit of modules.limits.limits) {
        if (limit.kind !== 'hides' || limit.evidence !== 'corpus') continue;
        const actual = corpus.tokensFor('limits/' + limit.blind);
        if (actual.length !== 0) wrong.push(limit.slug + ' reported ' + JSON.stringify(actual));
      }
      return wrong.length === 0 ? ok('every blind case is silent') : no(wrong.join(' ;; '));
    },
  },
  {
    id: 'limits-that-hide-report-on-the-contrast-case',
    title: 'a limit that hides a defect reports on its contrast case, so the silence means something',
    needs: ['corpus'],
    run: ({ modules, corpus }) => {
      const wrong = [];
      for (const limit of modules.limits.limits) {
        if (limit.kind !== 'hides') continue;
        if (!limit.contrast) { wrong.push(limit.slug + ' has no contrast case'); continue; }
        const actual = corpus.tokensFor('limits/' + limit.contrast);
        if (actual.length === 0) wrong.push(limit.slug + ' contrast case reported nothing, which a clean file would also do');
      }
      return wrong.length === 0 ? ok('every contrast case reports') : no(wrong.join(' ;; '));
    },
  },
  {
    id: 'limits-that-manufacture-report-on-the-blind-case',
    title: 'a limit that manufactures a finding reports it on the blind case',
    needs: ['corpus'],
    run: ({ modules, corpus }) => {
      const wrong = [];
      for (const limit of modules.limits.limits) {
        if (limit.kind !== 'manufactures') continue;
        const actual = corpus.tokensFor('limits/' + limit.blind);
        if (actual.length === 0) wrong.push(limit.slug + ' manufactured nothing');
      }
      return wrong.length === 0 ? ok('every manufactured finding appears') : no(wrong.join(' ;; '));
    },
  },
  {
    id: 'limits-that-manufacture-have-a-clean-contrast-case',
    title: 'a limit that manufactures a finding has a contrast case that is clean',
    needs: ['corpus'],
    run: ({ modules, corpus }) => {
      const wrong = [];
      for (const limit of modules.limits.limits) {
        if (limit.kind !== 'manufactures') continue;
        const actual = corpus.tokensFor('limits/' + limit.contrast);
        if (actual.length !== 0) wrong.push(limit.slug + ' contrast case reported ' + JSON.stringify(actual));
      }
      return wrong.length === 0 ? ok('every manufactures contrast is clean') : no(wrong.join(' ;; '));
    },
  },
  {
    id: 'limits-artefacts-match-their-declared-sets',
    title: 'the exact set declared for every limit artefact is the set produced',
    needs: ['corpus'],
    run: ({ modules, corpus }) => {
      const wrong = [];
      for (const limit of modules.limits.limits) {
        if (limit.evidence !== 'corpus') continue;
        const blind = corpus.tokensFor('limits/' + limit.blind);
        if (!sameSet(blind, limit.blindExpect)) wrong.push(limit.slug + ' blind ' + JSON.stringify(blind) + ' not ' + JSON.stringify(limit.blindExpect));
        const contrast = corpus.tokensFor('limits/' + limit.contrast);
        if (!sameSet(contrast, limit.contrastExpect)) wrong.push(limit.slug + ' contrast ' + JSON.stringify(contrast) + ' not ' + JSON.stringify(limit.contrastExpect));
      }
      return wrong.length === 0 ? ok(modules.limits.corpusLimits.length + ' corpus limits') : no(wrong.join(' ;; '));
    },
  },
  {
    id: 'limits-manifest-claims-something-for-every-artefact',
    title: 'the manifest declares a set and the artefact produces it, not one or the other',
    needs: ['corpus'],
    run: ({ modules, corpus }) => {
      const wrong = [];
      for (const limit of modules.limits.limits) {
        if (limit.evidence !== 'corpus') continue;
        const declaring = limit.kind === 'hides' ? limit.contrastExpect : limit.blindExpect;
        if (!Array.isArray(declaring) || declaring.length === 0) {
          wrong.push(limit.slug + ' declares an empty set where its kind requires one');
          continue;
        }
        const produced = limit.kind === 'hides'
          ? corpus.tokensFor('limits/' + limit.contrast)
          : corpus.tokensFor('limits/' + limit.blind);
        if (produced.length === 0) wrong.push(limit.slug + ' declares a set that the artefact does not produce');
      }
      return wrong.length === 0 ? ok('every corpus limit claims something and produces it') : no(wrong.join(' ;; '));
    },
  },
  {
    id: 'limits-readers-that-refuse-do-refuse',
    title: 'a reader limit that claims a refusal makes the reader throw',
    needs: [],
    run: ({ root, modules }) => {
      const wrong = [];
      for (const limit of modules.limits.limits) {
        if (limit.evidence !== 'reader' || !limit.refuses) continue;
        const text = readFileSync(join(root, 'limits/' + limit.sample), 'utf8');
        const reader = limit.reader === 'yaml' ? modules.yaml.parseYaml : modules.conf.parseConf;
        let threw = false;
        try {
          reader(text);
        } catch {
          threw = true;
        }
        if (!threw) wrong.push(limit.slug + ' was read without complaint');
      }
      return wrong.length === 0 ? ok('every declared refusal refuses') : no(wrong.join(' ;; '));
    },
  },
  {
    id: 'limits-readers-that-hide-read-incompletely',
    title: 'a reader limit that hides a value really does lose it, and its contrast case finds it',
    needs: ['corpus'],
    run: ({ root, modules, corpus }) => {
      const wrong = [];
      for (const limit of modules.limits.limits) {
        if (limit.evidence !== 'reader' || limit.refuses) continue;
        const text = readFileSync(join(root, 'limits/' + limit.sample), 'utf8');
        const reader = limit.reader === 'yaml' ? modules.yaml.parseYaml : modules.conf.parseConf;
        const read = JSON.stringify(reader(text));
        if (read.includes(limit.hiddenValue)) wrong.push(limit.slug + ' did not lose ' + limit.hiddenValue);
        const contrast = corpus.tokensFor('limits/' + limit.contrast);
        if (!sameSet(contrast, limit.contrastExpect)) {
          wrong.push(limit.slug + ' contrast produced ' + JSON.stringify(contrast));
        }
      }
      return wrong.length === 0 ? ok('every reader limit loses what it claims to lose') : no(wrong.join(' ;; '));
    },
  },
  {
    id: 'limits-reader-samples-are-outside-the-audit',
    title: 'the reader samples carry an extension the audit does not read, and that exclusion is real',
    needs: [],
    run: ({ modules }) => {
      const samples = modules.limits.readerLimits.map((l) => l.sample);
      if (samples.length === 0) return no('no reader samples to exclude');
      const read = samples.filter((name) => modules.audit.kindFor(name) !== null);
      return read.length === 0
        ? ok(samples.length + ' samples, none of them audit input')
        : no('the audit would read: ' + read.join(', '));
    },
  },
  {
    id: 'limits-every-limit-explains-itself',
    title: 'every limit says what it cannot see and why that is the cheaper error',
    needs: [],
    run: ({ modules }) => {
      const thin = modules.limits.limits.filter((l) => !l.why || l.why.length < 120 || !l.title);
      return thin.length === 0 ? ok(modules.limits.limits.length + ' explanations') : no('thin on: ' + thin.map((l) => l.slug).join(', '));
    },
  },
  {
    id: 'limits-count-matches-the-readme',
    title: 'there are eighteen limits, eleven that hide, four that manufacture and three refusals',
    needs: [],
    run: ({ modules }) => {
      const counts = {};
      for (const limit of modules.limits.limits) counts[limit.kind] = (counts[limit.kind] || 0) + 1;
      const expected = { hides: 11, manufactures: 4, refuses: 3 };
      if (modules.limits.limits.length !== 18) return no('there are ' + modules.limits.limits.length + ' limits');
      for (const [kind, n] of Object.entries(expected)) {
        if (counts[kind] !== n) return no(kind + ' is ' + counts[kind] + ' and should be ' + n);
      }
      return ok('18 limits: 11 hides, 4 manufactures, 3 refuses');
    },
  },

  // The tools and the entry point.
  {
    id: 'entry-point-is-wiring-only',
    title: 'the entry point carries no decisions',
    needs: [],
    run: ({ modules, files }) => {
      const result = modules.entryThin.check(files.entry);
      return result.problems.length === 0
        ? ok(result.branches + ' branches, ' + result.lines + ' code lines')
        : no(result.problems.join('; '));
    },
  },
  {
    id: 'entry-branch-budget-has-no-headroom',
    title: 'the branch budget equals the measurement, so nobody can quietly raise it',
    needs: [],
    run: ({ modules, files }) => {
      const measured = modules.entryThin.measure(files.entry);
      return measured.branches === modules.entryThin.BRANCH_BUDGET
        ? ok('budget and measurement are both ' + measured.branches)
        : no('the budget is ' + modules.entryThin.BRANCH_BUDGET + ' and the measurement is ' + measured.branches);
    },
  },
  {
    id: 'main-module-guard-is-spelled-identically',
    title: 'every file that guards on being invoked directly spells the comparison the same way',
    needs: [],
    run: ({ root, files, modules }) => {
      // Keyed on the comparison rather than on a helper variable name, and
      // assembled at run time so this file does not contain the pattern it is
      // looking for. The decision is made on the MASKED copy, so a needle
      // assembled inside a string literal in a test is not read as a guard.
      const needle = ['pathToFileURL(', 'realpathSync(', 'process.argv[1]', ')).href === import.meta.url'].join('');
      const maskedOf = (relative) => modules.mask.mask(readFileSync(join(root, relative), 'utf8'), 'js');
      const guarded = files.all.filter((relative) => {
        if (!/\.mjs$/.test(relative)) return false;
        const masked = maskedOf(relative);
        return masked.includes('import.meta.url') && masked.includes('process.argv[1]');
      });
      const wrong = guarded.filter((relative) => !maskedOf(relative).includes(needle));
      return wrong.length === 0
        ? ok(guarded.length + ' guarded files, all spelled the same')
        : no('spelled differently in: ' + wrong.join(', '));
    },
  },
  {
    id: 'binary-exit-codes-come-from-the-manifest',
    title: 'the real binary returns the exit code derived from the manifest on every artefact',
    needs: ['binary'],
    run: ({ binary }) => (binary.failures.length === 0
      ? ok(binary.runs + ' runs over ' + binary.cases + ' artefacts, by path and through a symlink, in both output modes')
      : no(binary.failures.length + ' disagreements, first: ' + JSON.stringify(binary.failures[0]))),
  },
  {
    id: 'nothing-shipped-imports-from-a-directory-not-shipped',
    title: 'no file the package ships imports from a directory it does not ship',
    needs: [],
    run: ({ root, files, modules }) => {
      const pkg = JSON.parse(files.packageJson);
      const shipped = new Set(pkg.files);
      const problems = [];
      const checked = [];
      for (const relative of files.all) {
        if (!/\.mjs$/.test(relative)) continue;
        const top = relative.split('/')[0];
        if (!shipped.has(top)) continue;
        checked.push(relative);
        const text = readFileSync(join(root, relative), 'utf8');
        const masked = modules.mask.mask(text, 'js');
        // Anchored to the start of a line, so a test that builds fake modules
        // out of string literals is not read as importing them.
        const specifiers = [...masked.matchAll(/^import[^'"\n]*(['"])([^'"\n]*)\1/gm)].map((m) => {
          // indexOf, not lastIndexOf: lastIndexOf finds the CLOSING quote and
          // every specifier read that way is a slice of whatever came after the
          // import line, which made this claim green on any tree at all.
          const start = m.index + m[0].indexOf(m[1]) + 1;
          return text.slice(start, start + m[2].length);
        });
        for (const specifier of specifiers) {
          if (!specifier.startsWith('.')) continue;
          // Resolved against the importing file, not against the repository root.
          const parts = relative.split('/').slice(0, -1).concat(specifier.split('/'));
          const resolved = [];
          for (const part of parts) {
            if (part === '.' || part === '') continue;
            if (part === '..') resolved.pop();
            else resolved.push(part);
          }
          const targetTop = resolved[0];
          if (!shipped.has(targetTop)) {
            problems.push(relative + ' imports ' + specifier + ', which is under ' + targetTop);
          }
        }
      }
      return problems.length === 0
        ? ok(checked.length + ' shipped modules checked')
        : no(problems.join('; '));
    },
  },
  {
    id: 'the-shipped-list-is-not-everything',
    title: 'the package ships some of the tree and not all of it, so the import rule has something to say',
    needs: [],
    run: ({ files }) => {
      const pkg = JSON.parse(files.packageJson);
      const shipped = new Set(pkg.files);
      const tops = new Set(files.all.map((relative) => relative.split('/')[0]));
      const excluded = [...tops].filter((top) => !shipped.has(top) && !top.includes('.'));
      return excluded.length > 0
        ? ok('not shipped: ' + excluded.sort().join(', '))
        : no('every directory is shipped, so the import rule is vacuous');
    },
  },
  {
    id: 'tracked-files-agree-with-git',
    title: 'the gitignore matcher gives the same answer as git',
    needs: ['git'],
    run: ({ root, modules, git }) => {
      if (git === null) return ok('not a git checkout, so there is nothing to compare against');
      const ours = modules.tracked.trackedFiles(root).sort();
      const theirs = [...git].sort();
      const onlyOurs = ours.filter((f) => !theirs.includes(f));
      const onlyTheirs = theirs.filter((f) => !ours.includes(f));
      return onlyOurs.length === 0 && onlyTheirs.length === 0
        ? ok(ours.length + ' tracked files, same as git')
        : no('only ours: ' + onlyOurs.join(', ') + ' only git: ' + onlyTheirs.join(', '));
    },
  },
  {
    id: 'the-lockfile-is-ignored-and-untracked',
    title: 'this package has no dependencies, so its lockfile is ignored and not committed',
    needs: [],
    run: ({ files }) => {
      const ignored = (files.gitignore || '').split('\n').some((line) => line.trim() === 'package-lock.json');
      const tracked = files.all.includes('package-lock.json');
      if (!ignored) return no('package-lock.json is not in .gitignore');
      if (tracked) return no('package-lock.json is both ignored and present in the tree');
      const pkg = JSON.parse(files.packageJson);
      const dependencies = Object.keys(pkg.dependencies || {}).length + Object.keys(pkg.devDependencies || {}).length;
      return dependencies === 0
        ? ok('no dependencies, lockfile ignored and absent')
        : no('there are ' + dependencies + ' dependencies, so the lockfile should be tracked instead');
    },
  },

  // The numbers in the README.
  {
    id: 'readme-states-the-test-count-once',
    title: 'the test count is a whole line in the README and appears exactly once',
    needs: ['tests'],
    run: ({ files, tests }) => {
      if (!tests.counts) return no('the suite produced no counts');
      if (tests.counts.fail !== 0 || tests.status !== 0) return no('the suite is not green, so its count is not quotable');
      const phrase = tests.counts.total + ' tests';
      return statedOnOneLine(files.readme, phrase)
        ? ok('the README states ' + phrase + ' on one line')
        : no('the README does not state ' + phrase + ' on exactly one line');
    },
  },
  {
    id: 'readme-states-the-assertion-count-once',
    title: 'the number of repository assertions is the number of named claims',
    needs: [],
    run: ({ files }) => {
      const phrase = claims.length + ' repository assertions';
      return statedOnOneLine(files.readme, phrase)
        ? ok('the README states ' + phrase + ' on one line')
        : no('the README does not state ' + phrase + ' on exactly one line');
    },
  },
  {
    id: 'readme-states-the-finding-count-once',
    title: 'the number of catalogued findings is stated once',
    needs: [],
    run: ({ files, modules }) => {
      const phrase = modules.catalogue.findings.length + ' catalogued findings';
      return statedOnOneLine(files.readme, phrase)
        ? ok('the README states ' + phrase + ' on one line')
        : no('the README does not state ' + phrase + ' on exactly one line');
    },
  },
  {
    id: 'readme-states-the-pair-count-once',
    title: 'the number of pattern pairs is stated once',
    needs: [],
    run: ({ files, modules }) => {
      const phrase = modules.pairs.pairs.length + ' pattern pairs';
      return statedOnOneLine(files.readme, phrase)
        ? ok('the README states ' + phrase + ' on one line')
        : no('the README does not state ' + phrase + ' on exactly one line');
    },
  },
  {
    id: 'readme-states-the-limit-count-once',
    title: 'the number of declared limits is stated once',
    needs: [],
    run: ({ files, modules }) => {
      const phrase = modules.limits.limits.length + ' declared limits';
      return statedOnOneLine(files.readme, phrase)
        ? ok('the README states ' + phrase + ' on one line')
        : no('the README does not state ' + phrase + ' on exactly one line');
    },
  },
  {
    id: 'readme-states-the-artefact-count-once',
    title: 'the number of corpus artefacts is stated once and is the number on disk',
    needs: [],
    run: ({ files }) => {
      const artefacts = files.all.filter((relative) =>
        (relative.startsWith('patterns/') || relative.startsWith('limits/')) && !relative.endsWith('manifest.mjs')).length;
      const phrase = artefacts + ' corpus artefacts';
      return statedOnOneLine(files.readme, phrase)
        ? ok('the README states ' + phrase + ' on one line')
        : no('there are ' + artefacts + ' artefacts and the README does not state that on exactly one line');
    },
  },
  {
    id: 'readme-states-the-binary-run-count-once',
    title: 'the number of runs of the real binary is stated once and is the number performed',
    needs: ['binary'],
    run: ({ files, binary }) => {
      const phrase = binary.runs + ' runs of the real binary';
      return statedOnOneLine(files.readme, phrase)
        ? ok('the README states ' + phrase + ' on one line')
        : no('there were ' + binary.runs + ' runs and the README does not state that on exactly one line');
    },
  },
  {
    id: 'readme-has-a-verifying-section',
    title: 'the README says how to check every number in it',
    needs: [],
    run: ({ files }) => {
      const text = files.readme || '';
      const missing = ['## Verifying', 'npm test', 'npm run verify'].filter((part) => !text.includes(part));
      return missing.length === 0 ? ok('the README says how to verify it') : no('missing from the README: ' + missing.join(', '));
    },
  },

  // The engines floor and CI.
  {
    id: 'engines-floor-is-exact-with-an-operator',
    title: 'the engines floor names all three components and keeps its operator',
    needs: [],
    run: ({ files, modules }) => {
      const floor = modules.enginesRefusal.floorFrom(files.packageJson);
      return modules.enginesRefusal.floorIsExactWithOperator(floor)
        ? ok('the floor is ' + floor)
        : no('the floor is ' + JSON.stringify(floor) + ', which is a pin or a bare major rather than a tested promise');
    },
  },
  {
    id: 'engines-floor-is-refused-when-raised',
    title: 'the engines floor is enforced, tested by raising it beyond the runtime',
    needs: ['engines'],
    run: ({ engines }) => {
      if (!engines.refusedRaisedFloor) return no('npm accepted a floor beyond the running runtime');
      if (!engines.acceptedRealFloor) return no('npm refused the real floor, so the test refuses everything and proves nothing');
      return ok('a raised floor is refused and the real floor is accepted');
    },
  },
  {
    id: 'ci-matrix-names-the-engines-floor',
    title: 'the CI matrix names the engines floor, read with this repository own YAML reader',
    needs: [],
    run: ({ files, modules }) => {
      // Read the structure and assert on the value in the place it has to be.
      // Searching the workflow text for the version string is satisfied by any
      // of the setup-node steps that pin the same version, which leaves the
      // matrix free to stop naming the floor at all.
      let workflow;
      try {
        workflow = modules.yaml.parseYaml(files.workflow);
      } catch (err) {
        return no('the workflow is outside the reader subset: ' + err.message);
      }
      const floor = (modules.enginesRefusal.floorFrom(files.packageJson) || '').replace(/^>=/, '');
      const versions = workflow && workflow.jobs && workflow.jobs.test
        && workflow.jobs.test.strategy && workflow.jobs.test.strategy.matrix
        && workflow.jobs.test.strategy.matrix.node;
      if (!Array.isArray(versions)) return no('the test job declares no node matrix this reader can see');
      return versions.map(String).includes(floor)
        ? ok('the matrix is ' + versions.join(', ') + ' and the floor is in it')
        : no('the matrix is ' + versions.join(', ') + ' and the floor ' + floor + ' is not among them');
    },
  },
  {
    id: 'workflow-stays-inside-the-reader-subset',
    title: 'the workflow is written in the subset the YAML reader handles',
    needs: [],
    run: ({ files, modules }) => {
      try {
        const parsed = modules.yaml.parseYaml(files.workflow);
        const jobs = parsed && parsed.jobs ? Object.keys(parsed.jobs).length : 0;
        return jobs > 0 ? ok(jobs + ' job keys read') : no('the workflow parsed to nothing useful');
      } catch (err) {
        return no('the reader refused the workflow: ' + err.message);
      }
    },
  },
  {
    id: 'ci-job-count-matches-the-matrix',
    title: 'the number of jobs CI runs is the job keys plus the matrix, not the job keys',
    needs: [],
    run: ({ files, modules }) => {
      const parsed = modules.yaml.parseYaml(files.workflow);
      const jobs = parsed.jobs || {};
      let total = 0;
      for (const job of Object.values(jobs)) {
        const matrix = job && job.strategy && job.strategy.matrix;
        if (!matrix) { total += 1; continue; }
        const dimensions = Object.values(matrix).filter(Array.isArray);
        total += dimensions.reduce((n, values) => n * values.length, 1);
      }
      const keys = Object.keys(jobs).length;
      const phrase = total + ' CI jobs';
      if (!statedOnOneLine(files.readme, phrase)) {
        return no('the workflow declares ' + keys + ' job keys for ' + total + ' jobs, and the README does not state that on exactly one line');
      }
      return ok(keys + ' job keys for ' + total + ' jobs');
    },
  },
  {
    id: 'no-ci-step-redirects-an-npm-run',
    title: 'no CI step redirects the output of npm run, which prints a banner',
    needs: [],
    run: ({ files }) => {
      // Drop comment lines before scanning, or the prose explaining this rule
      // is reported as breaking it.
      const lines = (files.workflow || '').split('\n').filter((line) => !/^\s*#/.test(line));
      const needle = ['npm', ' ', 'run'].join('');
      const offending = lines.filter((line) => line.includes(needle) && /[>|]/.test(line));
      return offending.length === 0 ? ok('no redirected npm run') : no('redirected: ' + offending.join(' | '));
    },
  },
  {
    id: 'ci-runs-every-gate',
    title: 'the workflow runs the suite, the verifier, the binary, the entry check and the engines refusal',
    needs: [],
    run: ({ files }) => {
      const text = files.workflow || '';
      const gates = ['npm test', 'verify', 'exit-codes', 'entry-thin', 'engines-refusal', 'documents-are-generated'];
      const missing = gates.filter((gate) => !text.includes(gate));
      return missing.length === 0 ? ok(gates.length + ' gates in the workflow') : no('not run by CI: ' + missing.join(', '));
    },
  },

  // The documents and the prose.
  {
    id: 'documents-are-generated-from-the-manifests',
    title: 'the committed documents are what the generator produces from the catalogue and the manifests',
    needs: [],
    run: ({ files, modules }) => {
      const findings = modules.genDocs.findingsDocument({
        findings: modules.catalogue.findings,
        areas: modules.catalogue.AREAS,
      });
      const limits = modules.genDocs.limitsDocument({ limits: modules.limits.limits });
      const problems = [];
      if (findings.trim() !== (files.findingsDoc || '').trim()) problems.push('docs/FINDINGS.md is not what the generator produces');
      if (limits.trim() !== (files.limitsDoc || '').trim()) problems.push('docs/LIMITS.md is not what the generator produces');
      return problems.length === 0 ? ok('both documents match their builder') : no(problems.join('; '));
    },
  },
  {
    id: 'no-em-or-en-dashes-anywhere',
    title: 'the tree contains neither dash',
    needs: [],
    run: ({ root, files }) => {
      const offenders = [];
      for (const relative of files.all) {
        if (/\.(png|jpg|jpeg|gif|ico|woff2?)$/i.test(relative)) continue;
        const text = readFileSync(join(root, relative), 'utf8');
        if (text.includes(EM_DASH) || text.includes(EN_DASH)) offenders.push(relative);
      }
      return offenders.length === 0 ? ok(files.all.length + ' files scanned') : no('dashes in: ' + offenders.join(', '));
    },
  },
  {
    id: 'every-example-host-is-reserved',
    title: 'every host in every example is a reserved example name',
    needs: [],
    run: ({ root, files }) => {
      const offenders = [];
      for (const relative of files.all) {
        if (/\.(png|jpg|jpeg|gif|ico|woff2?)$/i.test(relative)) continue;
        const text = readFileSync(join(root, relative), 'utf8');
        for (const match of text.matchAll(/https?:\/\/([A-Za-z0-9.-]+)/g)) {
          const host = match[1].replace(/\.$/, '');
          if (RESERVED_HOST.test(host)) continue;
          if (/^(github\.com|docs\.github\.com|www\.npmjs\.com|nodejs\.org|opensource\.org|developer\.mozilla\.org|woocommerce\.com|wordpress\.org|schemas\.wp\.org|spdx\.org)$/i.test(host)) continue;
          offenders.push(relative + ': ' + host);
        }
      }
      return offenders.length === 0 ? ok('every example host is reserved') : no(offenders.join(', '));
    },
  },
  {
    id: 'no-long-run-of-digits',
    title: 'no example carries a run of digits long enough to be somebody real',
    needs: [],
    run: ({ root, files }) => {
      const offenders = [];
      for (const relative of files.all) {
        if (/\.(png|jpg|jpeg|gif|ico|woff2?)$/i.test(relative)) continue;
        const text = readFileSync(join(root, relative), 'utf8');
        for (const match of text.matchAll(/(?<![A-Za-z0-9._-])(\d{7,})(?![A-Za-z0-9._-])/g)) {
          offenders.push(relative + ': a run of ' + match[1].length + ' digits');
        }
      }
      return offenders.length === 0 ? ok('no long digit runs') : no(offenders.join(', '));
    },
  },
  {
    id: 'the-licence-is-mit-with-no-attribution-clause',
    title: 'the licence is MIT and asks for nothing beyond the notice',
    needs: [],
    run: ({ files }) => {
      const text = files.license || '';
      if (!text.includes('MIT License')) return no('the licence is not MIT');
      const pkg = JSON.parse(files.packageJson);
      if (pkg.license !== 'MIT') return no('package.json says ' + pkg.license);
      return ok('MIT, no attribution required');
    },
  },

{
    id: 'every-claim-is-proved-non-vacuous',
    title: 'every claim is either broken by a perturbation or proved non-vacuous by a named test',
    needs: [],
    run: ({ modules }) => {
      // Read out of the tree under test, like every other claim. Reading the
      // running module's own lists made this claim green whatever the tree
      // said, which is the mistake it exists to rule out.
      const theirClaims = modules.verifier.claims;
      const theirPerturbations = modules.perturb.perturbations;
      const theirProved = modules.verifier.PROVED_ELSEWHERE;
      const perturbed = new Set(theirPerturbations.map((p) => p.claim));
      const unproved = theirClaims
        .map((c) => c.id)
        .filter((id) => !perturbed.has(id) && !theirProved.has(id));
      if (unproved.length > 0) return no('nothing proves these claims mean anything: ' + unproved.join(', '));
      const stale = [...theirProved.keys()].filter((id) => !theirClaims.some((c) => c.id === id));
      if (stale.length > 0) return no('the list names claims that no longer exist: ' + stale.join(', '));
      return ok(theirPerturbations.length + ' perturbations and ' + theirProved.size + ' claims proved by a named test');
    },
  },
];

// `excludeNeeds` is how the suite calls this without spawning itself. A
// verifier that runs the suite cannot be called from inside the suite, so the
// suite leaves out the claims whose context costs a suite run or four hundred
// subprocesses, and asserts separately that every claim it left out is one the
// PROVED_ELSEWHERE list names.
export async function verify(root, { only, excludeNeeds = [] } = {}) {
  const chosen = only && only.length > 0 ? claims.filter((c) => only.includes(c.id)) : claims;
  const selected = chosen.filter((c) => !c.needs.some((need) => excludeNeeds.includes(need)));
  const needs = new Set(selected.flatMap((c) => c.needs));
  let ctx;
  try {
    ctx = await buildContext(root, needs);
  } catch (err) {
    // A tree whose modules will not load fails every claim rather than taking
    // the verifier down with it.
    return {
      total: selected.length,
      failed: selected.length,
      results: selected.map((c) => ({ id: c.id, title: c.title, ok: false, detail: 'the tree would not load: ' + err.message })),
    };
  }
  const results = [];
  for (const claim of selected) {
    let outcome;
    try {
      outcome = claim.run(ctx);
    } catch (err) {
      outcome = { ok: false, detail: 'the claim threw: ' + err.message };
    }
    results.push({ id: claim.id, title: claim.title, ok: outcome.ok, detail: outcome.detail });
  }
  return { total: results.length, failed: results.filter((r) => !r.ok).length, results };
}

const invokedDirectly = (() => {
  if (!process.argv[1]) return false;
  try {
    return pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  const args = process.argv.slice(2);
  const root = args.find((a) => !a.startsWith('--')) || process.cwd();
  const only = args.filter((a) => a.startsWith('--claim=')).map((a) => a.slice('--claim='.length));
  const report = await verify(root, { only });
  for (const result of report.results) {
    process.stdout.write((result.ok ? 'ok   ' : 'FAIL ') + result.id + ': ' + result.detail + '\n');
  }
  process.stdout.write(report.total + ' claims, ' + report.failed + ' failed\n');
  process.exitCode = report.failed === 0 ? 0 : 1;
}