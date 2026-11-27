<?php
/**
 * Setting a subscription status.
 *
 * One way of writing the status, which is the one the rest of the install is
 * listening to. Everything downstream of a subscription hangs off the
 * transition, so the transition is the only sound place to change it.
 */

function wcsm_pattern_set_status( $subscription_id, $status, $note = '' ) {
	$subscription = wcs_get_subscription( $subscription_id );

	if ( ! $subscription ) {
		return new WP_Error( 'wcsm_unknown_subscription', 'No such subscription.' );
	}

	if ( $subscription->has_status( $status ) ) {
		return true;
	}

	$subscription->update_status( $status, $note );

	return true;
}
