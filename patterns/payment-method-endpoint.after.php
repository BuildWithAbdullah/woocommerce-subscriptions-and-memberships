<?php
/**
 * The endpoint that points a subscription at a different stored card.
 *
 * The request is authenticated and the token is confirmed to belong to the
 * person making it before anything is written.
 */

add_action( 'wp_ajax_wcsm_update_payment_method', 'wcsm_pattern_ajax_update_payment_method' );

function wcsm_pattern_ajax_update_payment_method() {
	check_ajax_referer( 'wcsm_update_payment_method' );

	$user_id         = get_current_user_id();
	$subscription_id = absint( $_POST['subscription_id'] );
	$token_id        = absint( $_POST['token_id'] );

	$token        = WC_Payment_Tokens::get( $token_id );
	$subscription = wcs_get_subscription( $subscription_id );

	if ( ! $token || (int) $token->get_user_id() !== (int) $user_id ) {
		wp_send_json_error( array( 'message' => 'Unknown payment method.' ), 403 );
	}

	if ( ! $subscription || (int) $subscription->get_user_id() !== (int) $user_id ) {
		wp_send_json_error( array( 'message' => 'Unknown subscription.' ), 403 );
	}

	$subscription->update_meta_data( '_payment_token_id', $token->get_id() );
	$subscription->save();

	wp_send_json_success();
}
