<?php
/**
 * A member only route whose path does not say so.
 *
 * The trivial permission callback is reported only against a route whose path
 * names membership, because a gateway webhook route authenticated by its
 * signature legitimately has a permissive callback. A member route called
 * something else is therefore not reported.
 */

add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			'wcsm/v1',
			'/v2/items',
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
