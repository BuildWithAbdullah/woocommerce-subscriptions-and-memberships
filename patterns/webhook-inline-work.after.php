<?php
/**
 * The callback that keeps subscriptions in step with the gateway.
 *
 * The work is queued and the provider is answered immediately, so the handler
 * cannot cause the timeout that produces the redelivery in the first place.
 */

function wcsm_pattern_handle_sync_webhook( WP_REST_Request $request ) {
	$raw = $request->get_body();

	if ( ! hash_equals( hash_hmac( 'sha256', $raw, WCSM_PATTERN_WEBHOOK_SECRET ), (string) $request->get_header( 'x-gateway-signature' ) ) ) {
		status_header( 400 );

		return;
	}

	$event = json_decode( $raw, true );

	if ( get_transient( 'wcsm_event_' . $event['id'] ) ) {
		wp_send_json_success( array( 'duplicate' => true ) );
	}

	set_transient( 'wcsm_event_' . $event['id'], 1, WEEK_IN_SECONDS );

	$known = array( 'invoice.paid', 'invoice.payment_failed', 'subscription.cancelled' );

	if ( ! in_array( $event['type'], $known, true ) ) {
		do_action( 'wcsm_pattern_unhandled_event', $event['type'], $event['id'] );

		wp_send_json_success( array( 'handled' => false ) );
	}

	as_enqueue_async_action( 'wcsm_pattern_apply_event', array( $event['id'] ) );

	wp_send_json_success( array( 'queued' => true ) );
}
