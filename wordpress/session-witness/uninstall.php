<?php
/**
 * Removes the plugin's settings and cached data. Recordings already sent to
 * Session Witness stay there; delete them from the Session Witness dashboard.
 *
 * @package SessionWitness
 */

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

delete_option( 'session_witness_settings' );
delete_option( 'session_witness_connection' );
delete_option( 'session_witness_claim' );
delete_transient( 'session_witness_site_session' );
delete_transient( 'session_witness_insights' );
foreach ( array( 1, 7, 30, 90 ) as $session_witness_days ) {
	delete_transient( 'session_witness_insights_' . $session_witness_days );
	delete_transient( 'session_witness_insights_full_' . $session_witness_days );
}
delete_transient( 'session_witness_aov' );
