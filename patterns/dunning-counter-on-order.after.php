<?php
/**
 * Recording how many attempts have been made.
 *
 * The counter lives on the subscription, which is the thing that outlives the
 * orders, so a new renewal order for the third attempt still reads three.
 */

function wcsm_pattern_record_attempt( $subscription, $attempt ) {
	$subscription->update_meta_data( '_wcsm_retry_attempts', $attempt );
	$subscription->save();
}

function wcsm_pattern_read_attempt( $subscription ) {
	return (int) $subscription->get_meta( '_wcsm_retry_attempts' );
}
