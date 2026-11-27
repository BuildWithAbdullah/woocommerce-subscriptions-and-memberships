<?php
/**
 * Cancelling a subscription.
 *
 * The request moves the subscription to pending cancellation, which keeps
 * access to the end of the term the customer has paid for, and records the end
 * date at that moment so everything that reads the end date agrees with the
 * status.
 */

function wcsm_pattern_cancel_subscription( $subscription, $reason ) {
	if ( $subscription->has_status( array( 'cancelled', 'pending-cancel' ) ) ) {
		return true;
	}

	$end_of_prepaid_term = $subscription->get_date( 'next_payment' );

	$subscription->update_dates(
		array(
			'end' => $end_of_prepaid_term ? $end_of_prepaid_term : current_time( 'mysql', true ),
		)
	);

	$subscription->update_status( $end_of_prepaid_term ? 'pending-cancel' : 'cancelled', $reason );
	$subscription->save();

	return true;
}
