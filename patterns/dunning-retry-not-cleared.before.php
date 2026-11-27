<?php
/**
 * Scheduling the next retry.
 *
 * The attempt cap is there and it is honoured. What is missing is the clearing
 * of whatever was already scheduled, so two failures a day apart leave two
 * retries pending, and from there the number grows with every failure.
 */

const WCSM_PATTERN_MAX_ATTEMPTS = 4;

function wcsm_pattern_schedule_retry( $subscription_id, $attempt, $delay ) {
	if ( $attempt >= WCSM_PATTERN_MAX_ATTEMPTS ) {
		return false;
	}

	as_schedule_single_action( time() + $delay, 'wcsm_pattern_retry_due', array( $subscription_id, $attempt + 1 ) );

	return true;
}
