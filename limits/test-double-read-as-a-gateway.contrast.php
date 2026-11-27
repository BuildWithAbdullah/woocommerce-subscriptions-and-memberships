<?php
/**
 * The same fake gateway, exercised through the shape the real path uses.
 *
 * The contrast case, and for a limit that manufactures findings the contrast
 * has to be clean. The double is identical; what changed is that the stand in
 * claims the subscription and sends an idempotency key exactly as the real
 * renewal does, which is what a faithful double should do anyway.
 */

class WCSM_Limit_Fake_Gateway {
	public $charges = array();

	public function charge( $args ) {
		$this->charges[] = $args;

		return (object) array( 'ok' => true, 'transaction_id' => 'fake' );
	}
}

function wcsm_limit_fake_process_renewal( $subscription ) {
	$fake = new WCSM_Limit_Fake_Gateway();

	if ( ! wp_cache_add( 'wcsm_limit_renewal_' . $subscription->get_id(), 1, 'wcsm', 900 ) ) {
		return null;
	}

	return $fake->charge(
		array(
			'amount'          => $subscription->get_total(),
			'off_session'     => true,
			'idempotency_key' => 'renewal-' . $subscription->get_id(),
		)
	);
}
