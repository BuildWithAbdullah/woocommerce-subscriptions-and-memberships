<?php
/**
 * The same cancel path with the helper declared in the same file.
 *
 * The contrast case, and for a limit that manufactures a finding the contrast
 * has to be clean. One level of indirection inside the file is followed, the
 * unscheduling is seen, and nothing is reported.
 */

function wcsm_limit_start_subscription( $subscription ) {
	as_schedule_single_action( $subscription->get_time( 'next_payment' ), 'wcsm_limit_renewal_due', array( $subscription->get_id() ) );
}

function wcsm_limit_clear_schedule_for( $subscription_id ) {
	as_unschedule_all_actions( 'wcsm_limit_renewal_due', array( $subscription_id ) );
}

function wcsm_limit_cancel_subscription( $subscription ) {
	wcsm_limit_clear_schedule_for( $subscription->get_id() );

	$subscription->cancel_order();
	$subscription->save();
}
