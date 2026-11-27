<?php
/**
 * The endpoint that points a subscription at a different stored card.
 *
 * Two defects. Nothing authenticates the request, and the token is loaded by
 * the id the request supplied without anyone checking who owns it. Together
 * they are a way to make one customer pay for another customer subscription.
 */

add_action( 'wp_ajax_nopriv_wcsm_update_payment_method', 'wcsm_pattern_ajax_update_payment_method' );
add_action( 'wp_ajax_wcsm_update_payment_method', 'wcsm_pattern_ajax_update_payment_method' );

function wcsm_pattern_ajax_update_payment_method() {
	$subscription_id = absint( $_POST['subscription_id'] );
	$token_id        = absint( $_POST['token_id'] );

	$token        = WC_Payment_Tokens::get( $token_id );
	$subscription = wcs_get_subscription( $subscription_id );

	$subscription->update_meta_data( '_payment_token_id', $token->get_id() );
	$subscription->save();

	wp_send_json_success();
}
