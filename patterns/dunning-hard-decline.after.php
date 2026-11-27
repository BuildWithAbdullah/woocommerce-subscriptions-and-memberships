<?php
/**
 * Handling a failed renewal payment.
 *
 * The decline code decides whether there is anything to retry. A hard decline
 * goes straight to asking the customer for a different card, because no number
 * of attempts will change the answer.
 */

const WCSM_PATTERN_HARD_DECLINES = array( 'card_declined', 'do_not_honour', 'pickup_card', 'stolen_card', 'lost_card' );

function wcsm_pattern_on_payment_failed( $subscription, $result ) {
	if ( 'on-hold' !== $subscription->get_status() ) {
		$subscription->update_status( 'on-hold', 'Renewal payment failed.' );
	}

	WC()->mailer()->emails['WC_Email_Subscription_Payment_Failed']->trigger( $subscription->get_id() );

	$decline_code = isset( $result->decline_code ) ? $result->decline_code : '';

	if ( in_array( $decline_code, WCSM_PATTERN_HARD_DECLINES, true ) ) {
		do_action( 'wcsm_pattern_payment_method_required', $subscription->get_id(), $decline_code );

		return;
	}

	as_schedule_single_action( time() + DAY_IN_SECONDS, 'wcsm_pattern_retry_due', array( $subscription->get_id() ) );
}
