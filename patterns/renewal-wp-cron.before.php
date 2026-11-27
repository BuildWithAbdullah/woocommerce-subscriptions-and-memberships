<?php
/**
 * Scheduling the next renewal.
 *
 * Two defects. The schedule exists only as a wp-cron event, so it fires when a
 * visitor arrives and not when the payment is due. And the next date is worked
 * out with a relative month, which overflows at the end of a short month.
 */

function wcsm_pattern_schedule_renewal( $subscription_id, $paid_at ) {
	$next = strtotime( '+1 month', $paid_at );

	wp_schedule_single_event( $next, 'wcsm_pattern_renewal_due', array( $subscription_id ) );

	return $next;
}

function wcsm_pattern_schedule_monthly_sweep() {
	wp_schedule_event( time(), 'daily', 'wcsm_pattern_renewal_sweep' );
}
