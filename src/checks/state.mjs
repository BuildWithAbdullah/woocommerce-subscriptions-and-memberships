// Subscription state transitions.

import {
  callsNamed, argText, maskedArgText, functionsMatching, callsInRange, finding,
  calleeMatches, lineTextFor,
} from './support.mjs';
import { literalArgs } from '../scan/read.mjs';

const CANCEL_FN = /cancel/i;
const PAUSE_FN = /pause|suspend/i;
const EXPIRE_FN = /expire|expiry|expired/i;
const TRIAL_END_FN = /trial_end|trial_expired|end_trial|trial_over/i;
const STATUS_WRITE = /^(update_status|set_status)$/;
const DATE_WRITE = /^(update_dates|set_date|set_end_date|set_dates)$/;
const CHARGE = /^(charge|create_charge|create_payment|create_payment_intent|process_payment|payment_complete|capture|pay)$/;

export const id = 'state';

export function run(ctx) {
  const out = [];
  if (ctx.kind !== 'php' && ctx.kind !== 'js') return out;

  // The status transition path is bypassed.
  for (const call of callsNamed(ctx, /^(wp_update_post|wp_insert_post)$/)) {
    if (/post_status/.test(argText(ctx, call))) {
      out.push(finding('status-written-without-transition', 'error', call.nameStart, ctx,
        call.name + ' writes the status without going through the transition'));
    }
  }
  for (const call of callsNamed(ctx, /^(update_post_meta|update_metadata)$/)) {
    const values = literalArgs(ctx.masked, ctx.text, call);
    if (values.some((v) => /^_?(subscription_)?status$/.test(v))) {
      out.push(finding('status-written-without-transition', 'error', call.nameStart, ctx,
        'the status is written as post meta rather than through the transition'));
    }
  }
  for (const call of calleeMatches(ctx, /wpdb->(update|query)$/)) {
    if (/post_status/.test(argText(ctx, call))) {
      out.push(finding('status-written-without-transition', 'error', call.nameStart, ctx,
        'the status is written with a direct database update'));
    }
  }

  const cancelFns = functionsMatching(ctx, CANCEL_FN).map(toRange);
  for (const range of cancelFns) {
    const cancels = callsInRange(ctx, range, STATUS_WRITE)
      .filter((c) => literalArgs(ctx.masked, ctx.text, c).some((v) => /^(wc-)?cancelled$/.test(v)));
    if (cancels.length === 0) continue;
    const body = ctx.code.slice(range.bodyStart, range.bodyEnd);

    // The end date is left empty.
    const setsEnd = callsInRange(ctx, range, DATE_WRITE)
      .some((c) => /end/i.test(argText(ctx, c)));
    if (!setsEnd) {
      out.push(finding('cancel-does-not-set-end-date', 'error', cancels[0].nameStart, ctx,
        range.name + ' cancels without recording an end date'));
    }

    // The end of the paid period is not used as the end date.
    if (!/pending-cancel|pending_cancel|end_of_prepaid_term|prepaid/i.test(body)) {
      out.push(finding('cancel-ignores-prepaid-term', 'error', cancels[0].nameStart, ctx,
        range.name + ' ends access now rather than at the end of the paid term'));
    }
  }

  // The resume path has nothing to resume.
  for (const range of functionsMatching(ctx, PAUSE_FN).map(toRange)) {
    for (const call of callsInRange(ctx, range, STATUS_WRITE)) {
      if (literalArgs(ctx.masked, ctx.text, call).some((v) => /^(wc-)?cancelled$/.test(v))) {
        out.push(finding('pause-treated-as-cancel', 'warning', call.nameStart, ctx,
          range.name + ' implements a pause by cancelling'));
      }
    }
  }

  // Two end states are given the same meaning.
  for (const range of functionsMatching(ctx, EXPIRE_FN).map(toRange)) {
    if (CANCEL_FN.test(range.name)) continue;
    for (const call of callsInRange(ctx, range, STATUS_WRITE)) {
      if (literalArgs(ctx.masked, ctx.text, call).some((v) => /^(wc-)?cancelled$/.test(v))) {
        out.push(finding('expired-and-cancelled-conflated', 'warning', call.nameStart, ctx,
          range.name + ' records an expiry as a cancellation'));
      }
    }
  }

  // The transition hooks fire again for a status that has not changed.
  for (const fn of ctx.functions) {
    const range = toRange(fn);
    const writes = callsInRange(ctx, range, STATUS_WRITE);
    if (writes.length === 0) continue;
    const body = ctx.code.slice(range.bodyStart, range.bodyEnd);
    if (!/get_status\s*\(|has_status\s*\(/.test(body)) {
      out.push(finding('transition-not-guarded-against-same-state', 'warning', writes[0].nameStart, ctx,
        fn.name + ' writes a status without comparing it to the current one'));
    }
  }

  // The trial end is treated as a status change only.
  for (const range of functionsMatching(ctx, TRIAL_END_FN).map(toRange)) {
    const activates = callsInRange(ctx, range, STATUS_WRITE)
      .filter((c) => literalArgs(ctx.masked, ctx.text, c).some((v) => /^(wc-)?active$/.test(v)));
    if (activates.length === 0) continue;
    const charges = callsInRange(ctx, range, CHARGE);
    if (charges.length === 0) {
      out.push(finding('trial-end-does-not-start-billing', 'error', activates[0].nameStart, ctx,
        range.name + ' activates the subscription and takes no payment'));
    }
  }

  // The comparison is not on an exact status value.
  for (const call of callsNamed(ctx, /^in_array$/)) {
    const masked = maskedArgText(ctx, call);
    const parts = topLevelArgs(masked);
    if (parts.length === 2 && /status/i.test(argText(ctx, call))) {
      out.push(finding('status-compared-loosely', 'warning', call.nameStart, ctx,
        'in_array is called without its strict flag on a status value'));
    }
  }
  const loose = /(get_status\s*\(\s*\)|\$status)\s*(==|!=)(?!=)/g;
  let m = loose.exec(ctx.masked);
  while (m) {
    out.push(finding('status-compared-loosely', 'warning', m.index, ctx,
      'a status is compared with ' + (lineTextFor(ctx, m.index).includes('!=') ? 'a loose inequality' : 'a loose equality')));
    m = loose.exec(ctx.masked);
  }

  return out;
}

function topLevelArgs(masked) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const c of masked) {
    if (c === '(' || c === '[') depth += 1;
    else if (c === ')' || c === ']') depth -= 1;
    if (c === ',' && depth === 0) { parts.push(current); current = ''; continue; }
    current += c;
  }
  if (current.trim() !== '') parts.push(current);
  return parts;
}

function toRange(f) {
  return { bodyStart: f.bodyStart, bodyEnd: f.bodyEnd, name: f.name };
}
