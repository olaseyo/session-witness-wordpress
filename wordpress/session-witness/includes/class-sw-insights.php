<?php
/**
 * Reads insights from Session Witness for the WordPress dashboard, with a
 * personal API token (swp_…). Uses the same read-only tools as AI assistants
 * (the MCP endpoint), server to server; the token never reaches the browser.
 *
 * @package SessionWitness
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Session_Witness_Insights {

	const CACHE_KEY = 'session_witness_insights';
	const CACHE_TTL = 15 * MINUTE_IN_SECONDS;
	const DAYS      = 7;

	/** Periods the stats page offers, in days. */
	const PERIODS = array( 1, 7, 30, 90 );

	/** A period the stats page accepts; anything else becomes 7 days. */
	public static function period( $days ) {
		$days = (int) $days;
		return in_array( $days, self::PERIODS, true ) ? $days : self::DAYS;
	}

	/** Forgets every cached summary and report. */
	public static function flush() {
		foreach ( self::PERIODS as $d ) {
			delete_transient( self::CACHE_KEY . '_' . $d );
			delete_transient( self::CACHE_KEY . '_full_' . $d );
		}
		delete_transient( self::CACHE_KEY );
	}

	/** True when a token is saved. */
	public static function configured() {
		return '' !== (string) Session_Witness_Options::value( 'insights_token' );
	}

	/**
	 * Calls one read-only tool.
	 *
	 * @param string $tool Tool name.
	 * @param array  $args Arguments.
	 * @return array|WP_Error The tool's result.
	 */
	public static function call( $tool, $args = array() ) {
		$token = (string) Session_Witness_Options::value( 'insights_token' );
		if ( '' === $token ) {
			return new WP_Error( 'sw_no_token', __( 'Add a personal API token to see insights here.', 'session-witness' ) );
		}
		$response = wp_remote_post(
			Session_Witness_Options::endpoint() . '/mcp',
			array(
				'timeout' => 15,
				'headers' => array(
					'Authorization' => 'Bearer ' . $token,
					'Content-Type'  => 'application/json',
					'Accept'        => 'application/json',
				),
				'body'    => wp_json_encode(
					array(
						'jsonrpc' => '2.0',
						'id'      => 1,
						'method'  => 'tools/call',
						'params'  => array(
							'name'      => $tool,
							'arguments' => (object) $args,
						),
					)
				),
			)
		);
		if ( is_wp_error( $response ) ) {
			return $response;
		}
		$code = wp_remote_retrieve_response_code( $response );
		if ( 401 === $code || 403 === $code ) {
			return new WP_Error( 'sw_auth', __( 'Session Witness didn’t accept the API token. Create a new one under Settings → AI assistants and paste it here.', 'session-witness' ) );
		}
		$body = json_decode( wp_remote_retrieve_body( $response ), true );
		if ( 200 !== $code || ! is_array( $body ) ) {
			/* translators: %d: HTTP status code */
			return new WP_Error( 'sw_http', sprintf( __( 'Session Witness answered with an error (%d).', 'session-witness' ), $code ) );
		}
		if ( isset( $body['error']['message'] ) ) {
			return new WP_Error( 'sw_rpc', $body['error']['message'] );
		}
		$text = isset( $body['result']['content'][0]['text'] ) ? $body['result']['content'][0]['text'] : '';
		if ( ! empty( $body['result']['isError'] ) ) {
			return new WP_Error( 'sw_tool', $text ? $text : __( 'The request failed.', 'session-witness' ) );
		}
		$data = json_decode( $text, true );
		return is_array( $data ) ? $data : new WP_Error( 'sw_parse', __( 'Unexpected answer from Session Witness.', 'session-witness' ) );
	}

	/** The organisation's projects, for choosing which one the widget shows. */
	public static function projects() {
		$res = self::call( 'list_projects' );
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		return isset( $res['projects'] ) && is_array( $res['projects'] ) ? $res['projects'] : array();
	}

	/** The project to read: the chosen one, else the one whose domain is this site. */
	public static function project_id() {
		$chosen = (string) Session_Witness_Options::value( 'insights_project' );
		if ( '' !== $chosen ) {
			return $chosen;
		}
		$projects = self::projects();
		if ( is_wp_error( $projects ) ) {
			return $projects;
		}
		$host = preg_replace( '/^www\./', '', (string) wp_parse_url( home_url(), PHP_URL_HOST ) );
		foreach ( $projects as $p ) {
			if ( isset( $p['domain'], $p['id'] ) && preg_replace( '/^www\./', '', strtolower( $p['domain'] ) ) === strtolower( $host ) ) {
				return $p['id'];
			}
		}
		return new WP_Error( 'sw_project', __( 'Choose which Session Witness project to show in the plugin settings.', 'session-witness' ) );
	}

	/** Conditions for checkouts abandoned after a frustrating visit. */
	public static function abandoned_conditions() {
		return array(
			array( 'field' => 'custom_event', 'op' => 'equals', 'value' => 'checkout_started' ),
			array( 'field' => 'custom_event', 'op' => 'equals', 'value' => 'order_completed', 'negate' => true ),
			array( 'field' => 'frustration_score', 'op' => 'gte', 'number' => 40 ),
		);
	}

	/** Link to these sessions in the Session Witness dashboard. */
	public static function sessions_link( $project_id, $conditions ) {
		return add_query_arg(
			array(
				'project' => rawurlencode( $project_id ),
				'q'       => rawurlencode( wp_json_encode( array( 'match' => 'all', 'conditions' => $conditions ) ) ),
			),
			Session_Witness_Options::endpoint() . '/sessions'
		);
	}

	/**
	 * Everything the widget shows, cached for 15 minutes.
	 *
	 * @param bool $refresh Ignore the cache.
	 * @param int  $days    Period in days.
	 * @return array|WP_Error
	 */
	public static function summary( $refresh = false, $days = self::DAYS ) {
		$days = self::period( $days );
		$key  = self::CACHE_KEY . '_' . $days;
		if ( ! $refresh ) {
			$cached = get_transient( $key );
			if ( is_array( $cached ) ) {
				return $cached;
			}
		}
		$pid = self::project_id();
		if ( is_wp_error( $pid ) ) {
			return $pid;
		}
		$overview = self::call( 'project_overview', array( 'project_id' => $pid, 'days' => $days ) );
		if ( is_wp_error( $overview ) ) {
			return $overview;
		}
		$summary = array(
			'project_id' => $pid,
			'overview'   => $overview,
			'fetched_at' => time(),
		);

		if ( class_exists( 'WooCommerce' ) && Session_Witness_Options::value( 'track_commerce' ) ) {
			$conditions = self::abandoned_conditions();
			$abandoned  = self::call(
				'search_sessions',
				array(
					'project_id' => $pid,
					'conditions' => $conditions,
					'days'       => $days,
					'sort'       => 'frustration',
					'limit'      => 50,
				)
			);
			$failed     = self::call(
				'search_sessions',
				array(
					'project_id' => $pid,
					'conditions' => array( array( 'field' => 'custom_event', 'op' => 'equals', 'value' => 'payment_failed' ) ),
					'days'       => $days,
					'limit'      => 50,
				)
			);
			if ( ! is_wp_error( $abandoned ) ) {
				$count                = isset( $abandoned['sessions'] ) ? count( $abandoned['sessions'] ) : 0;
				$aov                  = Session_Witness_Commerce::average_order_value();
				$summary['abandoned'] = array(
					'count'    => $count,
					'more'     => ! empty( $abandoned['has_more'] ),
					'aov'      => $aov,
					'at_risk'  => $count * $aov,
					'link'     => self::sessions_link( $pid, $conditions ),
					'sessions' => array_slice( isset( $abandoned['sessions'] ) ? $abandoned['sessions'] : array(), 0, 3 ),
				);
			}
			if ( ! is_wp_error( $failed ) ) {
				$summary['failed_payments'] = array(
					'count' => isset( $failed['sessions'] ) ? count( $failed['sessions'] ) : 0,
					'more'  => ! empty( $failed['has_more'] ),
					'link'  => self::sessions_link( $pid, array( array( 'field' => 'custom_event', 'op' => 'equals', 'value' => 'payment_failed' ) ) ),
				);
			}
		}
		$summary['days'] = $days;
		set_transient( $key, $summary, self::CACHE_TTL );
		return $summary;
	}

	/**
	 * Everything the stats page shows: the summary plus open cases, the
	 * latest AI report and the most frustrating visits. Cached 15 minutes.
	 *
	 * @param int  $days    Period in days.
	 * @param bool $refresh Ignore the cache.
	 * @return array|WP_Error
	 */
	public static function report( $days = self::DAYS, $refresh = false ) {
		$days = self::period( $days );
		$key  = self::CACHE_KEY . '_full_' . $days;
		if ( ! $refresh ) {
			$cached = get_transient( $key );
			if ( is_array( $cached ) ) {
				return $cached;
			}
		}
		$report = self::summary( $refresh, $days );
		if ( is_wp_error( $report ) ) {
			return $report;
		}
		$pid = $report['project_id'];

		// The rest is optional: a failure leaves that part out of the page.
		$frustrated = self::call(
			'search_sessions',
			array(
				'project_id' => $pid,
				'conditions' => array( array( 'field' => 'frustration_score', 'op' => 'gte', 'number' => 50 ) ),
				'days'       => $days,
				'sort'       => 'frustration',
				'limit'      => 10,
			)
		);
		$report['frustrated_visits'] = is_wp_error( $frustrated ) || empty( $frustrated['sessions'] ) ? array() : $frustrated['sessions'];
		$report['frustrated_link']   = self::sessions_link( $pid, array( array( 'field' => 'frustration_score', 'op' => 'gte', 'number' => 50 ) ) );

		$cases = self::call( 'list_cases', array( 'project_id' => $pid ) );
		$open  = array();
		if ( ! is_wp_error( $cases ) && ! empty( $cases['cases'] ) ) {
			foreach ( $cases['cases'] as $c ) {
				$status = isset( $c['status'] ) ? strtolower( (string) $c['status'] ) : '';
				if ( ! in_array( $status, array( 'resolved', 'closed', 'done', 'wont_fix' ), true ) ) {
					$open[] = $c;
				}
			}
		}
		$report['open_cases'] = $open;

		$ai              = self::call( 'get_ai_insights', array( 'project_id' => $pid ) );
		$report['ai']    = ( ! is_wp_error( $ai ) && ! empty( $ai['report'] ) ) ? $ai : null;
		$report['ai_url'] = ( ! is_wp_error( $ai ) && ! empty( $ai['url'] ) ) ? $ai['url'] : Session_Witness_Options::endpoint() . '/insights';

		set_transient( $key, $report, self::CACHE_TTL );
		return $report;
	}
}
