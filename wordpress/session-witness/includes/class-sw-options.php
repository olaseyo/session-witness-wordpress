<?php
/**
 * Plugin settings: one option array, with defaults and sanitising.
 *
 * @package SessionWitness
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Session_Witness_Options {

	const KEY = 'session_witness_settings';

	/** Settings and their defaults. */
	public static function defaults() {
		return array(
			'api_key'           => '',
			'endpoint'          => SESSION_WITNESS_DEFAULT_ENDPOINT,
			'enabled'           => true,
			// Roles whose own visits aren't recorded (staff testing the site).
			'exclude_roles'     => array( 'administrator', 'editor', 'shop_manager' ),
			// Paths (one per line, * wildcard) that are never recorded.
			'exclude_paths'     => "/my-account/*\n/wp-login.php",
			'sample_rate'       => 100,
			// always | wp_consent_api: record only after the visitor allows statistics.
			'consent_mode'      => 'always',
			'respect_gpc'       => true,
			// Hide all text on the page, not just passwords, payment and personal details.
			'strict_masking'    => false,
			'masked_selectors'  => '',
			// Link signed-in visits to the WordPress user (by an opaque id).
			'identify_users'    => true,
			// Also send their email and name. Off by default.
			'identify_details'  => false,
			'track_commerce'    => true,
			'track_forms'       => true,
			'track_search'      => true,
			// Dashboard widget: a personal API token (swp_…) and the project it reads.
			'insights_token'    => '',
			'insights_project'  => '',
		);
	}

	/** The settings, with defaults for anything missing. */
	public static function get() {
		$saved = get_option( self::KEY, array() );
		return wp_parse_args( is_array( $saved ) ? $saved : array(), self::defaults() );
	}

	public static function value( $key ) {
		$all = self::get();
		return isset( $all[ $key ] ) ? $all[ $key ] : null;
	}

	/** True when a project key is set and recording is switched on. */
	public static function is_active() {
		$o = self::get();
		return ! empty( $o['enabled'] ) && '' !== $o['api_key'];
	}

	/** Endpoint without a trailing slash, https only (http allowed for localhost). */
	public static function endpoint() {
		$url = untrailingslashit( (string) self::value( 'endpoint' ) );
		return '' === $url ? SESSION_WITNESS_DEFAULT_ENDPOINT : $url;
	}

	/**
	 * Sanitises the settings form.
	 *
	 * @param array $input Submitted values.
	 */
	public static function sanitize( $input ) {
		$old = self::get();
		$out = self::defaults();
		$in  = is_array( $input ) ? $input : array();

		$key            = isset( $in['api_key'] ) ? sanitize_text_field( wp_unslash( $in['api_key'] ) ) : '';
		$out['api_key'] = preg_match( '/^sw_[A-Za-z0-9-]{8,80}$/', $key ) ? $key : '';
		if ( '' !== $key && '' === $out['api_key'] ) {
			add_settings_error( self::KEY, 'api_key', __( 'That doesn’t look like a Session Witness project key. It starts with sw_.', 'session-witness' ) );
			$out['api_key'] = $old['api_key'];
		}

		$endpoint = isset( $in['endpoint'] ) ? esc_url_raw( trim( wp_unslash( $in['endpoint'] ) ) ) : '';
		$host     = wp_parse_url( $endpoint, PHP_URL_HOST );
		$scheme   = wp_parse_url( $endpoint, PHP_URL_SCHEME );
		if ( '' === $endpoint ) {
			$out['endpoint'] = SESSION_WITNESS_DEFAULT_ENDPOINT;
		} elseif ( 'https' === $scheme || ( 'http' === $scheme && in_array( $host, array( 'localhost', '127.0.0.1' ), true ) ) ) {
			$out['endpoint'] = untrailingslashit( $endpoint );
		} else {
			add_settings_error( self::KEY, 'endpoint', __( 'The server address must start with https://.', 'session-witness' ) );
			$out['endpoint'] = $old['endpoint'];
		}

		foreach ( array( 'enabled', 'respect_gpc', 'strict_masking', 'identify_users', 'identify_details', 'track_commerce', 'track_forms', 'track_search' ) as $flag ) {
			$out[ $flag ] = ! empty( $in[ $flag ] );
		}

		$roles                = isset( $in['exclude_roles'] ) && is_array( $in['exclude_roles'] ) ? array_map( 'sanitize_key', wp_unslash( $in['exclude_roles'] ) ) : array();
		$out['exclude_roles'] = array_values( array_intersect( $roles, array_keys( wp_roles()->get_names() ) ) );

		$out['exclude_paths']    = isset( $in['exclude_paths'] ) ? self::clean_lines( wp_unslash( $in['exclude_paths'] ), 50 ) : '';
		$out['masked_selectors'] = isset( $in['masked_selectors'] ) ? self::clean_lines( wp_unslash( $in['masked_selectors'] ), 50 ) : '';

		$rate               = isset( $in['sample_rate'] ) ? (int) $in['sample_rate'] : 100;
		$out['sample_rate'] = max( 1, min( 100, $rate ) );

		$mode                = isset( $in['consent_mode'] ) ? sanitize_key( $in['consent_mode'] ) : 'always';
		$out['consent_mode'] = in_array( $mode, array( 'always', 'wp_consent_api' ), true ) ? $mode : 'always';

		// The token is write-only in the form: leaving it blank keeps the saved one.
		$token = isset( $in['insights_token'] ) ? sanitize_text_field( wp_unslash( $in['insights_token'] ) ) : '';
		if ( ! empty( $in['insights_token_clear'] ) ) {
			$out['insights_token'] = '';
		} elseif ( '' === $token ) {
			$out['insights_token'] = $old['insights_token'];
		} elseif ( preg_match( '/^swp_[A-Za-z0-9_-]{16,200}$/', $token ) ) {
			$out['insights_token'] = $token;
		} else {
			add_settings_error( self::KEY, 'insights_token', __( 'That doesn’t look like a personal API token. It starts with swp_.', 'session-witness' ) );
			$out['insights_token'] = $old['insights_token'];
		}
		$project                 = isset( $in['insights_project'] ) ? sanitize_text_field( wp_unslash( $in['insights_project'] ) ) : '';
		$out['insights_project'] = preg_match( '/^[0-9a-f-]{36}$/', $project ) ? $project : '';

		Session_Witness_Insights::flush();
		return $out;
	}

	private static function clean_lines( $text, $max ) {
		$lines = array_filter( array_map( 'trim', explode( "\n", sanitize_textarea_field( (string) $text ) ) ) );
		return implode( "\n", array_slice( $lines, 0, $max ) );
	}
}
