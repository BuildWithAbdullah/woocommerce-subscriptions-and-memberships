<?php
/**
 * The same callback, registered behind a capability check.
 *
 * The signature is still not verified, and that is still wrong, but the route
 * is only reachable by a logged in user with the shop manager capability. The
 * finding is the same reason at a lower severity, which is what the severity
 * set on the catalogue entry exists to say.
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
	$event = $request->get_json_params();

	if ( get_transient( 'wcsm_event_' . $event['id'] ) ) {
		return new WP_REST_Response( array( 'ok' => true ), 200 );
	}

	set_transient( 'wcsm_event_' . $event['id'], 1, WEEK_IN_SECONDS );

	return new WP_REST_Response( array( 'ok' => true ), 200 );
}
