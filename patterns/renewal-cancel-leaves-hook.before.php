<?php
/**
 * Ending a subscription.
 *
 * The renewal action stays in the queue after the subscription has ended, so
 * it fires against a subscription that no longer has a reason to be charged.
 */

function wcsm_pattern_start_subscription( $subscription ) {
	as_schedule_single_action( $subscription->get_time( 'next_payment' ), 'wcsm_pattern_renewal_due', array( $subscription->get_id() ) );
}

function wcsm_pattern_cancel_subscription( $subscription ) {
	$subscription->add_order_note( 'Cancelled on request.' );
	$subscription->save();
}
