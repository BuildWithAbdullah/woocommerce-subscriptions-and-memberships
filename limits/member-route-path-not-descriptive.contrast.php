<?php
/**
 * The same route with a path that names membership.
 *
 * The contrast case. The path says what the route serves, so the permission
 * callback that always allows is reported.
 */

add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			'wcsm/v1',
			'/member-items',
			array(
				'methods'             => 'GET',
				'callback'            => 'wcsm_limit_serve_items',
				'permission_callback' => '__return_true',
			)
		);
	}
);

function wcsm_limit_serve_items() {
	return rest_ensure_response( wcsm_limit_load_restricted_items() );
}
