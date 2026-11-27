<?php
/**
 * Recognising a redelivered event.
 *
 * The key is the event id, which is the only value that identifies one
 * delivery. Two different events for the same subscription are two different
 * keys, and the same event twice is one.
 */

function wcsm_pattern_handle_billing_webhook( WP_REST_Request $request ) {
	$raw = $request->get_body();

	if ( ! hash_equals( hash_hmac( 'sha256', $raw, WCSM_PATTERN_WEBHOOK_SECRET ), (string) $request->get_header( 'x-gateway-signature' ) ) ) {
		status_header( 400 );

		return;
	}

	$event = json_decode( $raw, true );

	if ( get_transient( 'wcsm_processed_event_' . $event['id'] ) ) {
		wp_send_json_success( array( 'duplicate' => true ) );
	}

	set_transient( 'wcsm_processed_event_' . $event['id'], 1, WEEK_IN_SECONDS );

	as_enqueue_async_action( 'wcsm_pattern_apply_event', array( $event['id'] ) );

	wp_send_json_success();
}
