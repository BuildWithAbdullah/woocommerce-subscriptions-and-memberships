<?php
/**
 * Reaching the end of a trial.
 *
 * The subscription becomes active and nothing is charged, so the trial quietly
 * becomes a free plan until somebody reads a revenue report.
 */

function wcsm_pattern_on_trial_end( $subscription ) {
	if ( $subscription->has_status( 'active' ) ) {
		return;
	}

	$subscription->update_status( 'active', 'Trial ended.' );
	$subscription->save();
}
