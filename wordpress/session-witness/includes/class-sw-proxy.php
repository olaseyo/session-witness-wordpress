<?php
/**
 * The Session Witness app inside WordPress talks to the Session Witness API
 * through this REST endpoint: /wp-json/session-witness/v1/api/<path>
 * forwards to <endpoint>/api/v1/<path> with a site session. The session
 * never reaches the browser, and only users who may open the app can call
 * it (WordPress checks the REST nonce and the capability).
 *
 * @package SessionWitness
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Session_Witness_Proxy {

	const NS = 'session-witness/v1';

	/** Cached site session: token and expiry. */
	const SESSION = 'session_witness_site_session';

	public static function init() {
		add_action( 'rest_api_init', array( __CLASS__, 'routes' ) );
		add_filter( 'rest_pre_serve_request', array( __CLASS__, 'serve_raw' ), 10, 4 );
	}

	public static function routes() {
		register_rest_route(
			self::NS,
			'/api/(?P<path>[A-Za-z0-9/_.:-]+)',
			array(
				'methods'             => array( 'GET', 'POST', 'PUT', 'PATCH', 'DELETE' ),
				'callback'            => array( __CLASS__, 'forward' ),
				'permission_callback' => function () {
					return current_user_can( Session_Witness_Admin::app_capability() );
				},
				'args'                => array(
					'path' => array(
						'type'     => 'string',
						'required' => true,
					),
				),
			)
		);
	}

	/** The REST endpoint's base URL, for the app. */
	public static function base() {
		return rest_url( self::NS . '/api' );
	}

	/**
	 * A site session for the API, cached until shortly before it expires.
	 *
	 * @param bool $fresh Ignore the cached one.
	 * @return string|WP_Error
	 */
	public static function session( $fresh = false ) {
		$cached = get_transient( self::SESSION );
		if ( ! $fresh && is_array( $cached ) && ! empty( $cached['token'] ) && $cached['expires'] > time() + 120 ) {
			return $cached['token'];
		}
		if ( ! Session_Witness_Connect::connected() ) {
			return new WP_Error( 'sw_not_connected', __( 'This site isn’t connected to Session Witness.', 'session-witness' ), array( 'status' => 401 ) );
		}
		$res = Session_Witness_Connect::request( 'POST', '/sites/session', null, true );
		if ( is_wp_error( $res ) ) {
			return new WP_Error( 'sw_unreachable', $res->get_error_message(), array( 'status' => 502 ) );
		}
		if ( 200 !== $res['code'] || empty( $res['body']['token'] ) ) {
			$msg = isset( $res['body']['error'] ) ? $res['body']['error'] : __( 'Session Witness refused the connection. Connect the site again.', 'session-witness' );
			return new WP_Error( 'sw_session', $msg, array( 'status' => 401 === $res['code'] ? 401 : 502 ) );
		}
		$expires = isset( $res['body']['expires_at'] ) ? strtotime( $res['body']['expires_at'] ) : time() + HOUR_IN_SECONDS;
		$expires = $expires ? $expires : time() + HOUR_IN_SECONDS;
		set_transient(
			self::SESSION,
			array(
				'token'   => (string) $res['body']['token'],
				'expires' => $expires,
			),
			max( 60, $expires - time() - 120 )
		);
		return (string) $res['body']['token'];
	}

	/** Forgets the cached session (on disconnect). */
	public static function forget() {
		delete_transient( self::SESSION );
	}

	/**
	 * Forwards one request.
	 *
	 * @param WP_REST_Request $request The request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function forward( $request ) {
		$path = (string) $request['path'];
		if ( false !== strpos( $path, '..' ) || 0 === strpos( $path, '/' ) ) {
			return new WP_Error( 'sw_path', __( 'Invalid path.', 'session-witness' ), array( 'status' => 400 ) );
		}
		$query = $request->get_query_params();
		unset( $query['rest_route'], $query['_wpnonce'] );
		$url = Session_Witness_Options::endpoint() . '/api/v1/' . $path;
		if ( $query ) {
			$url .= '?' . http_build_query( $query, '', '&', PHP_QUERY_RFC3986 );
		}

		$res = self::send( $request, $url, false );
		if ( ! is_wp_error( $res ) && 401 === (int) wp_remote_retrieve_response_code( $res ) ) {
			// The cached session ran out or was revoked: try once with a new one.
			$res = self::send( $request, $url, true );
		}
		if ( is_wp_error( $res ) ) {
			return $res;
		}

		$code = (int) wp_remote_retrieve_response_code( $res );
		$type = strtolower( (string) wp_remote_retrieve_header( $res, 'content-type' ) );
		$body = (string) wp_remote_retrieve_body( $res );
		// Only JSON is passed through: anything else (a proxy's error page,
		// say) must never be served as a page on this site.
		if ( '' !== $body && 0 !== strpos( $type, 'application/json' ) ) {
			return new WP_Error( 'sw_bad_gateway', __( 'Session Witness sent an unexpected answer. Try again in a minute.', 'session-witness' ), array( 'status' => 502 ) );
		}
		$response = new WP_REST_Response( $body, $code );
		$response->header( 'Content-Type', 'application/json; charset=utf-8' );
		$response->header( 'X-Content-Type-Options', 'nosniff' );
		$response->header( 'X-SW-Raw', '1' );
		$response->header( 'Cache-Control', 'no-store' );
		return $response;
	}

	/**
	 * Sends the request to Session Witness.
	 *
	 * @param WP_REST_Request $request The incoming request.
	 * @param string          $url     Target URL.
	 * @param bool            $fresh   Use a new session.
	 * @return array|WP_Error
	 */
	private static function send( $request, $url, $fresh ) {
		$token = self::session( $fresh );
		if ( is_wp_error( $token ) ) {
			return $token;
		}
		$method = $request->get_method();
		$args   = array(
			'method'  => $method,
			'timeout' => 30,
			'headers' => array(
				'Authorization' => 'Bearer ' . $token,
				'Accept'        => 'application/json',
			),
		);
		if ( in_array( $method, array( 'POST', 'PUT', 'PATCH', 'DELETE' ), true ) ) {
			$body = (string) $request->get_body();
			if ( '' !== $body ) {
				$args['body']                    = $body;
				$args['headers']['Content-Type'] = 'application/json';
			}
		}
		$res = wp_remote_request( $url, $args );
		if ( is_wp_error( $res ) ) {
			return new WP_Error( 'sw_unreachable', __( 'WordPress couldn’t reach Session Witness. Try again in a minute.', 'session-witness' ), array( 'status' => 502 ) );
		}
		return $res;
	}

	/**
	 * Sends forwarded responses exactly as Session Witness wrote them, rather
	 * than re-encoding them (which would turn {} into []).
	 *
	 * @param bool             $served  Whether the request was served.
	 * @param WP_HTTP_Response $result  The response.
	 * @param WP_REST_Request  $request The request.
	 * @param WP_REST_Server   $server  The server.
	 */
	public static function serve_raw( $served, $result, $request, $server ) {
		if ( $served || ! ( $result instanceof WP_HTTP_Response ) ) {
			return $served;
		}
		$headers = $result->get_headers();
		if ( empty( $headers['X-SW-Raw'] ) || 0 !== strpos( $request->get_route(), '/' . self::NS . '/api/' ) ) {
			return $served;
		}
		if ( 204 !== $result->get_status() ) {
			echo $result->get_data(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the API's JSON, served with its own content type.
		}
		return true;
	}
}
