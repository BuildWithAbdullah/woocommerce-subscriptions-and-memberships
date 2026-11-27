# WooCommerce subscriptions and memberships

Static checks for the parts of a WooCommerce store that bill the same customer
again next month: renewal scheduling, dunning and retries, the payment method
lifecycle, webhook idempotency, subscription state transitions, membership
access control, and proration when somebody changes plan.

Recurring billing is where gateway failure modes get genuinely hard. A failed
renewal is not a failed checkout: nobody is there to be redirected, nothing
retries by itself, and the code path that handles it runs unattended at two in
the morning. A dunning schedule has its own idempotency problems. A
subscription whose card expires needs a flow that most sites never test,
because testing it means waiting a month.

This package is the companion to
[woocommerce-checkout-and-payments](https://github.com/BuildWithAbdullah/woocommerce-checkout-and-payments),
which deliberately stopped at one-off payments and says so. This is what
happens after the first payment.

Every finding in it ships with a failing example and the same file corrected,
so the correction is provable rather than asserted. What the checks cannot see
is written down in `docs/LIMITS.md` and asserted there too.

## What is in it

- **56 catalogued findings** across seven areas, one entry per reason rather
  than one per check, each declaring the complete set of severities it can be
  emitted at.
- **41 pattern pairs**, every one declaring the exact set of `id@severity`
  tokens the audit must produce for the failing file and for the corrected
  one. The set is compared in both directions, never as containment.
- **115 corpus artefacts** in total, counting the limit cases.
- **No fixtures at all**, because every finding including all three second
  severities is reached by a pair.
- **18 declared limits**, eleven that hide a real defect, four that manufacture
  a finding that is not one, and three readers that refuse an input rather than
  guess at it. Each has a blind case and a contrast case, and both halves of
  each kind's meaning are asserted.
- **Five input kinds**: PHP, JavaScript, HTML, and two configuration formats.
  Two of them are configuration because a retry schedule that fires every
  fifteen minutes against an issuer that will not change its answer for a day
  is a defect no amount of source reading finds. The source is correct and the
  numbers are wrong.
- **504 tests** and **65 repository assertions**, every assertion proved
  individually non-vacuous by 62 perturbations.
- **440 runs of the real binary** over the whole corpus, by path and through a
  symlink, in both output modes. A package that declares a `bin` and prints
  nothing through the symlink npm installs it as is a thing that has happened.
- **7 CI jobs**, green on `main`, with the Node floor verified exactly rather
  than as a bare major.

## The areas

| Area | Findings | What it is about |
|---|---|---|
| Renewal scheduling and processing | 8 | wp-cron as the only trigger, month end overflow, daylight saving, idempotency keys, locks, and where the renewal amount comes from |
| Dunning, retries and grace periods | 8 | retry schedules, attempt caps, hard declines, where the attempt counter lives, and what happens to access while the schedule runs |
| Payment method lifecycle | 8 | off session charges, mandates, card expiry, ownership of a stored token, and what ends up in the log |
| Webhooks and idempotency | 8 | signatures, event ids, event order, what to answer for an event you do not handle, and which values in the payload you may believe |
| Subscription state transitions | 8 | writing a status without the transition, cancelling without an end date or before the paid term is up, pausing, expiring, and trials that end into nothing |
| Membership access control | 8 | granting before payment, keeping access through a hold, caches with no invalidation, gates that are only in the template, and capabilities nothing removes |
| Plan changes and proration | 8 | credits that go past zero, tax, billing intervals, rounding, double charges and signup fees charged twice |

`docs/FINDINGS.md` lists all 56 with their severities and the reason each one
is raised. It is generated from `src/catalogue.mjs`, and a repository assertion
compares the committed file against what the generator produces rather than
regenerating it, because a verifier that regenerates the file it is about
always passes.

## Using it

Node 20.18.1 or newer. No dependencies.

```
npx wcsm-check path/to/plugin
```

```
wcsm-check --format=json --min=warning wp-content/plugins/my-subscriptions
```

Exit codes: `0` nothing found, `1` warnings or notices only, `2` at least one
error, `3` the arguments or the input could not be used. The code is derived
from the severities in the result, and `tools/exit-codes.mjs` checks that over
the whole corpus by deriving the expected code from the manifest rather than
from a list kept in the tool.

It reads PHP, JavaScript, HTML, `.json` and flat `key = value` `.conf` files.
It has no dependencies and ships its own source masker, structural reader,
configuration reader and small block YAML reader. Writing down what each of
those cannot do produced four of the eighteen declared limits.

## What it cannot see

`docs/LIMITS.md` has all eighteen. The shape of the problem, in three examples:

A call written inside a template literal substitution is invisible, because the
masker blanks a template literal and everything in it. That is deliberate: a
scanner that reads code out of a string reports strings as code. The limit is
declared with a blind case that must report nothing and a contrast case, the
same defect written as an ordinary call, that must report something. Both
halves matter. A blind case that reports something is not a blind spot, and a
contrast case that reports nothing proves nothing, because a file with no
problem in it also reports nothing.

A cancel path that clears its schedule through a helper in another module is
reported as not clearing it. One level of indirection inside a file is
followed; two is not. That limit manufactures a finding rather than hiding
one, so its halves are the other way round: the blind case must report the
manufactured finding and the contrast case must be clean.

A YAML anchor makes the reader stop. That is the third kind: a refusal. A
verifier that guesses about its input is worse than one that says it cannot
read it.

## Verifying

Nothing here is on trust. Every number above is produced by something you can
run.

```
npm test                      # the whole suite
npm run verify                # the named claims about this repository
npm run exit-codes            # the real binary over the whole corpus
npm run entry-thin            # the entry point still carries no decisions
npm run engines-refusal       # the Node floor is actually enforced
npm run docs                  # regenerate the two documents
```

`npm run verify` is the interesting one. It is a fixed list of named claims,
each of which loads the tree it is given by dynamic import rather than reading
its own imports, because a verifier that compares its own statically imported
catalogue against files under a root path is right about this repository and
checking nothing. Each claim declares what it needs, so one claim can be
answered without spawning the suite four hundred times.

`test/perturbation.test.mjs` is what makes those claims mean anything. For each
of 62 changes it runs the one matching claim against an unchanged copy of the
tree, where it must pass, and against a perturbed copy, where it must fail. A
claim that passes on both is checking nothing, and three claims in this
repository were weaker than they read until a perturbation said so.

The counts in this file are checked as whole lines, so a wrapped number and a
duplicated one both fail the build.

## Patterns only

Everything in `patterns/` and `limits/` is written for this repository. There
is no client code here, no client name and no domain from a delivered
engagement. Two repository assertions hold that line: every host in every
example is a reserved example name, and no example carries a run of digits long
enough to be somebody real.

## Licence

MIT. No attribution required.
