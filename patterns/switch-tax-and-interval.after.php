<?php
/**
 * Applying the new plan to the subscription.
 *
 * Tax is recalculated from the new product and the customer address, because
 * that is what decides the rate, and the billing period and interval move to
 * the new plan at the same time as the price.
 */

function wcsm_pattern_apply_switch( $subscription, $new_plan ) {
	$days_remaining = (int) $subscription->get_meta( '_days_remaining' );

	$subscription->set_total( $new_plan->get_price() );
	$subscription->set_billing_period( $new_plan->get_billing_period() );
	$subscription->set_billing_interval( $new_plan->get_billing_interval() );
	$subscription->calculate_taxes();
	$subscription->calculate_totals();
	$subscription->add_order_note( sprintf( 'Moved to plan %d with %d days remaining.', $new_plan->get_id(), $days_remaining ) );
	$subscription->save();

	return $subscription;
}
