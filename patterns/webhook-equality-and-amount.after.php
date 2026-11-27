<?php
/**
 * Applying an amount the gateway reported.
 *
 * The signature is compared in constant time, and the amount is read back from
 * the gateway against the subscription this site already knows about, so a
 * replayed body with a changed figure changes nothing.
 */

function wcsm_pattern_handle_amount_webhook( WP_REST_Request $request ) {
	$raw       = $request->get_body();
	$signature = (string) $request->get_header( 'x-gateway-signature' );
	$expected  = hash_hmac( 'sha256', $raw, WCSM_PATTERN_WEBHOOK_SECRET );

	if ( ! hash_equals( $expected, $signature ) ) {
		status_header( 400 );

		return;
	}

	$event = json_decode( $raw, true );

	if ( get_transient( 'wcsm_processed_event_' . $event['id'] ) ) {
		wp_send_json_success( array( 'duplicate' => true ) );
	}

	set_transient( 'wcsm_processed_event_' . $event['id'], 1, WEEK_IN_SECONDS );

	$subscription = wcs_get_subscription( (int) $event['data']['subscription_id'] );
	$invoice      = wcsm_pattern_fetch_invoice( $event['data']['invoice_id'] );

	if ( (int) $invoice->subscription_id === $subscription->get_id() ) {
		$subscription->set_total( $invoice->amount_total );
		$subscription->save();
	}

	wp_send_json_success();
}
