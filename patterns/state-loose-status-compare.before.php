<?php
/**
 * Deciding whether a subscription counts as running.
 *
 * The list is searched without the strict flag and the single status is
 * compared loosely, so values nobody intended compare equal to the ones that
 * were meant.
 */

function wcsm_pattern_is_running( $subscription ) {
	$running = array( 'active', 'pending-cancel' );

	return in_array( $subscription->get_status(), $running );
}

function wcsm_pattern_is_cancelled( $status ) {
	return $status == 'cancelled';
}
