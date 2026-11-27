// Payment method lifecycle.

import {
  callsNamed, argText, functionsMatching, callsInRange, finding,
  hooksOf, callbackBodyFor, calleeMatches,
} from './support.mjs';
import { literalArgs } from '../scan/read.mjs';
import { lineOfKey } from './renewals.mjs';
import { configuresAnything } from './dunning.mjs';

const RENEWAL_FN = /renewal|scheduled_subscription_payment|process_recurring/i;
const SIGNUP_FN = /signup|sign_up|subscription_created|process_payment|create_subscription/i;
const CHANGE_FN = /change_payment_method|update_payment_method|payment_method_updated/i;
const TRIAL_FN = /trial/i;
const CHARGE = /^(charge|create_charge|create_payment|create_payment_intent|capture|pay)$/;
const STORE_TOKEN = /^(add_payment_token|save_payment_token|set_payment_token|store_token)$/;
const LOG = /^(error_log|log|debug|info|notice|warning|error|critical|alert|emergency|console_log)$/;
const AUTHORISE = /^(create_setup_intent|authorize|authorise|verify_payment_method|zero_amount_authorisation|setup)$/;

export const id = 'payment-methods';

export function run(ctx) {
  const out = [];
  if (ctx.kind === 'json' || ctx.kind === 'conf') return runConfig(ctx, out);
  if (ctx.kind !== 'php' && ctx.kind !== 'js') return out;

  const whole = ctx.code;
  const renewalFns = functionsMatching(ctx, RENEWAL_FN).map(toRange);

  for (const range of renewalFns) {
    const loadsToken = callsInRange(ctx, range, /^(get_token|get_customer_tokens|get_payment_token)$/).length > 0
      || calleeMatches(ctx, /WC_Payment_Tokens::get/).some((c) => inRange(c, range));

    // An expiry that is already known is not acted on.
    if (loadsToken && !/exp_month|exp_year|expiry|expires|get_expiry/i.test(whole)) {
      out.push(finding('card-expiry-not-checked-before-renewal', 'warning', range.bodyStart, ctx,
        range.name + ' loads the stored card without ever looking at its expiry'));
    }

    // The charge is sent as though a customer were present.
    for (const charge of callsInRange(ctx, range, CHARGE)) {
      const args = argText(ctx, charge);
      if (!/off_session|offSession|merchant_initiated|unscheduled|recurring|MIT/.test(args)) {
        out.push(finding('renewal-charge-not-off-session', 'error', charge.nameStart, ctx,
          'the renewal charge in ' + range.name + ' is not marked off session'));
      }
    }
  }

  // The agreement to charge later is not stored.
  for (const range of functionsMatching(ctx, SIGNUP_FN).map(toRange)) {
    if (RENEWAL_FN.test(range.name)) continue;
    const stores = callsInRange(ctx, range, STORE_TOKEN);
    if (stores.length === 0) continue;
    const body = ctx.code.slice(range.bodyStart, range.bodyEnd);
    if (!/mandate|agreement_id|setup_intent|network_transaction_id|authorisation_reference/i.test(body)) {
      out.push(finding('mandate-not-recorded-at-signup', 'error', stores[0].nameStart, ctx,
        range.name + ' stores a token with no mandate reference beside it'));
    }
  }

  // The fixed card is not used until the next scheduled attempt.
  for (const range of functionsMatching(ctx, CHANGE_FN).map(toRange)) {
    const retried = callsInRange(ctx, range, /^(retry_renewal|process_renewal|schedule_retry|wp_schedule_single_event|as_schedule_single_action|retry_payment)$/);
    if (retried.length === 0) {
      out.push(finding('payment-method-change-does-not-retry-renewal', 'warning', range.bodyStart, ctx,
        range.name + ' stores the new method and leaves the failed renewal waiting'));
    }
  }

  // The full number leaves the gateway boundary.
  for (const call of callsNamed(ctx, LOG)) {
    // Read the copy that keeps strings, so a value interpolated into a
    // template literal is seen. The fully masked copy blanks the whole
    // template, substitutions included, and this check needs what is in them.
    const args = argText(ctx, call);
    const identifier = /\$(pan|card_number|cc_number|full_card_number)\b|(->|\.)(number|card_number|pan)\b/.test(args);
    const keyed = /\[\s*(['"])(number|card_number|pan|cc_number)\1\s*\]/.test(args);
    if (identifier || keyed) {
      out.push(finding('card-number-written-to-log', 'error', call.nameStart, ctx,
        call.name + ' is given the card number itself'));
    }
  }

  // The endpoint accepts a request it has not authenticated.
  for (const hook of hooksOf(ctx)) {
    if (!hook.name || !/^wp_ajax/.test(hook.name)) continue;
    if (!/payment_method|payment-method/i.test(hook.name)) continue;
    const body = callbackBodyFor(ctx, hook);
    if (!body) continue;
    const guarded = callsInRange(ctx, body, /^(check_ajax_referer|wp_verify_nonce|current_user_can|check_admin_referer)$/).length > 0;
    if (!guarded) {
      out.push(finding('payment-method-endpoint-unprotected', 'error', hook.call.nameStart, ctx,
        hook.name + ' changes the payment method with no nonce or capability check'));
    }
  }
  for (const call of callsNamed(ctx, /^register_rest_route$/)) {
    const values = literalArgs(ctx.masked, ctx.text, call);
    if (!values.some((v) => /payment-method|payment_method/i.test(v))) continue;
    // A quoted key, so this reads the copy that keeps strings.
    if (!/permission_callback/.test(argText(ctx, call))) {
      out.push(finding('payment-method-endpoint-unprotected', 'error', call.nameStart, ctx,
        'the payment method route is registered with no permission callback'));
    }
  }

  // The token is not confirmed to belong to the customer.
  const tokenLookups = [
    ...calleeMatches(ctx, /WC_Payment_Tokens::get$/),
    ...callsNamed(ctx, /^get_payment_token_by_id$/),
  ];
  for (const call of tokenLookups) {
    const owner = ownerCheckedNear(ctx, call);
    if (!owner) {
      out.push(finding('payment-token-used-without-ownership-check', 'error', call.nameStart, ctx,
        'a payment token is loaded by id with nothing comparing its owner to the current user'));
    }
  }

  // The card is never tested before the first real charge.
  for (const range of functionsMatching(ctx, TRIAL_FN).map(toRange)) {
    const stores = callsInRange(ctx, range, STORE_TOKEN);
    if (stores.length === 0) continue;
    const authorised = callsInRange(ctx, range, AUTHORISE).length > 0;
    if (!authorised) {
      out.push(finding('free-trial-takes-no-card-authorisation', 'warning', stores[0].nameStart, ctx,
        range.name + ' stores a card for a trial without authorising it'));
    }
  }

  return out;
}

function ownerCheckedNear(ctx, call) {
  const fn = ctx.functions.find((f) => call.nameStart >= f.bodyStart && call.nameStart < f.bodyEnd);
  const range = fn ? { bodyStart: fn.bodyStart, bodyEnd: fn.bodyEnd } : { bodyStart: 0, bodyEnd: ctx.code.length };
  const body = ctx.code.slice(range.bodyStart, range.bodyEnd);
  return /get_current_user_id|get_user_id\s*\(\s*\)\s*(===|==|!==|!=)|->get_user_id\(\)/.test(body)
    && /get_current_user_id/.test(body);
}

function toRange(f) {
  return { bodyStart: f.bodyStart, bodyEnd: f.bodyEnd, name: f.name };
}

function inRange(call, range) {
  return call.nameStart >= range.bodyStart && call.nameStart < range.bodyEnd;
}

function runConfig(ctx, out) {
  const cfg = ctx.config;
  if (!configuresAnything(cfg)) return out;
  const trial = cfg.trial || {};
  const authorise = trial.authoriseCard !== undefined ? trial.authoriseCard : cfg['trial.authoriseCard'];
  if (authorise === false) {
    out.push({
      id: 'free-trial-takes-no-card-authorisation',
      severity: 'warning',
      line: lineOfKey(ctx, 'authoriseCard'),
      detail: 'the configuration turns off the card authorisation at trial signup',
      path: ctx.path,
    });
  }
  return out;
}
