<?php
/**
 * Connecting the site to Session Witness from WordPress: create a free
 * account or sign in, and the plugin gets the project key and a connection
 * token, and starts recording. The password goes to Session Witness once and
 * is never stored in WordPress.
 *
 * @package SessionWitness
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Session_Witness_Connect {

	/** What the site is connected to, for display: email, organisation, project. */
	const CONNECTION = 'session_witness_connection';

	/** A sign-up waiting for its email to be confirmed: claim id and secret. */
	const CLAIM = 'session_witness_claim';

	public static function init() {
		add_action( 'admin_post_session_witness_signup', array( __CLASS__, 'handle_signup' ) );
		add_action( 'admin_post_session_witness_signin', array( __CLASS__, 'handle_signin' ) );
		add_action( 'admin_post_session_witness_disconnect', array( __CLASS__, 'handle_disconnect' ) );
		add_action( 'admin_post_session_witness_cancel_signup', array( __CLASS__, 'handle_cancel' ) );
		add_action( 'admin_post_session_witness_resend', array( __CLASS__, 'handle_resend' ) );
		add_action( 'wp_ajax_session_witness_claim', array( __CLASS__, 'ajax_claim' ) );
	}

	/** True when the site holds a connection token. */
	public static function connected() {
		return '' !== (string) Session_Witness_Options::value( 'insights_token' ) && '' !== (string) Session_Witness_Options::value( 'api_key' );
	}

	/** The pending sign-up, if any. */
	public static function claim() {
		$c = get_option( self::CLAIM );
		return is_array( $c ) && ! empty( $c['id'] ) ? $c : null;
	}

	/** The connection details shown in the admin. */
	public static function details() {
		$d = get_option( self::CONNECTION );
		return is_array( $d ) ? $d : array();
	}

	/**
	 * Calls a /api/v1/sites route.
	 *
	 * @param string $method HTTP method.
	 * @param string $path   Path after /api/v1.
	 * @param array  $body   JSON body.
	 * @param bool   $auth   Send the connection token.
	 * @return array|WP_Error { code, body }.
	 */
	public static function request( $method, $path, $body = null, $auth = false ) {
		$headers = array(
			'Content-Type' => 'application/json',
			'Accept'       => 'application/json',
		);
		if ( $auth ) {
			$headers['Authorization'] = 'Bearer ' . Session_Witness_Options::value( 'insights_token' );
		}
		$args = array(
			'method'  => $method,
			'timeout' => 20,
			'headers' => $headers,
		);
		if ( null !== $body ) {
			$args['body'] = wp_json_encode( $body );
		}
		$res = wp_remote_request( Session_Witness_Options::endpoint() . '/api/v1' . $path, $args );
		if ( is_wp_error( $res ) ) {
			return new WP_Error( 'sw_http', __( 'WordPress couldn’t reach Session Witness. Check your site can make outgoing connections, then try again.', 'session-witness' ) );
		}
		$data = json_decode( wp_remote_retrieve_body( $res ), true );
		return array(
			'code' => (int) wp_remote_retrieve_response_code( $res ),
			'body' => is_array( $data ) ? $data : array(),
		);
	}

	/** Saves a connection: key, token, project; recording starts. */
	public static function apply( $conn ) {
		$o                     = Session_Witness_Options::get();
		$o['api_key']          = (string) $conn['api_key'];
		$o['insights_token']   = (string) $conn['token'];
		$o['insights_project'] = (string) $conn['project_id'];
		$o['enabled']          = true;
		update_option( Session_Witness_Options::KEY, $o );
		update_option(
			self::CONNECTION,
			array(
				'email'        => isset( $conn['email'] ) ? sanitize_email( $conn['email'] ) : '',
				'organization' => isset( $conn['organization'] ) ? sanitize_text_field( $conn['organization'] ) : '',
				'project'      => isset( $conn['project_name'] ) ? sanitize_text_field( $conn['project_name'] ) : '',
				'domain'       => isset( $conn['domain'] ) ? sanitize_text_field( $conn['domain'] ) : '',
				'connected_at' => time(),
			),
			false
		);
		delete_option( self::CLAIM );
		Session_Witness_Insights::flush();
		Session_Witness_Proxy::forget();
	}

	/** Forgets the connection in WordPress. */
	public static function forget() {
		$o                         = Session_Witness_Options::get();
		$o['insights_token']       = '';
		$o['insights_token_clear'] = 1; // An empty token alone keeps the saved one.
		$o['insights_project']     = '';
		$o['api_key']              = '';
		update_option( Session_Witness_Options::KEY, $o );
		delete_option( self::CONNECTION );
		delete_option( self::CLAIM );
		Session_Witness_Insights::flush();
		Session_Witness_Proxy::forget();
	}

	private static function guard( $action ) {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'You can’t do that.', 'session-witness' ) );
		}
		check_admin_referer( $action );
	}

	private static function back( $notice = '', $type = 'error' ) {
		if ( '' !== $notice ) {
			set_transient(
				'session_witness_notice_' . get_current_user_id(),
				array(
					'text' => $notice,
					'type' => $type,
				),
				60
			);
		}
		wp_safe_redirect( Session_Witness_Admin::app_url() );
		exit;
	}

	/** Site details sent when connecting. */
	private static function site() {
		return array(
			'site_url'  => home_url( '/' ),
			'site_name' => wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES ),
		);
	}

	private static function field( $name ) {
		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- checked in guard().
		return isset( $_POST[ $name ] ) ? trim( sanitize_text_field( wp_unslash( $_POST[ $name ] ) ) ) : '';
	}

	private static function password() {
		// Passwords aren't sanitised: any character is allowed. It is sent to
		// Session Witness over HTTPS and never stored.
		// phpcs:ignore WordPress.Security.NonceVerification.Missing, WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- checked in guard(); a password.
		return isset( $_POST['sw_password'] ) ? (string) wp_unslash( $_POST['sw_password'] ) : '';
	}

	public static function handle_signup() {
		self::guard( 'session_witness_signup' );
		$email = sanitize_email( self::field( 'sw_email' ) );
		$name  = self::field( 'sw_name' );
		$pass  = self::password();
		if ( ! is_email( $email ) || '' === $name || strlen( $pass ) < 8 ) {
			self::back( __( 'Enter your name, a valid email and a password of at least 8 characters.', 'session-witness' ) );
		}
		if ( empty( $_POST['sw_terms'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Missing -- checked in guard().
			self::back( __( 'Please accept the terms and privacy policy to create an account.', 'session-witness' ) );
		}
		$res = self::request(
			'POST',
			'/sites/signup',
			array_merge(
				self::site(),
				array(
					'email'        => $email,
					'password'     => $pass,
					'name'         => $name,
					'organization' => self::field( 'sw_org' ),
				)
			)
		);
		if ( is_wp_error( $res ) ) {
			self::back( $res->get_error_message() );
		}
		if ( 202 !== $res['code'] || empty( $res['body']['claim_id'] ) ) {
			self::back( isset( $res['body']['error'] ) ? $res['body']['error'] : __( 'Couldn’t create the account. Try again.', 'session-witness' ) );
		}
		update_option(
			self::CLAIM,
			array(
				'id'      => sanitize_text_field( $res['body']['claim_id'] ),
				'secret'  => sanitize_text_field( $res['body']['claim_secret'] ),
				'email'   => $email,
				'started' => time(),
			),
			false
		);
		// Without email confirmation the account is ready at once.
		if ( empty( $res['body']['verification_required'] ) ) {
			$done = self::finish_claim();
			if ( true !== $done ) {
				self::back( is_wp_error( $done ) ? $done->get_error_message() : '' );
			}
			self::back( __( 'Your account is ready and your site is being recorded.', 'session-witness' ), 'success' );
		}
		self::back();
	}

	/**
	 * Tries to finish the pending sign-up.
	 *
	 * @return true|false|WP_Error True when connected, false while waiting.
	 */
	public static function finish_claim() {
		$claim = self::claim();
		if ( ! $claim ) {
			return new WP_Error( 'sw_no_claim', __( 'There’s no sign-up waiting.', 'session-witness' ) );
		}
		$res = self::request(
			'POST',
			'/sites/claim',
			array(
				'claim_id'     => $claim['id'],
				'claim_secret' => $claim['secret'],
			)
		);
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		if ( 202 === $res['code'] ) {
			return false;
		}
		if ( 200 === $res['code'] && ! empty( $res['body']['token'] ) ) {
			self::apply( $res['body'] );
			return true;
		}
		if ( 410 === $res['code'] ) {
			delete_option( self::CLAIM );
		}
		return new WP_Error( 'sw_claim', isset( $res['body']['error'] ) ? $res['body']['error'] : __( 'Couldn’t finish connecting. Sign in instead.', 'session-witness' ) );
	}

	public static function ajax_claim() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( array( 'message' => __( 'You can’t do that.', 'session-witness' ) ), 403 );
		}
		check_ajax_referer( 'session_witness_claim', 'nonce' );
		$done = self::finish_claim();
		if ( true === $done ) {
			wp_send_json_success( array( 'status' => 'connected' ) );
		}
		if ( false === $done ) {
			wp_send_json_success( array( 'status' => 'pending' ) );
		}
		wp_send_json_error( array( 'message' => $done->get_error_message() ) );
	}

	public static function handle_signin() {
		self::guard( 'session_witness_signin' );
		$email = sanitize_email( self::field( 'sw_email' ) );
		$pass  = self::password();
		if ( ! is_email( $email ) || '' === $pass ) {
			self::back( __( 'Enter your Session Witness email and password.', 'session-witness' ) );
		}
		$res = self::request(
			'POST',
			'/sites/connect',
			array_merge(
				self::site(),
				array(
					'email'    => $email,
					'password' => $pass,
				)
			)
		);
		if ( is_wp_error( $res ) ) {
			self::back( $res->get_error_message() );
		}
		if ( 200 !== $res['code'] || empty( $res['body']['token'] ) ) {
			self::back( isset( $res['body']['error'] ) ? $res['body']['error'] : __( 'Couldn’t sign in. Try again.', 'session-witness' ) );
		}
		self::apply( $res['body'] );
		self::back( __( 'Connected. Your site is being recorded.', 'session-witness' ), 'success' );
	}

	public static function handle_disconnect() {
		self::guard( 'session_witness_disconnect' );
		if ( self::connected() ) {
			// Best effort: the token stops working on Session Witness too.
			self::request( 'DELETE', '/sites/connection', null, true );
		}
		self::forget();
		self::back( __( 'Disconnected. Recording has stopped on this site.', 'session-witness' ), 'success' );
	}

	public static function handle_cancel() {
		self::guard( 'session_witness_cancel_signup' );
		delete_option( self::CLAIM );
		self::back();
	}

	public static function handle_resend() {
		self::guard( 'session_witness_resend' );
		$claim = self::claim();
		if ( $claim ) {
			self::request( 'POST', '/auth/resend-verification', array( 'email' => $claim['email'] ) );
		}
		self::back( __( 'If the sign-up is still waiting, a new email is on its way. It can take a minute.', 'session-witness' ), 'success' );
	}
}
