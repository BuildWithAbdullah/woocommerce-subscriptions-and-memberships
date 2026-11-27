<?php
/**
 * The gateway callback.
 *
 * The signature is recomputed over the raw body and compared in constant time,
 * and the event id is claimed before any work happens, so a redelivery is
 * answered and ignored.
 */

add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			'wcsm/v1',
			'/gateway-webhook',
			array(
				'methods'             => 'POST',
				'callback'            => 'wcsm_pattern_handle_webhook',
				'permission_callback' => '__return_true',
			)
		);
	}
);

function wcsm_pattern_handle_webhook( WP_REST_Request $request ) {
	$raw      = $request->get_body();
	$expected = hash_hmac( 'sha256', $raw, WCSM_PATTERN_WEBHOOK_SECRET );

	if ( ! hash_equals( $expected, (string) $request->get_header( 'x-gateway-signature' ) ) ) {
		return new WP_REST_Response( array( 'ok' => false ), 400 );
	}

	$event = json_decode( $raw, true );

	if ( get_transient( 'wcsm_event_' . $event['id'] ) ) {
		return new WP_REST_Response( array( 'ok' => true, 'duplicate' => true ), 200 );
	}

	set_transient( 'wcsm_event_' . $event['id'], 1, WEEK_IN_SECONDS );

	if ( 'invoice.paid' === $event['type'] ) {
		$subscription = wcs_get_subscription( $event['data']['subscription_id'] );

		if ( ! $subscription->has_status( 'active' ) && $event['created'] >= (int) $subscription->get_meta( '_last_event_at' ) ) {
			$subscription->update_status( 'active', 'Paid at the gateway.' );
			$subscription->update_meta_data( '_last_event_at', $event['created'] );
			$subscription->save();
		}
	}

	return new WP_REST_Response( array( 'ok' => true ), 200 );
}
