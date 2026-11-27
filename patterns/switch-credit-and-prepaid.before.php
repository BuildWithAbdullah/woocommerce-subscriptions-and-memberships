<?php
/**
 * Pricing a change of plan.
 *
 * Two defects. The credit is subtracted without flooring the result at zero,
 * so a downgrade part way through a paid period produces a negative total that
 * is either a refund nobody approved or an order the gateway rejects. And
 * nothing credits the days already paid for, so the customer pays twice for
 * the same days at the moment they are giving you more money.
 */

function wcsm_pattern_price_switch( $subscription, $order, $new_plan ) {
	$credit = (float) $subscription->get_meta( '_account_credit' );
	$charge = $new_plan->get_price() - $credit;

	$order->set_total( $charge );
	$order->calculate_taxes();
	$order->set_billing_period( $new_plan->get_billing_period() );
	$order->add_order_note( sprintf( 'Switched from plan %d.', $subscription->get_meta( '_plan_id' ) ) );

	return $order;
}
