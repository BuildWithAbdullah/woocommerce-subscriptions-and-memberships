// Renewal scheduling and processing.

import {
  callsNamed, calleeMatches, argText, functionsMatching, callsInRange,
  rangeMasked, hasAnyCall, hasAnyCallee, finding, callsThroughLocal,
} from './support.mjs';
import { literalArgs } from '../scan/read.mjs';
import { asList } from '../scan/conf.mjs';
import { configuresAnything } from './dunning.mjs';

const RENEWAL_FN = /renewal|scheduled_subscription_payment|process_recurring/i;
const CANCEL_FN = /cancel/i;
const CHARGE = /^(charge|create_charge|create_payment|create_payment_intent|process_payment|capture|pay)$/;
// The calls that actually put something in a queue. `update_dates` and
// `schedule_next_payment` write dates and queue nothing, so a corrected cancel
// path that records an end date is not a file that schedules renewals.
const QUEUED = /^(wp_schedule_single_event|wp_schedule_event|as_schedule_single_action|as_schedule_recurring_action|as_enqueue_async_action)$/;
const UNSCHEDULE = /^(wp_clear_scheduled_hook|wp_unschedule_event|as_unschedule_all_actions|as_unschedule_action|unschedule_next_payment|clear_scheduled)$/;

export const id = 'renewals';

export function run(ctx) {
  const out = [];
  if (ctx.kind === 'json' || ctx.kind === 'conf') return runConfig(ctx, out);
  if (ctx.kind !== 'php' && ctx.kind !== 'js') return out;

  const renewalFns = functionsMatching(ctx, RENEWAL_FN);
  const renewalRanges = renewalFns.map((f) => ({ bodyStart: f.bodyStart, bodyEnd: f.bodyEnd, name: f.name }));

  // The schedule depends on a visitor arriving.
  const wpCron = callsNamed(ctx, /^(wp_schedule_single_event|wp_schedule_event)$/);
  if (wpCron.length > 0) {
    const hasIndependent = hasAnyCall(ctx, /^(as_schedule_single_action|as_schedule_recurring_action|register_rest_route)$/);
    if (!hasIndependent) {
      out.push(finding('renewal-scheduled-on-wp-cron-only', 'warning', wpCron[0].nameStart, ctx,
        'the renewal is scheduled with ' + wpCron[0].name + ' and nothing else triggers it'));
    }
  }

  // A relative month overflows at the end of a short month.
  for (const call of callsNamed(ctx, /^(strtotime|modify|add)$/)) {
    const values = literalArgs(ctx.masked, ctx.text, call);
    // A signed offset, or the words next month. The clamping idiom
    // "last day of this month" is not an offset, and an offset assembled by
    // concatenating literals is not read and is a declared limit.
    const relative = values.find((v) => /[+-]\s*\d*\s*months?\b|\bnext month\b/i.test(v));
    if (relative && !hasAnyCall(ctx, /^(wcs_add_months|add_months_clamped)$/)) {
      out.push(finding('renewal-date-from-relative-month', 'error', call.nameStart, ctx,
        'the next date is computed with the relative value ' + JSON.stringify(relative)));
    }
  }

  // The calculation has no timezone and so moves across a daylight saving boundary.
  const tzAware = hasAnyCall(ctx, /^(wp_timezone|wp_date|DateTimeZone|wp_timezone_string)$/)
    || /new\s+DateTimeZone|DateTimeImmutable\s*\(/.test(ctx.masked);
  const secondsLines = [...ctx.masked.matchAll(/(DAY_IN_SECONDS|WEEK_IN_SECONDS|MONTH_IN_SECONDS|YEAR_IN_SECONDS|86400)/g)];
  for (const m of secondsLines) {
    const lineStart = ctx.masked.lastIndexOf('\n', m.index) + 1;
    let lineEnd = ctx.masked.indexOf('\n', m.index);
    if (lineEnd === -1) lineEnd = ctx.masked.length;
    const line = ctx.code.slice(lineStart, lineEnd);
    // A delay measured from now is not a calendar calculation: `time() + DAY_IN_SECONDS`
    // means a day from now and is correct. The defect is a seconds offset
    // applied to a stored payment date and then read back as a date.
    if (!/next_payment|next_date|next_renewal|payment_date|renewal_date/i.test(line)) continue;
    if (/\btime\s*\(\s*\)/.test(line)) continue;
    if (tzAware) continue;
    out.push(finding('renewal-date-ignores-timezone', 'warning', m.index, ctx,
      'a payment date is computed by adding seconds to a bare timestamp'));
    break;
  }

  for (const range of renewalRanges) {
    const charges = callsInRange(ctx, range, CHARGE);
    const body = rangeMasked(ctx, range);

    // A retried request creates a second charge.
    for (const charge of charges) {
      if (!/idempoten/i.test(argText(ctx, charge))) {
        out.push(finding('renewal-charge-missing-idempotency-key', 'error', charge.nameStart, ctx,
          'the renewal charge in ' + range.name + ' carries no idempotency key'));
      }
    }

    // The failure path assumes a customer is present.
    const interactive = callsInRange(ctx, range, /^(wc_add_notice|wp_safe_redirect|wp_redirect|wc_get_checkout_url|empty_cart)$/);
    for (const call of interactive) {
      out.push(finding('renewal-failure-uses-checkout-failure-path', 'error', call.nameStart, ctx,
        range.name + ' calls ' + call.name + ', which needs a browser to be present'));
    }

    // Two workers can process the same renewal at once.
    if (charges.length > 0) {
      const locked = callsInRange(ctx, range, /^(wp_cache_add|add_option|acquire_lock|claim_subscription|wcsm_lock)$/).length > 0
        || calleeMatches(ctx, /lock/i).some((c) => c.nameStart >= range.bodyStart && c.nameStart < range.bodyEnd);
      if (!locked) {
        out.push(finding('renewal-processing-has-no-lock', 'error', charges[0].nameStart, ctx,
          range.name + ' charges without taking a lock on the subscription'));
      }
    }

    // The subscription line items are not the source of the amount.
    const catalogue = callsInRange(ctx, range, /^(wc_get_product|get_price|get_regular_price)$/);
    const writesTotal = callsInRange(ctx, range, /^(set_total|calculate_totals|add_product)$/);
    if (catalogue.length > 0 && writesTotal.length > 0) {
      out.push(finding('renewal-total-recalculated-from-catalogue', 'error', catalogue[0].nameStart, ctx,
        range.name + ' reads the catalogue price and writes it to the renewal total'));
    }
    void body;
  }

  // The scheduled action is not unscheduled.
  if (hasAnyCall(ctx, QUEUED)) {
    for (const fn of functionsMatching(ctx, CANCEL_FN)) {
      const range = { bodyStart: fn.bodyStart, bodyEnd: fn.bodyEnd };
      const cleared = callsThroughLocal(ctx, range, UNSCHEDULE);
      if (cleared.length === 0) {
        out.push(finding('renewal-hook-left-scheduled-after-cancel', 'warning', fn.start, ctx,
          fn.name + ' ends the subscription without unscheduling its renewal'));
      }
    }
  }

  return out;
}

function runConfig(ctx, out) {
  const cfg = ctx.config;
  if (!configuresAnything(cfg)) return out;
  const renewal = cfg.renewal || {};
  const schedule = renewal.schedule !== undefined ? renewal.schedule : cfg['renewal.schedule'];
  const trigger = renewal.externalTrigger !== undefined ? renewal.externalTrigger : cfg['renewal.externalTrigger'];
  if (schedule === 'wp-cron' && asList(trigger).length === 0) {
    out.push({
      id: 'renewal-scheduled-on-wp-cron-only',
      severity: 'warning',
      line: lineOfKey(ctx, 'schedule'),
      detail: 'the configured renewal schedule is wp-cron with no external trigger',
      path: ctx.path,
    });
  }
  return out;
}

export function lineOfKey(ctx, key) {
  const lines = ctx.text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].includes(key)) return i + 1;
  }
  return 1;
}
