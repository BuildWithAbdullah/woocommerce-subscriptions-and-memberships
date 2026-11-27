<?php
/**
 * Putting a subscription on hold after a failed charge.
 *
 * Nothing compares the status being written to the status it already has, so a
 * second failure fires the on hold transition again. The customer gets the
 * email twice, and anything hanging off the transition that is not itself
 * idempotent runs twice.
 */

function wcsm_pattern_hold_subscription( $subscription, $note ) {
	$subscription->update_status( 'on-hold', $note );
	$subscription->save();
}
