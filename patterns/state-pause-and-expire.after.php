<?php
/**
 * Pausing a subscription, and reaching the end of one.
 *
 * A pause holds the subscription, which keeps its dates, its trial state and
 * its payment token, so resuming has something to resume. An end date reached
 * is an expiry, which is a subscription that completed rather than one that
 * was stopped.
 */

function wcsm_pattern_pause_subscription( $subscription ) {
	if ( $subscription->has_status( 'on-hold' ) ) {
		return;
	}

	$subscription->update_status( 'on-hold', 'Paused by the customer.' );
}

function wcsm_pattern_expire_subscription( $subscription ) {
	if ( $subscription->has_status( 'expired' ) ) {
		return;
	}

	$subscription->update_status( 'expired', 'Reached the end date.' );
}
