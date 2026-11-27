<?php
/**
 * Recording how many attempts have been made.
 *
 * The counter lives on the renewal order. The dunning flow creates a fresh
 * renewal order for each attempt, so the counter it is compared against is
 * always zero and the cap is never reached.
 */

function wcsm_pattern_record_attempt( $order, $attempt ) {
	$order->update_meta_data( '_wcsm_retry_attempts', $attempt );
	$order->save();
}

function wcsm_pattern_read_attempt( $order ) {
	return (int) $order->get_meta( '_wcsm_retry_attempts' );
}
