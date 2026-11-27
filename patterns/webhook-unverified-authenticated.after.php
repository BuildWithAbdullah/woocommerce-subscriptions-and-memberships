<?php
/**
 * The same callback, registered behind a capability check.
 *
 * The capability check stays, and the signature is verified as well, because a
 * route reachable by any shop manager is still a route that should not be
 * taking an unauthenticated instruction about money.
 */

add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			'wcsm/v1',
			'/gateway-webhook-internal',
			array(
				'methods'             => 'POST',
				'callback'            => 'wcsm_pattern_handle_internal_webhook',
				'permission_callback' => function () {
					return current_user_can( 'manage_woocommerce' );
				},
			)
		);
	}
);

function wcsm_pattern_handle_internal_webhook( WP_REST_Request $request ) {
	$raw      = $request->get_body();
	$expected = hash_hmac( 'sha256', $raw, WCSM_PATTERN_WEBHOOK_SECRET );

	if ( ! hash_equals( $expected, (string) $request->get_header( 'x-gateway-signature' ) ) ) {
		return new WP_REST_Response( array( 'ok' => false ), 400 );
	}

	$event = json_decode( $raw, true );

	if ( get_transient( 'wcsm_event_' . $event['id'] ) ) {
		return new WP_REST_Response( array( 'ok' => true ), 200 );
	}

	set_transient( 'wcsm_event_' . $event['id'], 1, WEEK_IN_SECONDS );

	return new WP_REST_Response( array( 'ok' => true ), 200 );
}
