// Membership access control.

import {
  callsNamed, argText, functionsMatching, callsInRange, finding,
  hooksOf, callbackBodyFor, hasAnyCall,
} from './support.mjs';
import { literalArgs } from '../scan/read.mjs';
import { lineAt } from '../scan/read.mjs';

const GRANT = /^(grant_access|grant_membership|wc_memberships_create_user_membership|create_user_membership|add_cap)$/;
const REVOKE = /^(revoke_access|revoke_membership|delete_user_membership|remove_cap|end_membership)$/;
const ORDER_HOOKS = /^(woocommerce_new_order|woocommerce_checkout_order_processed|woocommerce_checkout_order_created|order_created)$/;
const SWITCH_FN = /switch|plan_change|change_plan/i;
const MEMBER_ROUTE = /member|course|lesson|premium|subscriber|entitle|restricted/i;

export const id = 'memberships';

export function run(ctx) {
  const out = [];
  if (ctx.kind === 'html') return runHtml(ctx, out);
  if (ctx.kind !== 'php' && ctx.kind !== 'js') return out;

  const hooks = hooksOf(ctx);

  // Access is given on order creation rather than on payment.
  for (const hook of hooks) {
    if (!hook.name || !ORDER_HOOKS.test(hook.name)) continue;
    const body = callbackBodyFor(ctx, hook);
    if (!body) continue;
    const grants = callsInRange(ctx, body, GRANT);
    for (const grant of grants) {
      out.push(finding('access-granted-before-payment-confirmed', 'error', grant.nameStart, ctx,
        hook.name + ' grants access before any payment has been confirmed'));
    }
  }

  // Only cancellation revokes access.
  const revokes = callsNamed(ctx, REVOKE);
  if (revokes.length > 0) {
    const statusHooks = hooks.filter((h) => h.name && /woocommerce_subscription_status_/.test(h.name));
    if (statusHooks.length > 0 && !statusHooks.some((h) => /on-hold|on_hold/.test(h.name))) {
      out.push(finding('access-not-revoked-on-hold', 'error', statusHooks[0].call.nameStart, ctx,
        'access is revoked on ' + statusHooks.map((h) => h.name.replace('woocommerce_subscription_status_', '')).join(', ') + ' but not when the subscription goes on hold'));
    }
  }

  // The cached answer outlives the status it was computed from.
  for (const call of callsNamed(ctx, /^set_transient$/)) {
    const values = literalArgs(ctx.masked, ctx.text, call);
    const keyed = values.some((v) => /member|access|plan|entitle/i.test(v))
      || /member|access/i.test(argText(ctx, call));
    if (!keyed) continue;
    if (!hasAnyCall(ctx, /^delete_transient$/)) {
      out.push(finding('membership-cache-not-invalidated', 'warning', call.nameStart, ctx,
        'a membership answer is cached and nothing deletes it when the status changes'));
    }
  }

  // The time of day is discarded from the comparison.
  for (const call of callsNamed(ctx, /^date$/)) {
    const values = literalArgs(ctx.masked, ctx.text, call);
    if (!values.includes('Y-m-d')) continue;
    const lineStart = ctx.masked.lastIndexOf('\n', call.nameStart) + 1;
    let lineEnd = ctx.masked.indexOf('\n', call.nameStart);
    if (lineEnd === -1) lineEnd = ctx.masked.length;
    const line = ctx.masked.slice(lineStart, lineEnd);
    if (!/(<=|>=|<|>|===|==|!==|!=)/.test(line) && !/end_date|expiry|expires/i.test(ctx.code.slice(lineStart, lineEnd))) continue;
    const tzAware = hasAnyCall(ctx, /^(wp_timezone|wp_date|current_datetime)$/) || /new\s+DateTimeZone/.test(ctx.masked);
    out.push(finding('membership-expiry-compared-by-date-only', tzAware ? 'notice' : 'warning', call.nameStart, ctx,
      'a membership boundary is compared as a date with the time of day discarded'));
  }

  // The grant is not undone when the membership ends.
  const addsCap = callsNamed(ctx, /^add_cap$/);
  if (addsCap.length > 0 && !hasAnyCall(ctx, /^remove_cap$/)) {
    out.push(finding('capability-granted-permanently', 'error', addsCap[0].nameStart, ctx,
      'add_cap is called and nothing in the file ever removes it'));
  }

  // The previous plan is not ended.
  for (const range of functionsMatching(ctx, SWITCH_FN).map(toRange)) {
    const creates = callsInRange(ctx, range, /^(wc_memberships_create_user_membership|create_user_membership|grant_membership)$/);
    if (creates.length === 0) continue;
    const body = ctx.code.slice(range.bodyStart, range.bodyEnd);
    const ends = callsInRange(ctx, range, REVOKE).length > 0 || /set_status\s*\(\s*(['"])(expired|cancelled)\1/.test(body);
    if (!ends) {
      out.push(finding('plan-change-leaves-old-plan', 'warning', creates[0].nameStart, ctx,
        range.name + ' adds the new membership and leaves the old one active'));
    }
  }

  // The route authorises nothing.
  for (const call of callsNamed(ctx, /^register_rest_route$/)) {
    // `permission_callback` and `__return_true` are quoted strings, so this
    // reads the copy that keeps strings and drops comments. Reading the fully
    // masked copy here found nothing, ever.
    const args = argText(ctx, call);
    if (!/permission_callback/.test(args)) continue;
    // A finding about one part of a file is raised only against that part. A
    // gateway webhook route is authenticated by its signature rather than by a
    // capability, so a permissive callback there is correct. Only a route whose
    // path says it serves member content is held to this.
    const route = literalArgs(ctx.masked, ctx.code, call).find((v) => v.startsWith('/'));
    if (!route || !MEMBER_ROUTE.test(route)) continue;
    const trivial = /__return_true/.test(args)
      || /permission_callback[^,]*=>\s*(function|fn)\s*\([^)]*\)\s*(=>\s*)?\{?\s*return\s+true/.test(args);
    if (trivial) {
      out.push(finding('member-route-permission-callback-trivial', 'error', call.nameStart, ctx,
        'the route is registered with a permission callback that always allows'));
    }
  }

  return out;
}

// The other routes to the same content are not gated. In markup this looks
// like the member content being present and hidden rather than absent.
function runHtml(ctx, out) {
  const re = /<([a-z][a-z0-9-]*)\b([^>]*)>/gi;
  let m = re.exec(ctx.masked);
  while (m) {
    const attrsMasked = m[2];
    const attrsOriginal = ctx.code.slice(m.index + 1 + m[1].length, m.index + m[0].length - 1);
    const memberish = /\b(class|data-role|data-plan)\s*=/.test(attrsMasked) && /member|locked|premium|subscriber-only/i.test(attrsOriginal);
    const hidden = /\bhidden\b/.test(attrsMasked) || /display\s*:\s*none/i.test(attrsOriginal) || /\bis-hidden\b|\bscreen-reader-text\b/i.test(attrsOriginal);
    if (memberish && hidden) {
      const close = ctx.masked.indexOf('</' + m[1], m.index);
      const inner = close === -1 ? '' : ctx.code.slice(m.index + m[0].length, close);
      if (inner.replace(/<[^>]*>/g, '').trim().length > 0) {
        out.push({
          id: 'content-gate-only-in-template',
          severity: 'error',
          line: lineAt(ctx.text, m.index),
          detail: 'the member content is in the markup and hidden rather than withheld',
          path: ctx.path,
        });
      }
    }
    m = re.exec(ctx.masked);
  }
  return out;
}

function toRange(f) {
  return { bodyStart: f.bodyStart, bodyEnd: f.bodyEnd, name: f.name };
}
