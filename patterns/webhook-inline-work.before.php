<?php
/**
 * The callback that keeps subscriptions in step with the gateway.
 *
 * The whole job is done before the provider is answered, so a slow run becomes
 * a timeout, a retry, and two copies of the work. The second copy is where an
 * idempotency bug is usually discovered.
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

	switch ( $event['type'] ) {
		case 'invoice.paid':
			foreach ( $event['data']['lines'] as $line ) {
				wp_remote_post( 'https://ledger.example.test/entries', array( 'body' => $line ) );
			}

			wp_send_json_success();
			break;

		default:
			do_action( 'wcsm_pattern_unhandled_event', $event['type'], $event['id'] );
			wp_send_json_success( array( 'handled' => false ) );
	}
}
