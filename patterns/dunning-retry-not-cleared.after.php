<?php
/**
 * Scheduling the next retry.
 *
 * Anything already queued for this subscription is removed before the next
 * attempt is scheduled, so there is never more than one retry pending.
 */

const WCSM_PATTERN_MAX_ATTEMPTS = 4;

function wcsm_pattern_schedule_retry( $subscription_id, $attempt, $delay ) {
	if ( $attempt >= WCSM_PATTERN_MAX_ATTEMPTS ) {
		return false;
	}

	as_unschedule_all_actions( 'wcsm_pattern_retry_due', array( $subscription_id ) );

	as_schedule_single_action( time() + $delay, 'wcsm_pattern_retry_due', array( $subscription_id, $attempt + 1 ) );

	return true;
}
