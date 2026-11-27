// Dunning, retries and grace periods.
//
// Some of these are only visible in configuration. A retry schedule that fires
// every five minutes against an issuer that will not change its answer for a
// day is a defect no amount of source reading finds, because the source is
// correct and the numbers are wrong.

import {
  callsNamed, argText, functionsMatching, callsInRange, finding, hasAnyCall,
  rangeMasked, calleeMatches,
} from './support.mjs';
import { literalArgs } from '../scan/read.mjs';
import { asList, durationMinutes } from '../scan/conf.mjs';
import { lineOfKey } from './renewals.mjs';

const FAILED_FN = /payment_failed|renewal_failed|on_failure|handle_decline/i;
const RETRY_FN = /retry|dunning/i;
const SCHEDULE = /^(wp_schedule_single_event|as_schedule_single_action|schedule_retry|schedule_next_payment)$/;
const UNSCHEDULE = /^(wp_clear_scheduled_hook|wp_unschedule_event|as_unschedule_all_actions|as_unschedule_action|clear_scheduled_retry)$/;
const NOTIFY = /^(wc_mail|wp_mail|trigger|send|send_email|notify_customer)$/;

export const id = 'dunning';

export function run(ctx) {
  const out = [];
  if (ctx.kind === 'json' || ctx.kind === 'conf') return runConfig(ctx, out);
  if (ctx.kind !== 'php' && ctx.kind !== 'js') return out;

  const failedFns = functionsMatching(ctx, FAILED_FN).map((f) => ({ bodyStart: f.bodyStart, bodyEnd: f.bodyEnd, name: f.name }));
  const retryFns = functionsMatching(ctx, RETRY_FN).map((f) => ({ bodyStart: f.bodyStart, bodyEnd: f.bodyEnd, name: f.name }));

  for (const range of failedFns) {
    const body = rangeMasked(ctx, range);
    const schedules = callsInRange(ctx, range, SCHEDULE);
    const statusWrites = callsInRange(ctx, range, /^(update_status|set_status)$/);

    // No retry is scheduled after a failure.
    if (schedules.length === 0 && statusWrites.length > 0) {
      out.push(finding('dunning-no-retry-schedule', 'warning', statusWrites[0].nameStart, ctx,
        range.name + ' changes the status and schedules no retry'));
    }

    // The decline code is not read before retrying.
    if (schedules.length > 0 && !/decline_code|error_code|get_error_code|card_declined|do_not_honour|do_not_honor|pickup_card/i.test(ctx.code.slice(range.bodyStart, range.bodyEnd))) {
      out.push(finding('dunning-retries-hard-decline', 'error', schedules[0].nameStart, ctx,
        range.name + ' schedules a retry without reading the decline code'));
    }

    // Access ends at the moment of failure.
    for (const call of statusWrites) {
      const values = literalArgs(ctx.masked, ctx.text, call);
      if (values.some((v) => /^(wc-)?cancelled$/.test(v))) {
        out.push(finding('dunning-cancels-without-grace-period', 'error', call.nameStart, ctx,
          range.name + ' cancels the subscription on a failed payment'));
      }
    }

    // No notification is sent on the first failure.
    const notified = callsInRange(ctx, range, NOTIFY).length > 0
      || calleeMatches(ctx, /mailer|emails/i).some((c) => c.nameStart >= range.bodyStart && c.nameStart < range.bodyEnd);
    if (!notified && statusWrites.length > 0) {
      out.push(finding('dunning-first-failure-not-notified', 'warning', range.bodyStart, ctx,
        range.name + ' tells the customer nothing'));
    }
    void body;
  }

  for (const range of retryFns) {
    const schedules = callsInRange(ctx, range, SCHEDULE);
    if (schedules.length === 0) continue;
    const body = ctx.code.slice(range.bodyStart, range.bodyEnd);

    // The number of attempts is not bounded.
    const bounded = /max_attempts|max_retries|attempt_limit|MAX_ATTEMPTS|RETRY_LIMIT/.test(body)
      && ctx.conditionals.some((c) => c.start >= range.bodyStart && c.start < range.bodyEnd);
    if (!bounded) {
      out.push(finding('dunning-retries-unbounded', 'error', schedules[0].nameStart, ctx,
        range.name + ' reschedules itself with no cap on attempts'));
    }

    // The previous scheduled retry is not unscheduled.
    const cleared = callsInRange(ctx, range, UNSCHEDULE);
    if (cleared.length === 0) {
      out.push(finding('dunning-retry-not-cleared-before-rescheduling', 'error', schedules[0].nameStart, ctx,
        range.name + ' schedules a retry without clearing the previous one'));
    }
  }

  // The counter does not survive a new renewal order.
  for (const call of callsNamed(ctx, /^(update_meta_data|add_meta_data|update_post_meta|add_post_meta)$/)) {
    const values = literalArgs(ctx.masked, ctx.text, call);
    if (!values.some((v) => /retry|attempt/i.test(v))) continue;
    const receiver = call.callee.toLowerCase();
    const args = argText(ctx, call).toLowerCase();
    const onOrder = /order/.test(receiver) || (/^update_post_meta|^add_post_meta/.test(call.name) && /order/.test(args));
    const onSubscription = /subscription/.test(receiver) || /subscription/.test(args);
    if (onOrder && !onSubscription) {
      out.push(finding('dunning-attempt-counter-on-order', 'warning', call.nameStart, ctx,
        'the retry counter is written to the order rather than the subscription'));
    }
  }

  return out;
}

// The keys this package reads out of a configuration file. A file that names
// none of them is not a dunning configuration, and the absence of a retry
// schedule is not worth saying about a file that was never about one. Without
// this, an empty file and every unrelated configuration in the install were
// reported for having no retry schedule.
const CONFIG_KEYS = ['retry', 'grace', 'dunning', 'trial', 'renewal'];

// A quoted number in a hand edited configuration file is a number. Reading it
// as anything else means every rule about that field silently does not apply.
export function asNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function configuresAnything(cfg) {
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return false;
  return Object.keys(cfg).some((key) => CONFIG_KEYS.includes(key) || CONFIG_KEYS.some((k) => key.startsWith(k + '.')));
}

function runConfig(ctx, out) {
  const cfg = ctx.config;
  if (!configuresAnything(cfg)) return out;
  const retry = cfg.retry || {};
  const grace = cfg.grace || {};
  const dunning = cfg.dunning || {};

  const intervals = asList(retry.intervals !== undefined ? retry.intervals : cfg['retry.intervals']);
  const attemptsRaw = retry.attempts !== undefined ? retry.attempts : cfg['retry.attempts'];
  const notify = asList(retry.notify !== undefined ? retry.notify : cfg['retry.notify']);
  const configured = intervals.length > 0 || attemptsRaw !== undefined;

  // No retry is scheduled after a failure.
  if (!configured || intervals.length === 0) {
    out.push(cfgFinding(ctx, 'dunning-no-retry-schedule', 'warning', 'retry',
      'the configuration declares no retry intervals'));
  }

  // The number of attempts is not bounded.
  if (configured) {
    const attempts = asNumber(attemptsRaw);
    if (attempts === null || attempts <= 0) {
      out.push(cfgFinding(ctx, 'dunning-retries-unbounded', 'error', 'attempts',
        'retries are configured with no positive attempt cap'));
    }
  }

  // The interval is too short for the decline to have changed.
  let shortest = null;
  for (const value of intervals) {
    const minutes = durationMinutes(value);
    if (minutes === null) continue;
    if (shortest === null || minutes < shortest) shortest = minutes;
  }
  if (shortest !== null && shortest < 60) {
    out.push(cfgFinding(ctx, 'dunning-retry-interval-too-short', 'warning', 'intervals',
      'the shortest configured retry interval is under an hour'));
  } else if (shortest !== null && shortest < 360) {
    out.push(cfgFinding(ctx, 'dunning-retry-interval-too-short', 'notice', 'intervals',
      'the shortest configured retry interval is under six hours'));
  }

  // No notification is sent on the first failure.
  if (configured && notify.length === 0) {
    out.push(cfgFinding(ctx, 'dunning-first-failure-not-notified', 'warning', 'notify',
      'the configuration names nobody to notify on a failure'));
  }

  // Access ends at the moment of failure.
  const cancelOnFailure = dunning.cancelOnFailure !== undefined ? dunning.cancelOnFailure : cfg['dunning.cancelOnFailure'];
  const graceRaw = grace.days !== undefined ? grace.days : cfg['grace.days'];
  const graceDays = asNumber(graceRaw);
  if (cancelOnFailure === true && (graceDays === null || graceDays === 0)) {
    out.push(cfgFinding(ctx, 'dunning-cancels-without-grace-period', 'error', 'cancelOnFailure',
      'a failed payment cancels with no grace period configured'));
  }

  return out;
}

function cfgFinding(ctx, id_, severity, key, detail) {
  return { id: id_, severity, line: lineOfKey(ctx, key), detail, path: ctx.path };
}
