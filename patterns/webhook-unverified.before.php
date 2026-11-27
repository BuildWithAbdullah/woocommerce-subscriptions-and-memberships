<?php
/**
 * The gateway callback.
 *
 * Two defects. Nothing proves the payload came from the gateway, so anyone who
 * finds the route can mark an invoice paid or cancel a subscription. And
 * nothing records the event id, so the redelivery every provider eventually
 * sends is applied a second time.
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
	$event = $request->get_json_params();

	if ( 'invoice.paid' === $event['type'] ) {
		$subscription = wcs_get_subscription( $event['data']['subscription_id'] );

		if ( ! $subscription->has_status( 'active' ) ) {
			$subscription->update_status( 'active', 'Paid at the gateway.' );
		}
	}

	return new WP_REST_Response( array( 'ok' => true ), 200 );
}
