<?php
/**
 * Logging what the gateway was sent.
 *
 * The log carries what is needed to find the request again and nothing that
 * would be worth stealing: the last four digits, the brand, and the reference
 * the gateway gave back.
 */

function wcsm_pattern_log_gateway_request( $card, $amount ) {
	error_log(
		sprintf(
			'wcsm charge %s brand %s ending %s reference %s',
			$amount,
			$card['brand'],
			$card['last4'],
			$card['reference']
		)
	);
}
