// Webhooks and idempotency.

import {
  callsNamed, argText, maskedArgText, functionsMatching, callsInRange, finding,
  calleeMatches, loopRanges, insideRanges, rangesWithLocalCallees, callsInRanges,
} from './support.mjs';
import { literalArgs, numericArgs } from '../scan/read.mjs';

const HANDLER_FN = /webhook|ipn|gateway_callback|handle_event/i;
const SIGNATURE_OK = /^(hash_hmac|hash_equals|verify_signature|constructEvent|timingSafeEqual|createHmac|verify_webhook)$/;
const RESPOND = /^(wp_send_json_success|wp_send_json|wp_send_json_error|status_header|respond|send_response|json|send|end)$/;
const HEAVY = /^(wp_remote_post|wp_remote_get|charge|create_charge|calculate_totals|sync_subscription|process_renewal|sleep|fetch)$/;
const SEEN_STORE = /^(get_transient|get_option|get_post_meta|has_processed|hasProcessed|seenEvent|wcsm_seen_event|exists|get_metadata)$/;
const WRITE_STORE = /^(set_transient|update_option|add_post_meta|update_post_meta|update_meta_data|add_meta_data)$/;

export const id = 'webhooks';

export function run(ctx) {
  const out = [];
  if (ctx.kind !== 'php' && ctx.kind !== 'js') return out;

  const handlers = functionsMatching(ctx, HANDLER_FN).map((f) => ({ bodyStart: f.bodyStart, bodyEnd: f.bodyEnd, name: f.name }));
  if (handlers.length === 0) return out;

  const severityForSignature = routeSeverity(ctx);

  for (const range of handlers) {
    const body = ctx.code.slice(range.bodyStart, range.bodyEnd);
    const maskedBody = ctx.masked.slice(range.bodyStart, range.bodyEnd);
    // The handler body together with the bodies of the same-file helpers it
    // calls. A handler that verifies through a helper two lines above it is
    // verifying.
    const reach = rangesWithLocalCallees(ctx, range);

    // The payload is trusted without being authenticated.
    const verified = callsInRanges(ctx, reach, SIGNATURE_OK).length > 0
      || calleeMatches(ctx, /Webhook::constructEvent|crypto\.timingSafeEqual|crypto\.createHmac/).some((c) => inRange(c, range));
    if (!verified) {
      out.push(finding('webhook-signature-not-verified', severityForSignature, range.bodyStart, ctx,
        range.name + ' acts on the payload without verifying the signature'));
    }

    // A redelivered event is processed a second time.
    const dedupeRead = callsInRanges(ctx, reach, SEEN_STORE)
      .some((c) => /event/i.test(argText(ctx, c)));
    if (!dedupeRead) {
      out.push(finding('webhook-not-idempotent', 'error', range.bodyStart, ctx,
        range.name + ' records nothing about the event id, so a redelivery is processed again'));
    }

    // An older event can overwrite a newer one.
    const statusWrites = callsInRange(ctx, range, /^(update_status|set_status)$/);
    if (statusWrites.length > 0 && !/created|sequence|occurred_at|event_time|->created\b/i.test(body)) {
      out.push(finding('webhook-ignores-event-order', 'warning', statusWrites[0].nameStart, ctx,
        range.name + ' applies the event without comparing when it was created'));
    }

    // The provider is told to retry something that will never succeed.
    for (const call of callsInRange(ctx, range, /^(status_header|http_response_code|wp_send_json_error|status)$/)) {
      const nums = numericArgs(ctx.masked, ctx.text, call);
      if (nums.some((n) => n >= 500 && n <= 599)) {
        out.push(finding('webhook-errors-on-unknown-event', 'warning', call.nameStart, ctx,
          range.name + ' answers an event it does not handle with a server error'));
        break;
      }
    }

    // The response waits for work that can exceed the provider timeout.
    // An answer AFTER the work, not work before the first answer. The first
    // response call in a handler written properly is the early rejection for a
    // bad signature, which arrives before any work and proves nothing.
    const responds = callsInRange(ctx, range, RESPOND);
    const heavy = callsInRange(ctx, range, HEAVY);
    const loopsIn = loopRanges(ctx).filter((r) => r.start >= range.bodyStart && r.start < range.bodyEnd);
    const workStarts = [...heavy.map((c) => c.nameStart), ...loopsIn.map((r) => r.start)];
    if (responds.length > 0 && workStarts.length > 0) {
      const earliestWork = Math.min(...workStarts);
      const after = responds.filter((c) => c.nameStart > earliestWork);
      if (after.length > 0) {
        const at = after.reduce((a, b) => (a.nameStart < b.nameStart ? a : b));
        out.push(finding('webhook-does-work-inline', 'warning', at.nameStart, ctx,
          range.name + ' finishes the whole job before it answers the provider'));
      }
    }

    // The comparison returns early on the first wrong byte.
    const equality = /(===|==|!==|!=)\s*\$?[A-Za-z_$][A-Za-z0-9_$]*(signature|sig|hmac|digest)[A-Za-z0-9_$]*/i.exec(maskedBody)
      || /\$?[A-Za-z_$][A-Za-z0-9_$]*(signature|sig|hmac|digest)[A-Za-z0-9_$]*\s*(===|==|!==|!=)/i.exec(maskedBody);
    if (equality && !/hash_equals|timingSafeEqual/.test(ctx.code)) {
      out.push(finding('webhook-signature-compared-with-equality', 'error', range.bodyStart + equality.index, ctx,
        'the signature is compared with an ordinary equality test'));
    }

    void insideRanges;
  }

  // Distinct events collapse onto one key.
  for (const call of callsNamed(ctx, WRITE_STORE)) {
    const original = argText(ctx, call);
    const values = literalArgs(ctx.masked, ctx.text, call);
    const isDedupe = values.some((v) => /(seen|processed|dedupe|idempot)/i.test(v));
    if (!isDedupe) continue;
    const mentionsEvent = /event/i.test(original);
    const mentionsSubject = /subscription|customer|order/i.test(original);
    if (!mentionsEvent && mentionsSubject) {
      out.push(finding('webhook-dedupe-key-is-not-the-event', 'error', call.nameStart, ctx,
        'the deduplication key is built from the subject rather than the event id'));
    }
  }

  // A value from the request is used without being read back from the gateway.
  for (const call of callsNamed(ctx, /^(set_total|set_amount|update_meta_data|update_post_meta)$/)) {
    const masked = maskedArgText(ctx, call);
    const original = argText(ctx, call);
    const fromPayload = /\$payload\b|\$event\b|\$body\b|\$data\s*\[|payload\s*\.|event\s*\.|body\s*\./.test(masked);
    const aboutMoney = /total|amount/i.test(original);
    if (fromPayload && aboutMoney) {
      out.push(finding('webhook-trusts-amount-from-payload', 'error', call.nameStart, ctx,
        'an amount from the payload is written straight onto the subscription'));
    }
  }

  return out;
}

// The severity of an unverified handler depends on who can reach it. A route
// declared with a permission callback that always allows is reachable by
// anyone; one behind a capability check is reachable by a logged in user, which
// is a smaller problem and a different severity.
function routeSeverity(ctx) {
  const routes = callsNamed(ctx, /^register_rest_route$/);
  for (const call of routes) {
    const args = maskedArgText(ctx, call);
    if (/current_user_can/.test(args)) return 'warning';
  }
  return 'error';
}

function inRange(call, range) {
  return call.nameStart >= range.bodyStart && call.nameStart < range.bodyEnd;
}
