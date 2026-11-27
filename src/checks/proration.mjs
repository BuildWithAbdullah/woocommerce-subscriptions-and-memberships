// Plan changes and proration.

import {
  argText, functionsMatching, callsInRange, finding, loopRanges, callsNamed,
} from './support.mjs';

const SWITCH_FN = /switch|prorat|plan_change|change_plan|upgrade|downgrade/i;
const CHARGE_NOW = /^(payment_complete|charge|create_charge|create_payment|process_payment|capture)$/;
const MOVE_DATE = /^(update_dates|set_date|schedule_next_payment|set_next_payment)$/;

export const id = 'proration';

export function run(ctx) {
  const out = [];
  if (ctx.kind !== 'php' && ctx.kind !== 'js') return out;

  for (const fn of functionsMatching(ctx, SWITCH_FN)) {
    const range = { bodyStart: fn.bodyStart, bodyEnd: fn.bodyEnd, name: fn.name };
    const body = ctx.code.slice(range.bodyStart, range.bodyEnd);
    const maskedBody = ctx.masked.slice(range.bodyStart, range.bodyEnd);

    // The prorated credit is not floored at zero.
    // The minus must be a real subtraction. A member access arrow contains a
    // minus, so `$credit = $subscription->get_total();` would otherwise read as
    // a subtraction whose text mentions a total.
    const subtraction = /\$?[A-Za-z_$][A-Za-z0-9_$]*\s*=\s*[^;\n]*-(?!>)[^;\n]*;/.exec(maskedBody);
    const assignsMoney = subtraction && /charge|total|amount|due/i.test(ctx.code.slice(range.bodyStart + subtraction.index, range.bodyStart + subtraction.index + subtraction[0].length));
    const floored = callsInRange(ctx, range, /^(max)$/).length > 0 || /Math\.max\s*\(\s*0/.test(maskedBody);
    if (assignsMoney && !floored) {
      out.push(finding('switch-credit-not-floored-at-zero', 'error', range.bodyStart + subtraction.index, ctx,
        range.name + ' subtracts a credit without flooring the result at zero'));
    }

    // The unused part of the period is not credited.
    const writesTotal = callsInRange(ctx, range, /^(set_total|set_subtotal|add_item|add_product)$/);
    if (writesTotal.length > 0 && !/remaining|days_left|unused|prepaid|days_remaining/i.test(body)) {
      out.push(finding('switch-ignores-remaining-prepaid-days', 'warning', writesTotal[0].nameStart, ctx,
        range.name + ' prices the new plan without crediting the days already paid for'));
    }

    // Tax is copied rather than recalculated.
    if (writesTotal.length > 0) {
      const recalculated = callsInRange(ctx, range, /^(calculate_taxes|calculate_totals)$/).length > 0;
      const copiesTax = /set_total_tax|get_total_tax|_tax_amount|copy_tax/i.test(body);
      if (!recalculated || copiesTax) {
        out.push(finding('switch-does-not-recalculate-tax', 'error', writesTotal[0].nameStart, ctx,
          range.name + ' sets a new total without recalculating tax on it'));
      }
    }

    // The interval of the new plan is not applied.
    const priceWrites = callsInRange(ctx, range, /^(set_total|set_subtotal|update_meta_data|update_post_meta)$/)
      .filter((c) => /price|total|subtotal/i.test(argText(ctx, c)));
    if (priceWrites.length > 0 && !/subscription_period|billing_period|set_billing_period|subscription_interval|billing_interval/i.test(body)) {
      out.push(finding('switch-changes-price-not-interval', 'warning', priceWrites[0].nameStart, ctx,
        range.name + ' changes what is charged without changing how often'));
    }

    // Rounding is applied per line rather than to the total.
    const loops = loopRanges(ctx).filter((r) => r.start >= range.bodyStart && r.start < range.bodyEnd);
    const roundsInLoop = callsInRange(ctx, range, /^(round|number_format)$/)
      .filter((c) => loops.some((l) => c.nameStart >= l.bodyStart && c.nameStart < l.bodyEnd));
    if (roundsInLoop.length > 0) {
      out.push(finding('proration-rounds-each-line-independently', 'warning', roundsInLoop[0].nameStart, ctx,
        range.name + ' rounds every line inside the loop before they are summed'));
    }

    // The old plan is overwritten rather than recorded.
    const changesPlan = priceWrites.length > 0 || callsInRange(ctx, range, /^(set_product_id|set_variation_id)$/).length > 0;
    if (changesPlan && !/add_order_note|switched_from|previous_plan|_switch_from|record_switch/i.test(body)) {
      out.push(finding('switch-not-recorded', 'warning', range.bodyStart, ctx,
        range.name + ' overwrites the plan without recording what it was'));
    }

    // The next payment date is not moved after an immediate charge.
    const chargesNow = callsInRange(ctx, range, CHARGE_NOW);
    if (chargesNow.length > 0) {
      const movesDate = callsInRange(ctx, range, MOVE_DATE).length > 0;
      if (!movesDate) {
        out.push(finding('switch-charges-now-and-at-renewal', 'error', chargesNow[0].nameStart, ctx,
          range.name + ' charges immediately and leaves the renewal date where it was'));
      }
    }

    // The signup fee is treated as part of the new plan total.
    if (/sign_up_fee|signup_fee/i.test(body)) {
      const forgiven = /existing|already_paid|is_switch|skip_signup_fee|no_signup_fee/i.test(body);
      if (!forgiven) {
        out.push(finding('switch-recharges-signup-fee', 'error', range.bodyStart, ctx,
          range.name + ' adds the signup fee to a plan change'));
      }
    }
  }

  void callsNamed;
  return out;
}
