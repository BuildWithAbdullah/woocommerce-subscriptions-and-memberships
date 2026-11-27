<?php
/**
 * The same switch with nothing in it that mentions an unused period.
 *
 * The contrast case. Exactly the same defect, and it is reported, which shows
 * the limit is about the question being satisfied by an unrelated word rather
 * than about the defect being absent.
 */

function wcsm_limit_price_switch( $subscription, $order, $new_plan ) {
	$promo = (float) $subscription->get_meta( '_promo_balance' );

	$order->set_total( $new_plan->get_price() );
	$order->calculate_taxes();
	$order->set_billing_period( $new_plan->get_billing_period() );
	$order->add_order_note( sprintf( 'Switched with a promo balance of %s.', $promo ) );

	return $order;
}
