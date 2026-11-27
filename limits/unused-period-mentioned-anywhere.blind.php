<?php
/**
 * A plan switch that credits nothing, in a function that happens to mention a
 * credit.
 *
 * The question asked is whether the function mentions the unused part of the
 * period, and any occurrence of one of those words anywhere in it answers yes.
 * Here the only mention is an unrelated account credit, so the switch that
 * does not credit the days already paid for is not reported.
 */

function wcsm_limit_price_switch( $subscription, $order, $new_plan ) {
	$promo = (float) $subscription->get_meta( '_unused_promo_balance' );

	$order->set_total( $new_plan->get_price() );
	$order->calculate_taxes();
	$order->set_billing_period( $new_plan->get_billing_period() );
	$order->add_order_note( sprintf( 'Switched with a promo balance of %s.', $promo ) );

	return $order;
}
