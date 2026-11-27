<?php
/**
 * Deciding whether a subscription counts as running.
 *
 * The list is searched strictly and the single status is compared strictly, so
 * only the exact status values match.
 */

function wcsm_pattern_is_running( $subscription ) {
	$running = array( 'active', 'pending-cancel' );

	return in_array( $subscription->get_status(), $running, true );
}

function wcsm_pattern_is_cancelled( $status ) {
	return 'cancelled' === $status;
}
