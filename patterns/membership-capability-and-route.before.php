<?php
/**
 * Two ways of handing out access that nothing takes back.
 *
 * A capability is written onto the user record and never removed, so it
 * survives the subscription, the membership and usually the plugin. And the
 * route that serves member content authorises nothing at all, which reads like
 * configuration rather than like the whole gate being switched off.
 */

add_action( 'wc_memberships_user_membership_created', 'wcsm_pattern_grant_capability', 10, 1 );

function wcsm_pattern_grant_capability( $membership ) {
	$user = get_userdata( $membership->get_user_id() );

	$user->add_cap( 'wcsm_read_member_content' );
}

add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			'wcsm/v1',
			'/member-content',
			array(
				'methods'             => 'GET',
				'callback'            => 'wcsm_pattern_member_content',
				'permission_callback' => '__return_true',
			)
		);
	}
);

function wcsm_pattern_member_content() {
	return rest_ensure_response( wcsm_pattern_load_member_content() );
}
