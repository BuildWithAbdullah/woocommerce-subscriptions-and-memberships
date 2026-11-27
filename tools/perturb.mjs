// The perturbation helper.
//
// Every claim has to be proved non-vacuous individually: perturb a copy of the
// tree, run the ONE matching claim against an unchanged copy where it must
// pass and against the perturbed copy where it must fail. A claim that passes
// on both is not checking anything.
//
// The copy filters on the BASENAME of each entry. A substring filter over the
// path is a bug waiting to happen: `!path.includes('/.git')` also excludes
// `/.github` and `/.gitignore`, which is how a perturbation of the workflow
// comes to perturb nothing.

import { readdirSync, statSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { join, basename } from 'node:path';

const SKIP_BASENAMES = new Set(['.git', 'node_modules']);

export function copyTree(from, to) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from)) {
    if (SKIP_BASENAMES.has(basename(entry))) continue;
    const source = join(from, entry);
    const target = join(to, entry);
    if (statSync(source).isDirectory()) copyTree(source, target);
    else copyFileSync(source, target);
  }
}

function edit(root, relative, replace) {
  const path = join(root, relative);
  const before = readFileSync(path, 'utf8');
  const after = replace(before);
  if (after === before) throw new Error('the perturbation of ' + relative + ' changed nothing');
  writeFileSync(path, after);
}

function once(text, from, to) {
  const index = text.indexOf(from);
  if (index === -1) throw new Error('the perturbation target was not found: ' + from.slice(0, 60));
  return text.slice(0, index) + to + text.slice(index + from.length);
}

export const perturbations = [
  {
    id: 'duplicate-a-finding-id',
    claim: 'catalogue-ids-are-unique',
    apply: (root) => edit(root, 'src/catalogue.mjs', (t) =>
      once(t, "id: 'dunning-retries-unbounded',", "id: 'dunning-no-retry-schedule',")),
  },
  {
    id: 'duplicate-a-finding-reason',
    claim: 'catalogue-reasons-are-unique',
    apply: (root) => edit(root, 'src/catalogue.mjs', (t) =>
      once(t, "reason: 'the number of attempts is not bounded',", "reason: 'no retry is scheduled after a failure',")),
  },
  {
    id: 'duplicate-a-finding-title',
    claim: 'catalogue-titles-are-unique',
    apply: (root) => edit(root, 'src/catalogue.mjs', (t) =>
      once(t, "title: 'The retry schedule has no cap on attempts',", "title: 'A failed payment moves straight to on hold with no retry',")),
  },
  {
    id: 'name-an-area-that-does-not-exist',
    claim: 'catalogue-areas-are-known',
    apply: (root) => edit(root, 'src/catalogue.mjs', (t) =>
      once(t, "area: 'dunning',", "area: 'billing',")),
  },
  {
    id: 'declare-a-severity-that-does-not-exist',
    claim: 'catalogue-severities-are-known',
    apply: (root) => edit(root, 'src/catalogue.mjs', (t) =>
      once(t, "severities: ['warning'],", "severities: ['minor'],")),
  },
  {
    id: 'remove-a-finding-from-the-catalogue',
    claim: 'catalogue-has-fifty-six-findings',
    apply: (root) => edit(root, 'src/catalogue.mjs', (t) =>
      once(t, `  {
    id: 'switch-recharges-signup-fee',`, `  {
    id: 'switch-recharges-signup-fee-removed-by-a-perturbation',`)
      .replace("export const findings = [", "export const findings = [].concat([")
      .replace("export const byId = new Map(findings.map((f) => [f.id, f]));", "export const byId = new Map(findings.map((f) => [f.id, f]));")),
  },
  {
    id: 'empty-a-finding-explanation',
    claim: 'catalogue-every-entry-explains-itself',
    apply: (root) => edit(root, 'src/catalogue.mjs', (t) =>
      once(t, "why: 'an unbounded retry against a closed account runs until someone notices, and card networks penalise merchants for exactly this pattern.',", "why: 'bad.',")),
  },
  {
    id: 'point-a-pair-at-a-file-that-is-not-there',
    claim: 'corpus-every-artefact-exists',
    apply: (root) => edit(root, 'patterns/manifest.mjs', (t) =>
      once(t, "before: 'renewal-timezone.before.php',", "before: 'renewal-timezone.before.not-there.php',")),
  },
  {
    id: 'drop-a-token-from-a-declared-set',
    claim: 'corpus-before-sets-are-exact-both-ways',
    apply: (root) => edit(root, 'patterns/manifest.mjs', (t) =>
      once(t, "expect: ['renewal-date-from-relative-month@error', 'renewal-scheduled-on-wp-cron-only@warning'],", "expect: ['renewal-date-from-relative-month@error'],")),
  },
  {
    id: 'add-a-token-to-a-declared-set',
    claim: 'corpus-before-sets-are-exact-both-ways',
    apply: (root) => edit(root, 'patterns/manifest.mjs', (t) =>
      once(t, "expect: ['renewal-date-ignores-timezone@warning'],", "expect: ['renewal-date-ignores-timezone@warning', 'status-compared-loosely@warning'],")),
  },
  {
    id: 'leave-a-defect-in-a-corrected-artefact',
    claim: 'corpus-after-sets-equal-the-residual',
    apply: (root) => edit(root, 'patterns/state-loose-status-compare.after.php', (t) =>
      once(t, "return 'cancelled' === $status;", "return $status == 'cancelled';")),
  },
  {
    id: 'remove-the-reason-for-a-residual',
    claim: 'corpus-residuals-state-a-reason',
    apply: (root) => edit(root, 'patterns/manifest.mjs', (t) =>
      once(t, '    residualReason: ', '    residualReasonRemovedByAPerturbation: ')),
  },
  {
    id: 'remove-the-reason-for-a-uniqueness-exemption',
    claim: 'corpus-exemptions-state-a-reason',
    apply: (root) => edit(root, 'patterns/manifest.mjs', (t) =>
      once(t, "uniquenessExempt: 'This pair reaches no finding of its own,", "uniquenessExempt: 'short', unusedReason: 'This pair reaches no finding of its own,")),
  },
  {
    id: 'remove-the-uniqueness-exemption-entirely',
    claim: 'corpus-pairs-each-carry-something-of-their-own',
    apply: (root) => edit(root, 'patterns/manifest.mjs', (t) =>
      once(t, '    uniquenessExempt:', '    uniquenessExemptRemovedByAPerturbation:')),
  },
  {
    id: 'stop-a-pair-from-reaching-a-finding',
    claim: 'corpus-reaches-every-finding',
    apply: (root) => edit(root, 'patterns/manifest.mjs', (t) =>
      once(t, "expect: ['content-gate-only-in-template@error'],", "expect: ['access-not-revoked-on-hold@error'],")),
  },
  {
    id: 'declare-a-severity-nothing-produces',
    claim: 'corpus-reaches-every-declared-severity',
    apply: (root) => edit(root, 'src/catalogue.mjs', (t) =>
      once(t, "    id: 'card-number-written-to-log',\n    area: 'payment-methods',\n    severities: ['error'],", "    id: 'card-number-written-to-log',\n    area: 'payment-methods',\n    severities: ['error', 'notice'],")),
  },
  {
    id: 'undeclare-a-severity-the-audit-produces',
    claim: 'corpus-produces-no-undeclared-severity',
    apply: (root) => edit(root, 'src/catalogue.mjs', (t) =>
      once(t, "    id: 'dunning-retry-interval-too-short',\n    area: 'dunning',\n    severities: ['warning', 'notice'],", "    id: 'dunning-retry-interval-too-short',\n    area: 'dunning',\n    severities: ['warning'],")),
  },
  {
    id: 'add-a-fixture-nothing-needs',
    claim: 'corpus-fixture-count-equals-unreached-reasons',
    apply: (root) => {
      mkdirSync(join(root, 'fixtures'), { recursive: true });
      writeFileSync(join(root, 'fixtures', 'spare.php'), '<?php\n');
    },
  },
  {
    id: 'remove-a-configuration-input-kind',
    claim: 'corpus-has-two-configuration-kinds',
    apply: (root) => edit(root, 'patterns/manifest.mjs', (t) =>
      once(t, "before: 'dunning-interval-hours.before.conf',", "before: 'dunning-interval-hours.before.php',")),
  },
  {
    id: 'declare-an-unknown-limit-kind',
    claim: 'limits-kinds-are-known',
    apply: (root) => edit(root, 'limits/manifest.mjs', (t) =>
      once(t, "    kind: 'manufactures',", "    kind: 'maybe',")),
  },
  {
    id: 'put-a-defect-in-a-blind-case-that-should-be-silent',
    claim: 'limits-that-hide-are-silent-on-the-blind-case',
    apply: (root) => edit(root, 'limits/status-value-not-a-literal.blind.php', (t) =>
      once(t, "$subscription->update_status( $target, 'Paused by the customer.' );", "$subscription->update_status( 'cancelled', 'Paused by the customer.' );")),
  },
  {
    id: 'silence-a-contrast-case',
    claim: 'limits-that-hide-report-on-the-contrast-case',
    apply: (root) => edit(root, 'limits/status-value-not-a-literal.contrast.php', (t) =>
      once(t, "$subscription->update_status( 'cancelled', 'Paused by the customer.' );", "$subscription->update_status( 'on-hold', 'Paused by the customer.' );")),
  },
  {
    id: 'stop-a-manufactures-limit-from-manufacturing',
    claim: 'limits-that-manufacture-report-on-the-blind-case',
    apply: (root) => edit(root, 'limits/deliberate-direct-status-write.blind.php', (t) =>
      once(t, "'post_status' => 'wc-active',", "'post_excerpt' => 'repaired',")),
  },
  {
    id: 'put-a-defect-in-a-manufactures-contrast-case',
    claim: 'limits-that-manufacture-have-a-clean-contrast-case',
    apply: (root) => edit(root, 'limits/deliberate-direct-status-write.contrast.php', (t) =>
      once(t, "if ( $subscription && ! $subscription->has_status( 'active' ) ) {", "if ( $subscription ) {")),
  },
  {
    id: 'change-a-declared-limit-set',
    claim: 'limits-artefacts-match-their-declared-sets',
    apply: (root) => edit(root, 'limits/manifest.mjs', (t) =>
      once(t, "    contrastExpect: ['pause-treated-as-cancel@warning'],", "    contrastExpect: ['expired-and-cancelled-conflated@warning'],")),
  },
  {
    id: 'empty-the-set-a-limit-declares',
    claim: 'limits-manifest-claims-something-for-every-artefact',
    apply: (root) => edit(root, 'limits/manifest.mjs', (t) =>
      once(t, "    blindExpect: ['status-written-without-transition@error'],", "    blindExpect: [],")),
  },
  {
    id: 'make-a-refused-sample-readable',
    claim: 'limits-readers-that-refuse-do-refuse',
    apply: (root) => edit(root, 'limits/yaml-flow-mapping.reader.yml.sample', (t) =>
      once(t, '    strategy: { matrix: { node: [20.18.1, 22.23.5] } }', '    strategy:\n      matrix:\n        node: [20.18.1, 22.23.5]')),
  },
  {
    id: 'put-the-hidden-value-back-on-one-line',
    claim: 'limits-readers-that-hide-read-incompletely',
    apply: (root) => edit(root, 'limits/conf-continued-value.reader.conf.sample', (t) =>
      once(t, 'retry.intervals = 1 day,\n    15 minutes', 'retry.intervals = 1 day, 15 minutes')),
  },
  {
    id: 'give-a-reader-sample-an-audited-extension',
    claim: 'limits-reader-samples-are-outside-the-audit',
    apply: (root) => {
      renameSync(join(root, 'limits/conf-continued-value.reader.conf.sample'), join(root, 'limits/conf-continued-value.reader.conf'));
      edit(root, 'limits/manifest.mjs', (t) =>
        once(t, "    sample: 'conf-continued-value.reader.conf.sample',", "    sample: 'conf-continued-value.reader.conf',"));
    },
  },
  {
    id: 'thin-out-a-limit-explanation',
    claim: 'limits-every-limit-explains-itself',
    apply: (root) => edit(root, 'limits/manifest.mjs', (t) =>
      once(t, "    why: 'The duration reader evaluates", "    why: 'Short.',\n    unusedWhy: 'The duration reader evaluates")),
  },
  {
    id: 'add-a-branch-to-the-entry-point',
    claim: 'entry-point-is-wiring-only',
    apply: (root) => edit(root, 'bin/wcsm-check.mjs', (t) =>
      once(t, 'if (invokedDirectly) {', 'if (invokedDirectly && process.argv.length > 1) {')),
  },
  {
    id: 'raise-the-entry-branch-budget',
    claim: 'entry-branch-budget-has-no-headroom',
    apply: (root) => edit(root, 'tools/entry-thin.mjs', (t) =>
      once(t, 'export const BRANCH_BUDGET = 3;', 'export const BRANCH_BUDGET = 9;')),
  },
  {
    id: 'spell-one-main-module-guard-differently',
    claim: 'main-module-guard-is-spelled-identically',
    apply: (root) => edit(root, 'tools/tracked.mjs', (t) =>
      once(t, 'return pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url;', 'return import.meta.url.endsWith(process.argv[1]);')),
  },
  {
    id: 'import-from-a-directory-the-package-does-not-ship',
    claim: 'nothing-shipped-imports-from-a-directory-not-shipped',
    apply: (root) => edit(root, 'src/audit.mjs', (t) =>
      once(t, "import { mask, maskComments, dialectFor } from './scan/mask.mjs';", "import { mask, maskComments, dialectFor } from './scan/mask.mjs';\nimport { perturbations } from '../tools/perturb.mjs';\nvoid perturbations;")),
  },
  {
    id: 'ship-the-whole-tree',
    claim: 'the-shipped-list-is-not-everything',
    apply: (root) => edit(root, 'package.json', (t) =>
      once(t, '  "files": [\n    "bin",\n    "src",\n    "docs",', '  "files": [\n    "bin",\n    "src",\n    "docs",\n    "tools",\n    "test",\n    "patterns",\n    "limits",')),
  },
  {
    id: 'put-the-lockfile-in-the-tree',
    claim: 'the-lockfile-is-ignored-and-untracked',
    apply: (root) => writeFileSync(join(root, 'package-lock.json'), '{}\n'),
  },
  {
    id: 'turn-the-engines-floor-into-a-bare-major',
    claim: 'engines-floor-is-exact-with-an-operator',
    apply: (root) => edit(root, 'package.json', (t) => once(t, '">=20.18.1"', '">=20"')),
  },
  {
    id: 'take-the-engines-floor-out-of-the-ci-matrix',
    claim: 'ci-matrix-names-the-engines-floor',
    apply: (root) => edit(root, '.github/workflows/ci.yml', (t) =>
      once(t, 'node: [20.18.1, 22.23.5, 24.11.1]', 'node: [21.7.3, 22.23.5, 24.11.1]')),
  },
  {
    id: 'write-the-workflow-outside-the-reader-subset',
    claim: 'workflow-stays-inside-the-reader-subset',
    apply: (root) => edit(root, '.github/workflows/ci.yml', (t) =>
      once(t, '      - run: npm test', '      - run: |\n          npm test\n          node --version')),
  },
  {
    id: 'change-the-number-of-ci-jobs',
    claim: 'ci-job-count-matches-the-matrix',
    apply: (root) => edit(root, '.github/workflows/ci.yml', (t) =>
      once(t, 'node: [20.18.1, 22.23.5, 24.11.1]', 'node: [20.18.1, 22.23.5]')),
  },
  {
    id: 'redirect-an-npm-run-in-ci',
    claim: 'no-ci-step-redirects-an-npm-run',
    apply: (root) => edit(root, '.github/workflows/ci.yml', (t) =>
      once(t, '      - run: node tools/exit-codes.mjs', '      - run: npm run exit-codes > out.txt')),
  },
  {
    id: 'take-a-gate-out-of-ci',
    claim: 'ci-runs-every-gate',
    apply: (root) => edit(root, '.github/workflows/ci.yml', (t) =>
      once(t, '      - run: node tools/entry-thin.mjs', '      - run: node --version')),
  },
  {
    id: 'edit-a-generated-document-by-hand',
    claim: 'documents-are-generated-from-the-manifests',
    apply: (root) => edit(root, 'docs/FINDINGS.md', (t) => once(t, '# Findings', '# Findings and other things')),
  },
  {
    id: 'put-an-em-dash-in-the-tree',
    claim: 'no-em-or-en-dashes-anywhere',
    apply: (root) => edit(root, 'docs/LIMITS.md', (t) =>
      once(t, '# Limits', '# Limits' + String.fromCharCode(0x2014))),
  },
  {
    id: 'use-a-host-that-is-not-reserved',
    claim: 'every-example-host-is-reserved',
    apply: (root) => edit(root, 'patterns/membership-gate-in-markup.before.html', (t) =>
      // The host is assembled at run time, so no file on disk carries a host
      // that is not a reserved example name. A literal here would be reported
      // by the very claim this perturbation exists to break.
      once(t, 'https://example.test/account', 'https:/' + '/' + ['members', 'notreserved', 'co'].join('.') + '/account')),
  },
  {
    id: 'put-a-long-run-of-digits-in-an-example',
    claim: 'no-long-run-of-digits',
    apply: (root) => edit(root, 'patterns/card-number-in-log.after.php', (t) =>
      // Assembled at run time, so no file on disk carries a run of digits long
      // enough to be somebody real. A literal here would be reported by the
      // very claim this perturbation exists to break.
      once(t, "$card['reference']", '4' + '0'.repeat(12) + '1')),
  },
  {
    id: 'change-the-licence',
    claim: 'the-licence-is-mit-with-no-attribution-clause',
    apply: (root) => edit(root, 'package.json', (t) => once(t, '"license": "MIT",', '"license": "Apache-2.0",')),
  },
  {
    id: 'misstate-the-finding-count-in-the-readme',
    claim: 'readme-states-the-finding-count-once',
    apply: (root) => edit(root, 'README.md', (t) => once(t, '56 catalogued findings', '57 catalogued findings')),
  },
  {
    id: 'state-the-pair-count-twice',
    claim: 'readme-states-the-pair-count-once',
    apply: (root) => edit(root, 'README.md', (t) => once(t, '## Verifying', 'There are 41 pattern pairs.\n\n## Verifying')),
  },
  {
    id: 'misstate-the-assertion-count-in-the-readme',
    claim: 'readme-states-the-assertion-count-once',
    apply: (root) => edit(root, 'README.md', (t) => once(t, '65 repository assertions', '70 repository assertions')),
  },
  {
    id: 'misstate-the-limit-count-in-the-readme',
    claim: 'readme-states-the-limit-count-once',
    apply: (root) => edit(root, 'README.md', (t) => once(t, '18 declared limits', '17 declared limits')),
  },
  {
    id: 'misstate-the-artefact-count-in-the-readme',
    claim: 'readme-states-the-artefact-count-once',
    apply: (root) => edit(root, 'README.md', (t) => once(t, '115 corpus artefacts', '116 corpus artefacts')),
  },
  {
    id: 'remove-the-verifying-section',
    claim: 'readme-has-a-verifying-section',
    apply: (root) => edit(root, 'README.md', (t) => once(t, '## Verifying', '## How to check it')),
  },
  {
    id: 'change-the-limit-counts',
    claim: 'limits-count-matches-the-readme',
    apply: (root) => edit(root, 'limits/manifest.mjs', (t) =>
      once(t, "    slug: 'yaml-flow-mappings',\n    kind: 'refuses',", "    slug: 'yaml-flow-mappings',\n    kind: 'hides',")),
  },
  {
    id: 'break-a-module-the-verifier-loads',
    claim: 'catalogue-ids-are-unique',
    expectsLoadFailure: true,
    apply: (root) => edit(root, 'src/catalogue.mjs', (t) => once(t, 'export const SEVERITIES', 'export const SEVERITIES = (')),
  },
  {
    id: 'remove-a-pair-area-agreement',
    claim: 'corpus-pair-areas-match-the-catalogue',
    apply: (root) => edit(root, 'patterns/manifest.mjs', (t) =>
      once(t, "    slug: 'renewal-timezone',\n    area: 'renewals',", "    slug: 'renewal-timezone',\n    area: 'webhooks',")),
  },
  {
    id: 'duplicate-a-pair-slug',
    claim: 'corpus-pair-slugs-are-unique',
    apply: (root) => edit(root, 'patterns/manifest.mjs', (t) =>
      once(t, "    slug: 'renewal-timezone',", "    slug: 'renewal-wp-cron',")),
  },
  {
    id: 'declare-an-empty-set-for-a-failing-artefact',
    claim: 'corpus-every-failing-artefact-reports-something',
    apply: (root) => edit(root, 'patterns/manifest.mjs', (t) =>
      once(t, "expect: ['card-number-written-to-log@error'],", "expect: [],")),
  },
  {
    id: 'remove-an-input-kind-from-the-corpus',
    claim: 'corpus-covers-every-input-kind',
    apply: (root) => edit(root, 'src/audit.mjs', (t) =>
      once(t, "export const INPUT_KINDS = ['php', 'js', 'html', 'json', 'conf'];", "export const INPUT_KINDS = ['php', 'js', 'html', 'json', 'conf', 'yml'];")),
  },
  {
    id: 'remove-an-area-from-the-catalogue',
    claim: 'catalogue-has-seven-areas',
    apply: (root) => edit(root, 'src/catalogue.mjs', (t) =>
      once(t, "  { id: 'proration', title: 'Plan changes and proration' },\n", '')),
  },
  {
    id: 'put-the-invented-id-into-the-catalogue',
    claim: 'severity-comparison-is-not-vacuous',
    apply: (root) => edit(root, 'src/catalogue.mjs', (t) =>
      once(t, "    id: 'card-number-written-to-log',", "    id: 'a-finding-that-does-not-exist',")),
  },
  {
    id: 'leave-a-claim-with-nothing-proving-it',
    claim: 'every-claim-is-proved-non-vacuous',
    apply: (root) => edit(root, 'tools/perturb.mjs', (t) =>
      once(t, "    claim: 'catalogue-titles-are-unique',", "    claim: 'catalogue-reasons-are-unique',")),
  },
];

export function perturbationFor(id) {
  return perturbations.find((p) => p.id === id);
}
