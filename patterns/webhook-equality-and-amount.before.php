<?php
/**
 * Applying an amount the gateway reported.
 *
 * Two defects. The signature is recomputed correctly and then compared with an
 * ordinary equality test, which returns on the first wrong byte and can be
 * timed. And the amount is taken from the payload and written onto the
 * subscription, although the signature says who sent the body and nothing
 * about which subscription the amount belongs to.
 */

function wcsm_pattern_handle_amount_webhook( WP_REST_Request $request ) {
	$raw       = $request->get_body();
	$signature = (string) $request->get_header( 'x-gateway-signature' );
	$expected  = hash_hmac( 'sha256', $raw, WCSM_PATTERN_WEBHOOK_SECRET );

	if ( $expected != $signature ) {
		status_header( 400 );

		return;
	}

	$event = json_decode( $raw, true );

	if ( get_transient( 'wcsm_processed_event_' . $event['id'] ) ) {
		wp_send_json_success( array( 'duplicate' => true ) );
	}

	set_transient( 'wcsm_processed_event_' . $event['id'], 1, WEEK_IN_SECONDS );

	$subscription = wcs_get_subscription( (int) $event['data']['subscription_id'] );

	$subscription->set_total( $event['data']['amount_total'] );
	$subscription->save();

	wp_send_json_success();
}
