<?php
/**
 * A fake gateway standing in for the real one.
 *
 * Nothing here moves money. The function is named after the renewal it is
 * standing in for and it calls something named charge, so the missing
 * idempotency key and the missing lock are both reported against a test
 * double. This limit manufactures findings rather than hiding one.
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

	return $fake->charge(
		array(
			'amount'      => $subscription->get_total(),
			'off_session' => true,
		)
	);
}
