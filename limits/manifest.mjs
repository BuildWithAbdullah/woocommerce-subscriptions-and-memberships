// What this package cannot see, written down.
//
// Every limit declares its KIND, because the two kinds mean opposite things
// and have to be checked in opposite directions.
//
//   hides        the limit hides a real defect. Its blind case must report
//                NOTHING, and its contrast case, which is the same defect in a
//                form the checkers do read, must report SOMETHING. Both halves
//                matter: a blind case that reports something is not a blind
//                spot, and a contrast case that reports nothing proves nothing,
//                because a file with no problem in it also reports nothing.
//
//   manufactures the limit produces a finding that is not a defect. Its blind
//                case must report the manufactured finding, and its contrast
//                case must be CLEAN.
//
//   refuses      a reader stops rather than guessing. The sample must make the
//                reader throw. A refusal is a legitimate outcome, and a
//                verifier that guesses about its input is worse than one that
//                stops.
//
// `evidence` says what the limit is checked against. A corpus limit is checked
// by running the audit over two artefacts. A reader limit is checked by handing
// a sample to the reader itself, because what it is about is the reader's
// subset rather than any finding.
//
// The reader samples carry a `.sample` extension, which the audit does not
// read. A claim asserts that exclusion is real, so it cannot quietly widen.

export const limits = [
  {
    slug: 'template-substitution-not-read',
    kind: 'hides',
    evidence: 'corpus',
    area: 'renewals',
    title: 'A call inside a template literal substitution or a heredoc body is not read',
    why: 'The masker blanks a template literal and everything inside it, substitutions included, because a scanner that reads code out of a string reports strings as code. A charge written inside a substitution is therefore invisible, and so is one written inside a PHP heredoc body, which is the same blind spot in the other dialect. Reading either would mean parsing a quoted region as code, which is the thing this package deliberately does not do.',
    blind: 'template-substitution-not-read.blind.mjs',
    contrast: 'template-substitution-not-read.contrast.mjs',
    blindExpect: [],
    contrastExpect: [
      'renewal-charge-missing-idempotency-key@error',
      'renewal-charge-not-off-session@error',
      'renewal-processing-has-no-lock@error',
    ],
  },
  {
    slug: 'dynamic-hook-name-not-read',
    kind: 'hides',
    evidence: 'corpus',
    area: 'memberships',
    title: 'A hook registered under a name held in a variable is not read',
    why: 'The hook name is read as a quoted literal at the call site. A name arrived at through a variable, a constant or a concatenation would have to be evaluated, and a static checker that evaluates expressions is a checker that is sometimes wrong about them.',
    blind: 'dynamic-hook-name-not-read.blind.php',
    contrast: 'dynamic-hook-name-not-read.contrast.php',
    blindExpect: [],
    contrastExpect: ['access-granted-before-payment-confirmed@error'],
  },
  {
    slug: 'variable-callee-not-read',
    kind: 'hides',
    evidence: 'corpus',
    area: 'renewals',
    title: 'A call made through call_user_func or a variable callee is not read',
    why: 'A call has a readable callee only where the name is written at the call site. Recognising a thing by the name of its receiver fails constantly, and a call through call_user_func, a variable function or a dynamic method name has no name at the call site at all.',
    blind: 'variable-callee-not-read.blind.php',
    contrast: 'variable-callee-not-read.contrast.php',
    blindExpect: [],
    contrastExpect: [
      'renewal-charge-missing-idempotency-key@error',
      'renewal-charge-not-off-session@error',
      'renewal-processing-has-no-lock@error',
    ],
  },
  {
    slug: 'status-value-not-a-literal',
    kind: 'hides',
    evidence: 'corpus',
    area: 'state',
    title: 'A value passed through a variable is not read',
    why: 'The findings about a particular value compare the quoted literal at the call site. That covers a subscription status and equally an HTTP status code: a handler that answers `res.status(code)` where `code` came from a ternary two lines up is not reported for answering an unknown event with a server error. Following a variable back to its assignment is one level of indirection inside a file, which this package does follow for calls, but a value can be reassigned between the two lines and a checker that does not notice is worse than one that says it did not look.',
    blind: 'status-value-not-a-literal.blind.php',
    contrast: 'status-value-not-a-literal.contrast.php',
    blindExpect: [],
    contrastExpect: ['pause-treated-as-cancel@warning'],
  },
  {
    slug: 'member-route-path-not-descriptive',
    kind: 'hides',
    evidence: 'corpus',
    area: 'memberships',
    title: 'A member only route whose path does not name membership is not reported',
    why: 'A gateway webhook route authenticated by its signature legitimately has a permissive permission callback, so the finding is raised only against a route whose path says it serves member content. A member route called something else is not reported. The alternative, reporting every permissive route, reported a correct webhook endpoint in this repository before it was fixed.',
    blind: 'member-route-path-not-descriptive.blind.php',
    contrast: 'member-route-path-not-descriptive.contrast.php',
    blindExpect: [],
    contrastExpect: ['member-route-permission-callback-trivial@error'],
  },
  {
    slug: 'unused-period-mentioned-anywhere',
    kind: 'hides',
    evidence: 'corpus',
    area: 'proration',
    title: 'Any mention of an unused period satisfies the question about crediting one',
    why: 'Whether a switch credits the days already paid for is answered by looking for the words that describe them, and any occurrence anywhere in the function answers yes. An unrelated account credit with one of those words in its name suppresses the finding. Deciding which mention counts means understanding the arithmetic, which is beyond a checker that reads shapes.',
    blind: 'unused-period-mentioned-anywhere.blind.php',
    contrast: 'unused-period-mentioned-anywhere.contrast.php',
    blindExpect: [],
    contrastExpect: ['switch-ignores-remaining-prepaid-days@warning'],
  },
  {
    slug: 'relative-month-by-concatenation',
    kind: 'hides',
    evidence: 'corpus',
    area: 'renewals',
    title: 'A relative month assembled from several literals is not read',
    why: 'The interval compared against is the quoted literal at the call site. Where the sign, the number and the unit are in different literals, no literal is a relative month on its own. Evaluating the concatenation would mean evaluating the variable in the middle of it.',
    blind: 'relative-month-by-concatenation.blind.php',
    contrast: 'relative-month-by-concatenation.contrast.php',
    blindExpect: [],
    contrastExpect: ['renewal-date-from-relative-month@error'],
  },
  {
    slug: 'cancel-path-in-another-file',
    kind: 'hides',
    evidence: 'corpus',
    area: 'renewals',
    title: 'A cancel path is only held to unscheduling where the same file queues something',
    why: 'Whether a cancellation should have unscheduled a renewal is decided by whether the same file queues one, because a file that queues nothing has no renewal of its own to clear. Scheduling in one file and cancelling in another is the normal arrangement, and the cancel path there is not reported. Asking the question across files would mean building a call graph of the whole tree.',
    blind: 'cancel-path-in-another-file.blind.php',
    contrast: 'cancel-path-in-another-file.contrast.php',
    blindExpect: [],
    contrastExpect: ['renewal-hook-left-scheduled-after-cancel@warning'],
  },
  {
    slug: 'cross-module-unschedule-not-followed',
    kind: 'manufactures',
    evidence: 'corpus',
    area: 'renewals',
    title: 'An unschedule done by a helper in another module is reported as not done',
    why: 'One level of indirection is worth following and two usually is not, and the one level this package follows is a function declared in the same file. A cancel path that clears its schedule through a helper somewhere else is reported although it is correct. This is the cheaper of the two errors here, because the alternative is treating any unrecognised call as possibly doing the unscheduling, which would suppress the finding everywhere.',
    blind: 'cross-module-unschedule-not-followed.blind.php',
    contrast: 'cross-module-unschedule-not-followed.contrast.php',
    blindExpect: ['renewal-hook-left-scheduled-after-cancel@warning'],
    contrastExpect: [],
  },
  {
    slug: 'conf-sections-read-as-flat-keys',
    kind: 'manufactures',
    evidence: 'corpus',
    area: 'dunning',
    title: 'A configuration written with section headers loses its prefixes',
    why: 'The configuration reader reads flat keys. A section header is skipped, so every key under it lands at the top level without its prefix and the retry block becomes unrecognisable. The schedule is configured and the reader reports that none is, which is a manufactured finding rather than a hidden one.',
    blind: 'conf-sections-read-as-flat-keys.blind.conf',
    contrast: 'conf-sections-read-as-flat-keys.contrast.conf',
    blindExpect: ['dunning-no-retry-schedule@warning'],
    contrastExpect: [],
  },
  {
    slug: 'test-double-read-as-a-gateway',
    kind: 'manufactures',
    evidence: 'corpus',
    area: 'renewals',
    title: 'A test double named after a renewal is read as a renewal',
    why: 'Nothing distinguishes a fake gateway from a real one at the call site, and a stand in named after the thing it stands in for is exactly what a good test double looks like. The findings about an unattended charge are reported against code that moves no money. Excluding files by path would mean guessing at a project layout.',
    blind: 'test-double-read-as-a-gateway.blind.php',
    contrast: 'test-double-read-as-a-gateway.contrast.php',
    blindExpect: ['renewal-charge-missing-idempotency-key@error', 'renewal-processing-has-no-lock@error'],
    contrastExpect: [],
  },
  {
    slug: 'deliberate-direct-status-write',
    kind: 'manufactures',
    evidence: 'corpus',
    area: 'state',
    title: 'A direct status write that is deliberate is still reported',
    why: 'A one off repair after a bad migration bypasses the transition on purpose, because the transition cannot be replayed into the status the rows were left in and firing its hooks would send thousands of emails. This package does not read annotations, so it has no way to be told. Reading an annotation would mean any file could switch a finding off by writing a comment.',
    blind: 'deliberate-direct-status-write.blind.php',
    contrast: 'deliberate-direct-status-write.contrast.php',
    blindExpect: ['status-written-without-transition@error'],
    contrastExpect: [],
  },

  {
    slug: 'interval-not-evaluated',
    kind: 'hides',
    evidence: 'corpus',
    area: 'dunning',
    title: 'A retry interval in a form the duration reader does not evaluate is not checked',
    why: 'The duration reader evaluates a plain value such as fifteen minutes or two days, and a bare number as minutes. An interval written as an object, a named constant or a cron expression is not evaluated, and an interval that cannot be evaluated is skipped rather than guessed at. A short first attempt hidden inside one of those forms is therefore not reported. Guessing at the value is the worse error here, because a wrong duration turns into a confident finding about a schedule nobody can check.',
    blind: 'interval-not-evaluated.blind.json',
    contrast: 'interval-not-evaluated.contrast.json',
    blindExpect: [],
    contrastExpect: ['dunning-retry-interval-too-short@warning'],
  },
  {
    slug: 'switch-on-a-status-is-loose',
    kind: 'hides',
    evidence: 'corpus',
    area: 'state',
    title: 'A switch over a status is a loose comparison and is not reported',
    why: 'A PHP switch compares its subject against each case loosely, so a switch over a subscription status is exactly the comparison the loose status finding is about. It is not reported, because the subject of a switch is an expression rather than a comparison this package reads, and because a warning on every switch over a status would be a warning on most files in a real store and is how a tool gets taken out of CI. The contrast case is the same decision written as a list search, which is reported.',
    blind: 'switch-on-a-status-is-loose.blind.php',
    contrast: 'switch-on-a-status-is-loose.contrast.php',
    blindExpect: [],
    contrastExpect: ['status-compared-loosely@warning'],
  },

  // Reader limits. These are about the subset a reader handles rather than
  // about any finding, so they are checked by handing a sample to the reader.
  {
    slug: 'yaml-anchors-and-aliases',
    kind: 'refuses',
    evidence: 'reader',
    area: 'readers',
    title: 'The YAML reader refuses anchors and aliases',
    why: 'The claim about the CI matrix reads the workflow with this repository own reader, because searching the workflow text for a version string is satisfied by any of the three setup-node steps that pin the same version. The reader handles the subset the workflow is written in. An anchor is outside it, and the reader stops rather than guessing, because a verifier that guesses about its input is worse than one that refuses.',
    sample: 'yaml-anchors.reader.yml.sample',
    reader: 'yaml',
    refuses: true,
  },
  {
    slug: 'yaml-block-scalars',
    kind: 'refuses',
    evidence: 'reader',
    area: 'readers',
    title: 'The YAML reader refuses block scalars',
    why: 'A multi line shell step needs a block scalar, which is why the engines refusal lives in tools/engines-refusal.mjs rather than inline in the workflow. The workflow has to stay inside this reader subset for the matrix claim to be able to read it at all, and a claim asserts that it does.',
    sample: 'yaml-block-scalar.reader.yml.sample',
    reader: 'yaml',
    refuses: true,
  },
  {
    slug: 'yaml-flow-mappings',
    kind: 'refuses',
    evidence: 'reader',
    area: 'readers',
    title: 'The YAML reader refuses flow mappings',
    why: 'A flow sequence of plain scalars is handled, because that is how the matrix lists its node versions. A flow mapping is not, and the reader stops.',
    sample: 'yaml-flow-mapping.reader.yml.sample',
    reader: 'yaml',
    refuses: true,
  },
  {
    slug: 'conf-continued-value',
    kind: 'hides',
    evidence: 'reader',
    area: 'readers',
    title: 'A configuration value continued onto a second line is read incompletely',
    why: 'The configuration reader reads one key and one value per line. A continuation line has no equals sign, so it is skipped and the value is whatever fitted on the first line. Unlike the YAML reader this one does not refuse, so a retry interval on a continuation line is simply not there, and the finding about it is hidden. The contrast sample is the same values on one line, where the finding is reported.',
    sample: 'conf-continued-value.reader.conf.sample',
    contrast: 'conf-continued-value.contrast.conf',
    reader: 'conf',
    refuses: false,
    hiddenValue: '15 minutes',
    contrastExpect: ['dunning-retry-interval-too-short@warning'],
  },
];

export const KINDS = ['hides', 'manufactures', 'refuses'];

export const bySlug = new Map(limits.map((l) => [l.slug, l]));

export const corpusLimits = limits.filter((l) => l.evidence === 'corpus');
export const readerLimits = limits.filter((l) => l.evidence === 'reader');
