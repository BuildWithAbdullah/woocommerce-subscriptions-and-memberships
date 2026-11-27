<?php
/**
 * Taking the money for an upgrade.
 *
 * The signup fee is for starting, so an existing customer changing plan does
 * not pay it again. The immediate charge starts a new billing period, so the
 * next payment date moves with it rather than arriving a week later.
 */

function wcsm_pattern_charge_upgrade( $subscription, $order, $new_plan, $gateway ) {
	$days_remaining = (int) $subscription->get_meta( '_days_remaining' );

	$order->set_total( $new_plan->get_price() );
	$order->set_billing_period( $new_plan->get_billing_period() );
	$order->calculate_taxes();
	$order->add_order_note( sprintf( 'Upgrade with %d days remaining, no signup fee on a switch.', $days_remaining ) );

	$result = $gateway->process_payment( $order->get_id() );

	if ( $result['result'] === 'success' ) {
		$subscription->update_dates(
			array(
				'next_payment' => wcs_add_months( time(), (int) $new_plan->get_billing_interval() ),
			)
		);
	}

	return $order;
}
