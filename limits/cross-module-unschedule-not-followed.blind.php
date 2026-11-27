<?php
/**
 * A cancel path that unschedules through a helper in another module.
 *
 * One level of indirection is followed and only within the same file. The
 * helper here is declared elsewhere, so the unscheduling it does is not seen
 * and the cancel path is reported although it is correct. This limit
 * manufactures a finding rather than hiding one.
 */

function wcsm_limit_start_subscription( $subscription ) {
	as_schedule_single_action( $subscription->get_time( 'next_payment' ), 'wcsm_limit_renewal_due', array( $subscription->get_id() ) );
}

function wcsm_limit_cancel_subscription( $subscription ) {
	WCSM_Limit_Schedule_Bridge::clear_for( $subscription->get_id() );

	$subscription->cancel_order();
	$subscription->save();
}
