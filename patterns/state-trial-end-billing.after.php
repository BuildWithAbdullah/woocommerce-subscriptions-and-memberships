<?php
/**
 * Reaching the end of a trial.
 *
 * The end of a trial is the first payment. It is taken first, and the
 * subscription becomes active only if it succeeded; if it did not, the failure
 * goes to the same dunning path as any other failed renewal.
 */

function wcsm_pattern_on_trial_end( $subscription, $gateway ) {
	if ( $subscription->has_status( 'active' ) ) {
		return;
	}

	$result = $gateway->charge(
		array(
			'amount'          => $subscription->get_total(),
			'off_session'     => true,
			'idempotency_key' => 'trial-end-' . $subscription->get_id(),
		)
	);

	if ( ! $result->ok ) {
		do_action( 'wcsm_pattern_renewal_payment_failed', $subscription->get_id(), $result->decline_code );

		return;
	}

	$subscription->update_status( 'active', 'Trial ended and the first payment was taken.' );
	$subscription->save();
}
