// One entry per reason a finding can be raised, not one per check.
//
// Several checks may raise the same finding, and one check may raise several
// findings. The catalogue is keyed on the reason the reader is being told
// something, because that is the thing a reader acts on.
//
// `severities` is the complete set of severities the finding can be emitted
// at. The suite asserts that set in both directions: a severity a real run
// produces that the entry does not declare fails the build, and a severity the
// entry declares that nothing has ever produced fails the build too.

export const SEVERITIES = ['error', 'warning', 'notice'];

export const AREAS = [
  { id: 'renewals', title: 'Renewal scheduling and processing' },
  { id: 'dunning', title: 'Dunning, retries and grace periods' },
  { id: 'payment-methods', title: 'Payment method lifecycle' },
  { id: 'webhooks', title: 'Webhooks and idempotency' },
  { id: 'state', title: 'Subscription state transitions' },
  { id: 'memberships', title: 'Membership access control' },
  { id: 'proration', title: 'Plan changes and proration' },
];

export const findings = [
  // Renewal scheduling and processing.
  {
    id: 'renewal-scheduled-on-wp-cron-only',
    area: 'renewals',
    severities: ['warning'],
    title: 'Renewals are scheduled on wp-cron with no independent trigger',
    reason: 'the schedule depends on a visitor arriving',
    why: 'wp-cron fires on a page request, so on a site with little traffic a renewal due at 02:00 can run hours late or not at all, and the first anyone hears of it is a customer whose access lapsed.',
  },
  {
    id: 'renewal-date-from-relative-month',
    area: 'renewals',
    severities: ['error'],
    title: 'The next payment date is computed with a relative month',
    reason: 'a relative month overflows at the end of a short month',
    why: 'adding one month to 31 January gives 3 March, so every subscriber who signed up late in a month drifts forward by a few days every year and eventually bills twice in one calendar month.',
  },
  {
    id: 'renewal-date-ignores-timezone',
    area: 'renewals',
    severities: ['warning'],
    title: 'The next payment date is computed on a bare local timestamp',
    reason: 'the calculation has no timezone and so moves across a daylight saving boundary',
    why: 'a date arrived at by adding seconds to a local timestamp shifts by an hour twice a year, which turns a subscription billed at 00:30 into one billed on the previous day.',
  },
  {
    id: 'renewal-charge-missing-idempotency-key',
    area: 'renewals',
    severities: ['error'],
    title: 'The renewal charge carries no idempotency key',
    reason: 'a retried request creates a second charge',
    why: 'a renewal runs unattended, so the request is the one most likely to be retried by a timeout or a second cron worker, and without a key the gateway has no way to recognise the retry.',
  },
  {
    id: 'renewal-failure-uses-checkout-failure-path',
    area: 'renewals',
    severities: ['error'],
    title: 'A failed renewal is handled by the checkout failure path',
    reason: 'the failure path assumes a customer is present',
    why: 'the checkout failure path adds a notice and redirects, and a renewal has no browser to redirect, so the subscription is left in whatever state the gateway put it in and nothing is retried or recorded.',
  },
  {
    id: 'renewal-processing-has-no-lock',
    area: 'renewals',
    severities: ['error'],
    title: 'Renewal processing takes no lock on the subscription',
    reason: 'two workers can process the same renewal at once',
    why: 'a queue that runs on more than one worker, or a cron run that overlaps the previous one, will pick the same due subscription twice, and without a lock both workers charge it.',
  },
  {
    id: 'renewal-total-recalculated-from-catalogue',
    area: 'renewals',
    severities: ['error'],
    title: 'The renewal total is recalculated from the current catalogue price',
    reason: 'the subscription line items are not the source of the amount',
    why: 'reading the live product price at renewal silently re-prices every existing subscriber the moment someone edits the product, which is both a billing error and in most places a notice requirement.',
  },
  {
    id: 'renewal-hook-left-scheduled-after-cancel',
    area: 'renewals',
    severities: ['warning'],
    title: 'Cancelling a subscription leaves its scheduled renewal in place',
    reason: 'the scheduled action is not unscheduled',
    why: 'the action fires against a cancelled subscription, and whether that charges the customer depends entirely on what the renewal handler checks first.',
  },

  // Dunning, retries and grace periods.
  {
    id: 'dunning-no-retry-schedule',
    area: 'dunning',
    severities: ['warning'],
    title: 'A failed payment moves straight to on hold with no retry',
    reason: 'no retry is scheduled after a failure',
    why: 'most failed recurring payments are soft declines that succeed within a few days, so a single attempt turns a recoverable failure into a cancelled customer.',
  },
  {
    id: 'dunning-retries-unbounded',
    area: 'dunning',
    severities: ['error'],
    title: 'The retry schedule has no cap on attempts',
    reason: 'the number of attempts is not bounded',
    why: 'an unbounded retry against a closed account runs until someone notices, and card networks penalise merchants for exactly this pattern.',
  },
  {
    id: 'dunning-retry-interval-too-short',
    area: 'dunning',
    severities: ['warning', 'notice'],
    title: 'The retry interval is shorter than a decline is worth retrying',
    reason: 'the interval is too short for the decline to have changed',
    why: 'retrying within minutes asks the same issuer the same question, so the attempt is spent for nothing and the merchant looks like it is probing the card.',
  },
  {
    id: 'dunning-retries-hard-decline',
    area: 'dunning',
    severities: ['error'],
    title: 'A hard decline is retried on the normal schedule',
    reason: 'the decline code is not read before retrying',
    why: 'a pick up card or do not honour is a final answer, and retrying it both wastes the schedule and raises the merchant risk score that soft declines are judged against.',
  },
  {
    id: 'dunning-attempt-counter-on-order',
    area: 'dunning',
    severities: ['warning'],
    title: 'The retry attempt counter is stored on the renewal order',
    reason: 'the counter does not survive a new renewal order',
    why: 'a dunning flow that creates a fresh order per attempt resets its own counter, so the cap is never reached and the schedule never ends.',
  },
  {
    id: 'dunning-first-failure-not-notified',
    area: 'dunning',
    severities: ['warning'],
    title: 'The customer is not told about the first failed payment',
    reason: 'no notification is sent on the first failure',
    why: 'the only person who can fix an expired card is the customer, and a flow that waits until the final attempt to tell them has spent the whole schedule first.',
  },
  {
    id: 'dunning-retry-not-cleared-before-rescheduling',
    area: 'dunning',
    severities: ['error'],
    title: 'A retry is scheduled without clearing the previous one',
    reason: 'the previous scheduled retry is not unscheduled',
    why: 'two failures a day apart leave two retries pending, and from there the number of scheduled attempts grows with every failure.',
  },
  {
    id: 'dunning-cancels-without-grace-period',
    area: 'dunning',
    severities: ['error'],
    title: 'A failed payment cancels the subscription with no grace period',
    reason: 'access ends at the moment of failure',
    why: 'the customer loses what they have already paid for because of a card that expired yesterday, and a cancellation is far harder to undo than a hold.',
  },

  // Payment method lifecycle.
  {
    id: 'card-expiry-not-checked-before-renewal',
    area: 'payment-methods',
    severities: ['warning'],
    title: 'The stored card expiry is not checked before the renewal is due',
    reason: 'an expiry that is already known is not acted on',
    why: 'the expiry month is stored at signup, so a renewal that will certainly fail can be known about weeks ahead, and asking then costs nothing.',
  },
  {
    id: 'renewal-charge-not-off-session',
    area: 'payment-methods',
    severities: ['error'],
    title: 'The renewal charge is not made off session',
    reason: 'the charge is sent as though a customer were present',
    why: 'a charge not marked off session is held for an authentication step nobody is there to complete, so under strong customer authentication rules it fails for reasons that have nothing to do with the card.',
  },
  {
    id: 'mandate-not-recorded-at-signup',
    area: 'payment-methods',
    severities: ['error'],
    title: 'No mandate reference is recorded when the subscription is created',
    reason: 'the agreement to charge later is not stored',
    why: 'without the mandate the issuer has nothing to tie the later charge to the customer consent, and off session charges against it are refused.',
  },
  {
    id: 'payment-method-change-does-not-retry-renewal',
    area: 'payment-methods',
    severities: ['warning'],
    title: 'Updating the payment method does not retry the pending renewal',
    reason: 'the fixed card is not used until the next scheduled attempt',
    why: 'the customer has just done the one thing that was being asked of them, and making them wait for the schedule is how a recovered subscription becomes a support ticket.',
  },
  {
    id: 'card-number-written-to-log',
    area: 'payment-methods',
    severities: ['error'],
    title: 'A card number is written to a log',
    reason: 'the full number leaves the gateway boundary',
    why: 'a log line is copied to error trackers, backups and support threads, and a stored card number puts every one of those inside the compliance boundary.',
  },
  {
    id: 'payment-method-endpoint-unprotected',
    area: 'payment-methods',
    severities: ['error'],
    title: 'The change payment method endpoint has no nonce or capability check',
    reason: 'the endpoint accepts a request it has not authenticated',
    why: 'the endpoint attaches a payment token to a subscription, so an unauthenticated request there is an unauthenticated change to who pays for what.',
  },
  {
    id: 'payment-token-used-without-ownership-check',
    area: 'payment-methods',
    severities: ['error'],
    title: 'A payment token is loaded by id with no ownership check',
    reason: 'the token is not confirmed to belong to the customer',
    why: 'token ids are sequential in more gateways than they should be, and a subscription that can be pointed at another customer token is a way to charge a stranger.',
  },
  {
    id: 'free-trial-takes-no-card-authorisation',
    area: 'payment-methods',
    severities: ['warning'],
    title: 'A free trial stores a card without authorising it',
    reason: 'the card is never tested before the first real charge',
    why: 'a zero amount authorisation at signup catches a mistyped or dead card while the customer is still on the page, rather than at the end of the trial when they have gone.',
  },

  // Webhooks and idempotency.
  {
    id: 'webhook-signature-not-verified',
    area: 'webhooks',
    severities: ['error', 'warning'],
    title: 'The webhook handler does not verify the signature',
    reason: 'the payload is trusted without being authenticated',
    why: 'the endpoint changes subscription status and payment state, so an unverified handler lets anyone who finds the URL cancel subscriptions or mark invoices paid.',
  },
  {
    id: 'webhook-not-idempotent',
    area: 'webhooks',
    severities: ['error'],
    title: 'The webhook handler does not record the event id',
    reason: 'a redelivered event is processed a second time',
    why: 'every provider redelivers, often after a timeout the handler itself caused, and a payment succeeded event applied twice extends the subscription twice.',
  },
  {
    id: 'webhook-ignores-event-order',
    area: 'webhooks',
    severities: ['warning'],
    title: 'The handler applies events without checking their order',
    reason: 'an older event can overwrite a newer one',
    why: 'webhooks arrive out of order under retry, so a cancelled event delivered after the reactivation that followed it leaves the subscription cancelled.',
  },
  {
    id: 'webhook-errors-on-unknown-event',
    area: 'webhooks',
    severities: ['warning'],
    title: 'An unrecognised event type returns a server error',
    reason: 'the provider is told to retry something that will never succeed',
    why: 'a provider that gets a 500 retries with backoff for days, and a new event type the handler has never heard of becomes a queue of failures that hides the real ones.',
  },
  {
    id: 'webhook-does-work-inline',
    area: 'webhooks',
    severities: ['warning'],
    title: 'The handler does the whole job before answering',
    reason: 'the response waits for work that can exceed the provider timeout',
    why: 'the provider gives up, retries, and now two copies of the work are running, which is the usual way an idempotency bug is discovered.',
  },
  {
    id: 'webhook-dedupe-key-is-not-the-event',
    area: 'webhooks',
    severities: ['error'],
    title: 'The deduplication key is the subscription rather than the event',
    reason: 'distinct events collapse onto one key',
    why: 'the second genuine event for the same subscription is discarded as a duplicate, so a renewal that follows a payment method change is silently never applied.',
  },
  {
    id: 'webhook-signature-compared-with-equality',
    area: 'webhooks',
    severities: ['error'],
    title: 'The signature is compared with an ordinary equality test',
    reason: 'the comparison returns early on the first wrong byte',
    why: 'an attacker who can time the endpoint recovers the signature a byte at a time, and the fix is one call to a constant time comparison.',
  },
  {
    id: 'webhook-trusts-amount-from-payload',
    area: 'webhooks',
    severities: ['error'],
    title: 'The handler writes an amount taken from the payload',
    reason: 'a value from the request is used without being read back from the gateway',
    why: 'the signature proves who sent the payload and nothing about which subscription the amount belongs to, and a replayed body with a changed amount rewrites the subscription total.',
  },

  // Subscription state transitions.
  {
    id: 'status-written-without-transition',
    area: 'state',
    severities: ['error'],
    title: 'The subscription status is written directly',
    reason: 'the status transition path is bypassed',
    why: 'everything downstream of a subscription, membership access and scheduled actions included, hangs off the transition, so a direct write changes the row and nothing else.',
  },
  {
    id: 'cancel-does-not-set-end-date',
    area: 'state',
    severities: ['error'],
    title: 'Cancellation does not record an end date',
    reason: 'the end date is left empty',
    why: 'every report, expiry query and membership sweep works from the end date, so a subscription cancelled without one is counted as active by everything except its own status field.',
  },
  {
    id: 'pause-treated-as-cancel',
    area: 'state',
    severities: ['warning'],
    title: 'A pause is implemented as a cancellation',
    reason: 'the resume path has nothing to resume',
    why: 'a paused subscription is expected to come back with its dates intact, and a cancellation loses the schedule, the trial state and in most setups the payment token.',
  },
  {
    id: 'expired-and-cancelled-conflated',
    area: 'state',
    severities: ['warning'],
    title: 'An expired subscription is reported as cancelled',
    reason: 'two end states are given the same meaning',
    why: 'they are different to the customer and to the reporting: a subscription that reached its end date completed, and one that was cancelled did not.',
  },
  {
    id: 'transition-not-guarded-against-same-state',
    area: 'state',
    severities: ['warning'],
    title: 'A transition to the current status is not short circuited',
    reason: 'the transition hooks fire again for a status that has not changed',
    why: 'a second on hold fires the on hold notification again and, where the handler is not itself idempotent, charges or revokes a second time.',
  },
  {
    id: 'cancel-ignores-prepaid-term',
    area: 'state',
    severities: ['error'],
    title: 'A cancellation ends access immediately rather than at the paid term',
    reason: 'the end of the paid period is not used as the end date',
    why: 'the customer has paid to the end of the period and a cancellation that takes effect now takes away something they own, which is a refund request at best.',
  },
  {
    id: 'trial-end-does-not-start-billing',
    area: 'state',
    severities: ['error'],
    title: 'The end of a trial does not trigger the first payment',
    reason: 'the trial end is treated as a status change only',
    why: 'the subscription becomes active and bills nothing, so the trial quietly becomes a free plan until a report shows the revenue missing.',
  },
  {
    id: 'status-compared-loosely',
    area: 'state',
    severities: ['warning'],
    title: 'A subscription status is compared loosely',
    reason: 'the comparison is not on an exact status value',
    why: 'a loose comparison against a status string matches values nobody intended, and a status list searched without a strict test behaves differently again.',
  },

  // Membership access control.
  {
    id: 'access-granted-before-payment-confirmed',
    area: 'memberships',
    severities: ['error'],
    title: 'Membership access is granted before the payment is confirmed',
    reason: 'access is given on order creation rather than on payment',
    why: 'every pending bank transfer and every abandoned gateway redirect becomes a free membership, and the ones that never complete are never cleaned up.',
  },
  {
    id: 'access-not-revoked-on-hold',
    area: 'memberships',
    severities: ['error'],
    title: 'Access survives the subscription going on hold',
    reason: 'only cancellation revokes access',
    why: 'on hold is where a failed payment lands, so the state the dunning schedule spends a fortnight in is the state that still has full access.',
  },
  {
    id: 'membership-cache-not-invalidated',
    area: 'memberships',
    severities: ['warning'],
    title: 'The membership check caches with no invalidation on status change',
    reason: 'the cached answer outlives the status it was computed from',
    why: 'the cache is the thing standing between a revoked member and the content, and a transient with no delete on transition keeps them in until it expires.',
  },
  {
    id: 'content-gate-only-in-template',
    area: 'memberships',
    severities: ['error'],
    title: 'The content gate is applied only in the template',
    reason: 'the other routes to the same content are not gated',
    why: 'the REST route, the feed and the search excerpt all read the post rather than the template, so the gate is a visual change rather than an access control.',
  },
  {
    id: 'membership-expiry-compared-by-date-only',
    area: 'memberships',
    severities: ['warning', 'notice'],
    title: 'Membership expiry is compared by date rather than by instant',
    reason: 'the time of day is discarded from the comparison',
    why: 'a membership that ends at 09:00 is readable all day, and a membership that starts at 23:00 is readable from the morning, which is the same bug in both directions.',
  },
  {
    id: 'capability-granted-permanently',
    area: 'memberships',
    severities: ['error'],
    title: 'A capability is added to the user and never removed',
    reason: 'the grant is not undone when the membership ends',
    why: 'a capability written to the user record survives the subscription, the membership and usually the plugin, and nothing in the membership screens shows that it is there.',
  },
  {
    id: 'plan-change-leaves-old-plan',
    area: 'memberships',
    severities: ['warning'],
    title: 'Changing plan adds the new membership without ending the old one',
    reason: 'the previous plan is not ended',
    why: 'the member keeps everything from both plans, so a downgrade gives away the thing the upgrade was being charged for.',
  },
  {
    id: 'member-route-permission-callback-trivial',
    area: 'memberships',
    severities: ['error'],
    title: 'A member only route has a permission callback that always allows',
    reason: 'the route authorises nothing',
    why: 'a REST route returning member content behind a callback that returns true is the whole membership gate removed, and it reads like configuration rather than code.',
  },

  // Plan changes and proration.
  {
    id: 'switch-credit-not-floored-at-zero',
    area: 'proration',
    severities: ['error'],
    title: 'A plan switch can produce a negative amount to charge',
    reason: 'the prorated credit is not floored at zero',
    why: 'a downgrade part way through a paid period produces a credit larger than the new charge, and a negative total is either a refund nobody approved or an order the gateway rejects.',
  },
  {
    id: 'switch-ignores-remaining-prepaid-days',
    area: 'proration',
    severities: ['warning'],
    title: 'A plan switch ignores the days already paid for',
    reason: 'the unused part of the period is not credited',
    why: 'the customer pays twice for the same days, and does so at the exact moment they are giving you more money.',
  },
  {
    id: 'switch-does-not-recalculate-tax',
    area: 'proration',
    severities: ['error'],
    title: 'A plan switch carries the old tax over to the new amount',
    reason: 'tax is copied rather than recalculated',
    why: 'the tax rate belongs to the product and the customer address, so a switch between plans at different rates files the wrong amount and the error compounds every renewal afterwards.',
  },
  {
    id: 'switch-changes-price-not-interval',
    area: 'proration',
    severities: ['warning'],
    title: 'A plan switch updates the price but not the billing interval',
    reason: 'the interval of the new plan is not applied',
    why: 'a customer moved from a monthly to an annual plan is charged the annual price every month, which is the worst version of this mistake.',
  },
  {
    id: 'proration-rounds-each-line-independently',
    area: 'proration',
    severities: ['warning'],
    title: 'Proration rounds every line before summing',
    reason: 'rounding is applied per line rather than to the total',
    why: 'the order total stops matching the sum of its lines, and a reconciliation that is out by a penny takes as long to chase as one out by a thousand.',
  },
  {
    id: 'switch-not-recorded',
    area: 'proration',
    severities: ['warning'],
    title: 'A plan switch leaves no record of the previous plan',
    reason: 'the old plan is overwritten rather than recorded',
    why: 'the first question asked about any billing dispute is what the customer was on before, and an overwritten line item cannot answer it.',
  },
  {
    id: 'switch-charges-now-and-at-renewal',
    area: 'proration',
    severities: ['error'],
    title: 'A plan switch charges immediately and leaves the renewal date alone',
    reason: 'the next payment date is not moved after an immediate charge',
    why: 'the customer is charged for the new plan now and charged again on the old schedule, which is a double charge in the same week.',
  },
  {
    id: 'switch-recharges-signup-fee',
    area: 'proration',
    severities: ['error'],
    title: 'A plan switch charges the signup fee again',
    reason: 'the signup fee is treated as part of the new plan total',
    why: 'the fee is for starting, and charging it to an existing customer for changing plan is the clearest possible disincentive to upgrade.',
  },
];

export const byId = new Map(findings.map((f) => [f.id, f]));

export function severitiesOf(id) {
  const f = byId.get(id);
  return f ? f.severities : [];
}

export function areaOf(id) {
  const f = byId.get(id);
  return f ? f.area : null;
}
