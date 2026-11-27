<?php
/**
 * Ending a subscription.
 *
 * Cancelling unschedules the renewal first, so nothing is left in the queue
 * pointing at a subscription that has ended.
 */

function wcsm_pattern_start_subscription( $subscription ) {
	as_schedule_single_action( $subscription->get_time( 'next_payment' ), 'wcsm_pattern_renewal_due', array( $subscription->get_id() ) );
}

function wcsm_pattern_cancel_subscription( $subscription ) {
	as_unschedule_all_actions( 'wcsm_pattern_renewal_due', array( $subscription->get_id() ) );

	$subscription->add_order_note( 'Cancelled on request.' );
	$subscription->save();
}
