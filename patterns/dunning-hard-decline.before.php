<?php
/**
 * Handling a failed renewal payment.
 *
 * Every decline is put on the same schedule. A card reported stolen and a card
 * that was briefly over its limit are different answers, and retrying the
 * first one spends attempts the second one needed.
 */

function wcsm_pattern_on_payment_failed( $subscription, $result ) {
	if ( 'on-hold' !== $subscription->get_status() ) {
		$subscription->update_status( 'on-hold', 'Renewal payment failed.' );
	}

	WC()->mailer()->emails['WC_Email_Subscription_Payment_Failed']->trigger( $subscription->get_id() );

	as_schedule_single_action( time() + DAY_IN_SECONDS, 'wcsm_pattern_retry_due', array( $subscription->get_id() ) );
}
