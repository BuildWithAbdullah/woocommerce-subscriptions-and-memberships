<?php
/**
 * Taking the money for an upgrade.
 *
 * Two defects. The new plan is charged immediately and the renewal date is
 * left where it was, so the customer is charged twice in the same week. And
 * the signup fee goes on the switch, which charges an existing customer for
 * starting something they started months ago.
 */

function wcsm_pattern_charge_upgrade( $subscription, $order, $new_plan, $gateway ) {
	$days_remaining = (int) $subscription->get_meta( '_days_remaining' );
	$signup_fee     = (float) $new_plan->get_meta( '_subscription_sign_up_fee' );

	$order->set_total( $new_plan->get_price() + $signup_fee );
	$order->set_billing_period( $new_plan->get_billing_period() );
	$order->calculate_taxes();
	$order->add_order_note( sprintf( 'Upgrade with %d days remaining.', $days_remaining ) );

	$gateway->process_payment( $order->get_id() );

	return $order;
}
