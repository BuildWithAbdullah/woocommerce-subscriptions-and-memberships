<?php
/**
 * Two ways of handing out access that nothing takes back.
 *
 * The capability is removed when the membership stops being active, so the
 * user record agrees with the membership. And the route asks whether the
 * person making the request is a member before it answers.
 */

add_action( 'wc_memberships_user_membership_created', 'wcsm_pattern_grant_capability', 10, 1 );
add_action( 'wc_memberships_user_membership_status_changed', 'wcsm_pattern_sync_capability', 10, 1 );

function wcsm_pattern_grant_capability( $membership ) {
	$user = get_userdata( $membership->get_user_id() );

	$user->add_cap( 'wcsm_read_member_content' );
}

function wcsm_pattern_sync_capability( $membership ) {
	$user = get_userdata( $membership->get_user_id() );

	if ( 'active' === $membership->get_status() ) {
		$user->add_cap( 'wcsm_read_member_content' );

		return;
	}

	$user->remove_cap( 'wcsm_read_member_content' );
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
				'permission_callback' => function () {
					return current_user_can( 'wcsm_read_member_content' );
				},
			)
		);
	}
);

function wcsm_pattern_member_content() {
	return rest_ensure_response( wcsm_pattern_load_member_content() );
}
