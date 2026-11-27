<?php
/**
 * Pausing a subscription, and reaching the end of one.
 *
 * Two defects, and they are the same mistake pointed in two directions. A
 * pause is implemented as a cancellation, so there is nothing left to resume.
 * And a subscription that reached its end date is recorded as cancelled, which
 * is the one thing it was not.
 */

function wcsm_pattern_pause_subscription( $subscription ) {
	if ( $subscription->has_status( 'cancelled' ) ) {
		return;
	}

	$subscription->update_status( 'cancelled', 'Paused by the customer.' );
}

function wcsm_pattern_expire_subscription( $subscription ) {
	if ( $subscription->has_status( 'cancelled' ) ) {
		return;
	}

	$subscription->update_status( 'cancelled', 'Reached the end date.' );
}
