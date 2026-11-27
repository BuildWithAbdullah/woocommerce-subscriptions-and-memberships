<?php
/**
 * Recognising a redelivered event.
 *
 * The key is built from the subscription rather than from the event, so the
 * second genuine event for the same subscription is thrown away as a
 * duplicate. A renewal that follows a payment method change is silently never
 * applied.
 */

function wcsm_pattern_handle_billing_webhook( WP_REST_Request $request ) {
	$raw = $request->get_body();

	if ( ! hash_equals( hash_hmac( 'sha256', $raw, WCSM_PATTERN_WEBHOOK_SECRET ), (string) $request->get_header( 'x-gateway-signature' ) ) ) {
		status_header( 400 );

		return;
	}

	$event           = json_decode( $raw, true );
	$subscription_id = (int) $event['data']['subscription_id'];

	if ( get_transient( 'wcsm_processed_subscription_' . $subscription_id ) ) {
		wp_send_json_success( array( 'duplicate' => true ) );
	}

	set_transient( 'wcsm_processed_subscription_' . $subscription_id, 1, WEEK_IN_SECONDS );

	as_enqueue_async_action( 'wcsm_pattern_apply_event', array( $subscription_id ) );

	wp_send_json_success();
}
