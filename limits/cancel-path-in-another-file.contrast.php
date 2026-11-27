<?php
/**
 * The same cancel path beside the code that queues the renewal.
 *
 * The contrast case. Nothing about the cancel path has changed, and it is
 * reported, which shows the limit is the file boundary rather than the cancel
 * path being correct.
 */

function wcsm_limit_start_subscription( $subscription ) {
	as_schedule_single_action( $subscription->get_time( 'next_payment' ), 'wcsm_limit_renewal_due', array( $subscription->get_id() ) );
}

function wcsm_limit_cancel_subscription( $subscription ) {
	$subscription->cancel_order();
	$subscription->add_order_note( 'Cancelled by an administrator.' );
	$subscription->save();
}
