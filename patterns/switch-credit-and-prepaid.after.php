<?php
/**
 * Pricing a change of plan.
 *
 * The unused part of the period is worked out from the days remaining and
 * credited, and the result is floored at zero so a downgrade is a smaller
 * charge rather than a negative one. Anything left over stays on the
 * subscription as credit against the next renewal.
 */

function wcsm_pattern_price_switch( $subscription, $order, $new_plan ) {
	$period_days    = (int) $subscription->get_meta( '_period_days' );
	$days_remaining = (int) $subscription->get_meta( '_days_remaining' );
	$paid           = (float) $subscription->get_total();

	$credit = $period_days > 0 ? $paid * ( $days_remaining / $period_days ) : 0.0;
	$charge = max( 0.0, $new_plan->get_price() - $credit );

	if ( $credit > $new_plan->get_price() ) {
		$subscription->update_meta_data( '_carried_credit', $credit - $new_plan->get_price() );
		$subscription->save();
	}

	$order->set_total( $charge );
	$order->calculate_taxes();
	$order->set_billing_period( $new_plan->get_billing_period() );
	$order->add_order_note( sprintf( 'Switched from plan %d.', $subscription->get_meta( '_plan_id' ) ) );

	return $order;
}
