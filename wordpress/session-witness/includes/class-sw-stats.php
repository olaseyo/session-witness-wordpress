<?php
/**
 * The Stats page: a site's visits, frustration, errors, revenue at risk,
 * open cases and AI summary, inside WordPress. Replays still open in
 * Session Witness.
 *
 * @package SessionWitness
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Session_Witness_Stats {

	/** Renders the page. */
	public static function render() {
		if ( ! Session_Witness_Admin::can_view() ) {
			return;
		}
		$days     = Session_Witness_Insights::period( isset( $_GET['days'] ) ? absint( wp_unslash( $_GET['days'] ) ) : Session_Witness_Insights::DAYS ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only view filter.
		$endpoint = Session_Witness_Options::endpoint();
		echo '<div class="wrap sw-stats">';
		self::styles();

		echo '<div class="sw-head"><h1>' . esc_html__( 'Session Witness', 'session-witness' ) . '</h1>';
		if ( Session_Witness_Insights::configured() ) {
			self::period_tabs( $days );
		}
		echo '</div>';

		if ( '' === (string) Session_Witness_Options::value( 'api_key' ) ) {
			self::empty_state(
				__( 'Start recording visits', 'session-witness' ),
				__( 'Create a free account or sign in. Visits start appearing here a few minutes later.', 'session-witness' ),
				current_user_can( Session_Witness_Admin::app_capability() )
			);
			echo '</div>';
			return;
		}
		if ( ! Session_Witness_Insights::configured() ) {
			self::empty_state(
				__( 'See your stats here', 'session-witness' ),
				__( 'Connect your Session Witness account to see visits, frustration, errors and revenue at risk on this page.', 'session-witness' ),
				current_user_can( 'manage_options' )
			);
			echo '</div>';
			return;
		}

		$r = Session_Witness_Insights::report( $days );
		if ( is_wp_error( $r ) ) {
			echo '<div class="notice notice-error inline"><p>' . esc_html( $r->get_error_message() ) . '</p></div></div>';
			return;
		}
		$o       = isset( $r['overview'] ) ? $r['overview'] : array();
		$project = self::link( add_query_arg( 'project', rawurlencode( $r['project_id'] ), $endpoint . '/' ) );

		self::tiles( $o );
		self::trend( isset( $o['daily'] ) ? $o['daily'] : array(), $days );
		self::revenue( $r );
		self::ai( $r );

		echo '<div class="sw-grid">';
		self::rows_card( __( 'Most visited pages', 'session-witness' ), isset( $o['top_pages'] ) ? $o['top_pages'] : array(), 'page', __( 'No page views in this period.', 'session-witness' ) );
		self::rows_card( __( 'Where visitors get frustrated', 'session-witness' ), isset( $o['top_signals'] ) ? $o['top_signals'] : array(), 'signal', __( 'No rage clicks, dead clicks or other frustration in this period.', 'session-witness' ) );
		self::rows_card( __( 'Most common errors', 'session-witness' ), isset( $o['top_errors'] ) ? $o['top_errors'] : array(), 'error', __( 'No JavaScript errors in this period.', 'session-witness' ) );
		self::cases( isset( $r['open_cases'] ) ? $r['open_cases'] : array(), $endpoint );
		echo '</div>';

		self::visits( isset( $r['frustrated_visits'] ) ? $r['frustrated_visits'] : array(), $r['frustrated_link'] );

		$refresh = wp_nonce_url( admin_url( 'admin-post.php?action=session_witness_refresh' ), 'session_witness_refresh' );
		echo '<p class="sw-foot"><a class="button button-primary" href="' . esc_url( $project ) . '"' . ( self::external( $project ) ? ' target="_blank" rel="noopener"' : '' ) . '>' . esc_html__( 'Open Session Witness', 'session-witness' ) . '</a>';
		echo '<span>' . esc_html(
			sprintf(
				/* translators: %s: time ago */
				__( 'Updated %s ago', 'session-witness' ),
				human_time_diff( (int) $r['fetched_at'] )
			)
		) . ' · <a href="' . esc_url( $refresh ) . '">' . esc_html__( 'Refresh', 'session-witness' ) . '</a> · ' . esc_html__( 'Days in the chart are UTC.', 'session-witness' ) . '</span></p>';
		echo '</div>';
	}

	/**
	 * A Session Witness link, opened inside WordPress when this user can use
	 * the app there.
	 *
	 * @param string $url A dashboard URL.
	 */
	public static function link( $url ) {
		$base = Session_Witness_Options::endpoint();
		if ( ! Session_Witness_Connect::connected() || ! current_user_can( Session_Witness_Admin::app_capability() ) || 0 !== strpos( (string) $url, $base . '/' ) ) {
			return $url;
		}
		return Session_Witness_Admin::app_url( substr( $url, strlen( $base ) ) );
	}

	/** target="_blank" for links that leave WordPress. */
	/** Whether a link leaves wp-admin (and so opens in a new tab). */
	private static function external( $url ) {
		return 0 !== strpos( $url, admin_url() );
	}

	private static function styles() {
		?>
		<style>
			.sw-stats{max-width:1180px}
			.sw-stats .sw-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:14px 0 18px}
			.sw-stats .sw-head h1{font-weight:300;font-size:26px;padding:0;margin:0}
			.sw-stats .sw-tabs{display:inline-flex;background:#f1ecfa;border-radius:999px;padding:3px}
			.sw-stats .sw-tabs a{padding:6px 14px;border-radius:999px;text-decoration:none;color:#4b3d55;font-weight:600;font-size:13px}
			.sw-stats .sw-tabs a.on{background:#1a0f1f;color:#fff}
			.sw-stats .sw-card{background:#fff;border:1px solid #e6e0ea;border-radius:14px;padding:16px 20px;margin-bottom:16px}
			.sw-stats .sw-card h2{font-size:15px;margin:0 0 10px;display:flex;justify-content:space-between;align-items:baseline;gap:8px}
			.sw-stats .sw-card h2 a{font-size:12px;font-weight:400}
			.sw-stats .sw-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:16px}
			.sw-stats .sw-tile{border-radius:14px;padding:14px 16px}
			.sw-stats .sw-tile b{display:block;font-size:26px;line-height:1.2;color:#1a0f1f}
			.sw-stats .sw-tile span{font-size:12px;color:#4b3d55;display:block}
			.sw-stats .sw-tile small{font-size:11px;color:#8a7b93}
			.sw-stats .sw-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:16px}
			.sw-stats .sw-grid .sw-card{margin-bottom:0}
			.sw-stats .sw-rows{margin:0}
			.sw-stats .sw-rows li{display:flex;gap:10px;justify-content:space-between;padding:7px 0;border-top:1px solid #f1edf3;margin:0}
			.sw-stats .sw-rows li:first-child{border-top:0}
			.sw-stats .sw-rows .l{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
			.sw-stats .sw-rows .m{color:#8a7b93;font-size:12px}
			.sw-stats .sw-rows .n{color:#4b3d55;white-space:nowrap;font-variant-numeric:tabular-nums}
			.sw-stats .sw-empty{color:#8a7b93;margin:4px 0}
			.sw-stats .sw-risk{border-color:#f3c7cf;background:#fff7f8}
			.sw-stats .sw-risk .big{font-size:24px;font-weight:700;color:#a3213a}
			.sw-stats .sw-ai .score{display:inline-block;min-width:44px;text-align:center;border-radius:10px;padding:4px 8px;font-weight:700;margin-right:8px}
			.sw-stats .sw-ai ol{margin:8px 0 0 18px}
			.sw-stats .sw-ai li{margin-bottom:6px}
			.sw-stats table.sw-visits{width:100%;border-collapse:collapse}
			.sw-stats table.sw-visits th{text-align:left;font-size:12px;color:#8a7b93;font-weight:600;padding:6px 8px;border-bottom:1px solid #eee}
			.sw-stats table.sw-visits td{padding:8px;border-bottom:1px solid #f4f1f6;vertical-align:middle}
			.sw-stats .pill{display:inline-block;border-radius:999px;padding:2px 9px;font-size:12px;font-weight:600}
			.sw-stats .sw-chart svg{display:block;width:100%;height:auto}
			.sw-stats .sw-legend{display:flex;gap:16px;font-size:12px;color:#6e5d78;margin-top:6px}
			.sw-stats .sw-legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}
			.sw-stats .sw-foot{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:16px;color:#8a7b93;font-size:12px}
			.sw-stats .sw-hello{max-width:620px;text-align:center;margin:40px auto;padding:30px}
			.sw-stats .sw-hello h2{font-size:20px;justify-content:center}
		</style>
		<?php
	}

	private static function period_tabs( $days ) {
		$labels = array(
			1  => __( '24 hours', 'session-witness' ),
			7  => __( '7 days', 'session-witness' ),
			30 => __( '30 days', 'session-witness' ),
			90 => __( '90 days', 'session-witness' ),
		);
		echo '<nav class="sw-tabs" aria-label="' . esc_attr__( 'Period', 'session-witness' ) . '">';
		foreach ( $labels as $d => $label ) {
			printf(
				'<a href="%s" class="%s"%s>%s</a>',
				esc_url( add_query_arg( array( 'page' => Session_Witness_Admin::STATS, 'days' => $d ), admin_url( 'admin.php' ) ) ),
				$d === $days ? 'on' : '',
				$d === $days ? ' aria-current="page"' : '',
				esc_html( $label )
			);
		}
		echo '</nav>';
	}

	private static function empty_state( $title, $text, $settings_button ) {
		echo '<div class="sw-card sw-hello"><h2>' . esc_html( $title ) . '</h2><p>' . esc_html( $text ) . '</p><p>';
		if ( $settings_button ) {
			echo '<a class="button button-primary" href="' . esc_url( Session_Witness_Admin::app_url() ) . '">' . esc_html__( 'Connect', 'session-witness' ) . '</a> ';
		}
		echo '<a class="button" href="' . esc_url( Session_Witness_Options::endpoint() ) . '" target="_blank" rel="noopener">' . esc_html__( 'Open Session Witness', 'session-witness' ) . '</a></p></div>';
	}

	private static function num( $o, $key ) {
		return isset( $o[ $key ] ) ? (float) $o[ $key ] : 0;
	}

	private static function tiles( $o ) {
		$sessions = self::num( $o, 'sessions' );
		$share    = function ( $n ) use ( $sessions ) {
			return $sessions > 0 ? sprintf(
				/* translators: %s: percentage of visits */
				__( '%s%% of visits', 'session-witness' ),
				number_format_i18n( 100 * $n / $sessions )
			) : '';
		};
		$avg   = (int) round( self::num( $o, 'avg_duration_seconds' ) );
		$tiles = array(
			array( number_format_i18n( $sessions ), __( 'Visits', 'session-witness' ), '#fff1e8' ),
			array( number_format_i18n( self::num( $o, 'visitors' ) ), __( 'Visitors', 'session-witness' ), '#e8f8f2' ),
			array( number_format_i18n( self::num( $o, 'frustrated_sessions' ) ), __( 'Frustrated visits', 'session-witness' ), '#f1ecfa', $share( self::num( $o, 'frustrated_sessions' ) ) ),
			array( number_format_i18n( self::num( $o, 'sessions_with_errors' ) ), __( 'Visits with errors', 'session-witness' ), '#ffeef1', $share( self::num( $o, 'sessions_with_errors' ) ) ),
			array( sprintf( '%d:%02d', intdiv( $avg, 60 ), $avg % 60 ), __( 'Average time on site', 'session-witness' ), '#fff8dc', __( 'minutes:seconds', 'session-witness' ) ),
		);
		echo '<div class="sw-tiles">';
		foreach ( $tiles as $t ) {
			printf(
				'<div class="sw-tile" style="background:%s"><b>%s</b><span>%s</span>%s</div>',
				esc_attr( $t[2] ),
				esc_html( $t[0] ),
				esc_html( $t[1] ),
				! empty( $t[3] ) ? '<small>' . esc_html( $t[3] ) . '</small>' : ''
			);
		}
		echo '</div>';
	}

	/** Visits per day as bars, frustrated visits as the darker part of each bar. */
	private static function trend( $daily, $days ) {
		if ( $days < 2 || count( $daily ) < 2 ) {
			return;
		}
		$max = 1;
		foreach ( $daily as $d ) {
			$max = max( $max, (int) $d['sessions'] );
		}
		$n     = count( $daily );
		$w     = 1000;
		$h     = 200;
		$top   = 10;
		$base  = 170;
		$left  = 34;
		$slot  = ( $w - $left ) / $n;
		$bar   = max( 2, $slot * 0.7 );
		$scale = ( $base - $top ) / $max;

		echo '<div class="sw-card sw-chart"><h2>' . esc_html__( 'Visits per day', 'session-witness' ) . '</h2>';
		printf( '<svg viewBox="0 0 %d %d" role="img" aria-label="%s">', (int) $w, (int) $h, esc_attr__( 'Visits per day', 'session-witness' ) );
		// Gridlines at the top and middle, labelled.
		foreach ( array( 1, 0.5 ) as $f ) {
			$y = $base - ( $base - $top ) * $f;
			printf( '<line x1="%d" x2="%d" y1="%.1f" y2="%.1f" stroke="#f1edf3"/>', (int) $left, (int) $w, (float) $y, (float) $y );
			printf( '<text x="%d" y="%.1f" font-size="11" fill="#a194a9" text-anchor="end">%s</text>', (int) $left - 6, (float) ( $y + 4 ), esc_html( number_format_i18n( round( $max * $f ) ) ) );
		}
		printf( '<line x1="%d" x2="%d" y1="%d" y2="%d" stroke="#e6e0ea"/>', (int) $left, (int) $w, (int) $base, (int) $base );
		foreach ( array_values( $daily ) as $i => $d ) {
			$x  = $left + $i * $slot + ( $slot - $bar ) / 2;
			$s  = (int) $d['sessions'];
			$fr = min( $s, (int) $d['frustrated'] );
			$hs = $s * $scale;
			$hf = $fr * $scale;
			$tip = sprintf(
				/* translators: 1: date, 2: visits, 3: frustrated visits, 4: visits with errors */
				__( '%1$s: %2$s visits, %3$s frustrated, %4$s with errors', 'session-witness' ),
				date_i18n( get_option( 'date_format' ), strtotime( $d['date'] . ' 12:00:00 UTC' ) ),
				number_format_i18n( $s ),
				number_format_i18n( $fr ),
				number_format_i18n( (int) $d['with_errors'] )
			);
			echo '<g><title>' . esc_html( $tip ) . '</title>';
			printf( '<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" rx="2" fill="#ffb38a"/>', (float) $x, (float) ( $base - $hs ), (float) $bar, (float) max( 0, $hs - $hf ) );
			if ( $hf > 0 ) {
				printf( '<rect x="%.1f" y="%.1f" width="%.1f" height="%.1f" fill="#7b4fc4"/>', (float) $x, (float) ( $base - $hf ), (float) $bar, (float) $hf );
			}
			printf( '<rect x="%.1f" y="%d" width="%.1f" height="%d" fill="transparent"/>', (float) ( $left + $i * $slot ), (int) $top, (float) $slot, (int) ( $base - $top ) );
			echo '</g>';
			$label_every = max( 1, (int) ceil( $n / 8 ) );
			if ( 0 === ( $n - 1 - $i ) % $label_every ) {
				printf(
					'<text x="%.1f" y="%d" font-size="11" fill="#8a7b93" text-anchor="middle">%s</text>',
					(float) ( $left + $i * $slot + $slot / 2 ),
					(int) $base + 18,
					esc_html( date_i18n( 'M j', strtotime( $d['date'] . ' 12:00:00 UTC' ) ) )
				);
			}
		}
		echo '</svg><div class="sw-legend"><span><i style="background:#ffb38a"></i>' . esc_html__( 'Visits', 'session-witness' ) . '</span><span><i style="background:#7b4fc4"></i>' . esc_html__( 'Frustrated visits', 'session-witness' ) . '</span></div></div>';
	}

	private static function revenue( $r ) {
		if ( empty( $r['abandoned'] ) && empty( $r['failed_payments'] ) ) {
			return;
		}
		echo '<div class="sw-card sw-risk"><h2>' . esc_html__( 'Revenue at risk', 'session-witness' ) . '</h2>';
		if ( ! empty( $r['abandoned'] ) ) {
			$a = $r['abandoned'];
			if ( $a['count'] > 0 ) {
				if ( $a['aov'] > 0 && function_exists( 'wc_price' ) ) {
					echo '<div class="big">' . wp_kses_post( wc_price( $a['at_risk'] ) ) . ( $a['more'] ? '+' : '' ) . '</div>';
				}
				echo '<p>' . sprintf(
					/* translators: 1: number of checkouts, 2: "+" when there are more */
					esc_html__( '%1$s%2$s checkouts were abandoned after a frustrating visit, valued at your average order value.', 'session-witness' ),
					'<strong>' . esc_html( number_format_i18n( $a['count'] ) ) . '</strong>',
					$a['more'] ? '+' : ''
				) . ' <a href="' . esc_url( self::link( $a['link'] ) ) . '"' . ( self::external( self::link( $a['link'] ) ) ? ' target="_blank" rel="noopener"' : '' ) . '>' . esc_html__( 'Watch what went wrong ↗', 'session-witness' ) . '</a></p>';
			} else {
				echo '<p>' . esc_html__( 'No checkouts were abandoned after a frustrating visit in this period.', 'session-witness' ) . '</p>';
			}
		}
		if ( ! empty( $r['failed_payments']['count'] ) ) {
			$f = $r['failed_payments'];
			echo '<p>' . sprintf(
				/* translators: %s: number of visits */
				esc_html__( '%s visits had a failed payment.', 'session-witness' ),
				'<strong>' . esc_html( number_format_i18n( $f['count'] ) ) . ( $f['more'] ? '+' : '' ) . '</strong>'
			) . ' <a href="' . esc_url( self::link( $f['link'] ) ) . '"' . ( self::external( self::link( $f['link'] ) ) ? ' target="_blank" rel="noopener"' : '' ) . '>' . esc_html__( 'Watch them ↗', 'session-witness' ) . '</a></p>';
		}
		echo '</div>';
	}

	private static function ai( $r ) {
		echo '<div class="sw-card sw-ai"><h2>' . esc_html__( 'AI summary', 'session-witness' ) . ' <a href="' . esc_url( self::link( $r['ai_url'] ) ) . '"' . ( self::external( self::link( $r['ai_url'] ) ) ? ' target="_blank" rel="noopener"' : '' ) . '>' . esc_html__( 'Full report ↗', 'session-witness' ) . '</a></h2>';
		if ( empty( $r['ai']['report'] ) ) {
			echo '<p class="sw-empty">' . esc_html__( 'No AI report yet. Generate one in Session Witness under AI insights, and its summary appears here.', 'session-witness' ) . '</p></div>';
			return;
		}
		$rep    = $r['ai']['report'];
		$score  = isset( $rep['health']['score'] ) ? (int) $rep['health']['score'] : null;
		$colour = null === $score ? '#f1ecfa' : ( $score >= 75 ? '#e8f8f2' : ( $score >= 50 ? '#fff6dd' : '#ffeef1' ) );
		echo '<p>';
		if ( null !== $score ) {
			echo '<span class="score" style="background:' . esc_attr( $colour ) . '" title="' . esc_attr__( 'Health score out of 100', 'session-witness' ) . '">' . esc_html( $score ) . '</span>';
		}
		echo '<strong>' . esc_html( isset( $rep['headline'] ) ? $rep['headline'] : '' ) . '</strong></p>';
		if ( ! empty( $rep['overview'] ) ) {
			echo '<p>' . esc_html( $rep['overview'] ) . '</p>';
		}
		if ( ! empty( $rep['action_plan'] ) && is_array( $rep['action_plan'] ) ) {
			$plan = $rep['action_plan'];
			usort(
				$plan,
				function ( $a, $b ) {
					return ( isset( $a['priority'] ) ? (int) $a['priority'] : 99 ) - ( isset( $b['priority'] ) ? (int) $b['priority'] : 99 );
				}
			);
			echo '<strong>' . esc_html__( 'What to do first', 'session-witness' ) . '</strong><ol>';
			foreach ( array_slice( $plan, 0, 3 ) as $act ) {
				echo '<li><strong>' . esc_html( isset( $act['title'] ) ? $act['title'] : '' ) . '</strong>';
				if ( ! empty( $act['why'] ) ) {
					echo ' — ' . esc_html( $act['why'] );
				}
				echo '</li>';
			}
			echo '</ol>';
		}
		if ( ! empty( $r['ai']['period_end'] ) ) {
			echo '<p class="sw-empty">' . esc_html(
				sprintf(
					/* translators: %s: date */
					__( 'Report covers visits up to %s.', 'session-witness' ),
					date_i18n( get_option( 'date_format' ), strtotime( $r['ai']['period_end'] ) )
				)
			) . '</p>';
		}
		echo '</div>';
	}

	private static function rows_card( $title, $rows, $kind, $empty ) {
		echo '<div class="sw-card"><h2>' . esc_html( $title ) . '</h2>';
		if ( empty( $rows ) ) {
			echo '<p class="sw-empty">' . esc_html( $empty ) . '</p></div>';
			return;
		}
		echo '<ul class="sw-rows">';
		foreach ( array_slice( $rows, 0, 8 ) as $row ) {
			$label = isset( $row['label'] ) ? (string) $row['label'] : '';
			$meta  = '';
			if ( 'page' === $kind ) {
				$path  = wp_parse_url( $label, PHP_URL_PATH );
				$label = $path ? $path : $label;
			} elseif ( 'signal' === $kind ) {
				$label = ucfirst( str_replace( '_', ' ', $label ) );
				$meta  = ! empty( $row['url'] ) ? (string) wp_parse_url( $row['url'], PHP_URL_PATH ) : '';
			} else {
				$meta = ! empty( $row['url'] ) ? (string) wp_parse_url( $row['url'], PHP_URL_PATH ) : '';
			}
			printf(
				'<li><span class="l" title="%s">%s%s</span><span class="n">%s</span></li>',
				esc_attr( $label ),
				esc_html( mb_substr( $label, 0, 90 ) ),
				$meta ? ' <span class="m">' . esc_html( $meta ) . '</span>' : '',
				esc_html(
					sprintf(
						/* translators: %s: number of visits */
						_n( '%s visit', '%s visits', (int) $row['sessions'], 'session-witness' ),
						number_format_i18n( (int) $row['sessions'] )
					)
				)
			);
		}
		echo '</ul></div>';
	}

	private static function cases( $cases, $endpoint ) {
		echo '<div class="sw-card"><h2>' . esc_html__( 'Open cases', 'session-witness' ) . ' <a href="' . esc_url( self::link( $endpoint . '/cases' ) ) . '"' . ( self::external( self::link( $endpoint . '/cases' ) ) ? ' target="_blank" rel="noopener"' : '' ) . '>' . esc_html__( 'All cases ↗', 'session-witness' ) . '</a></h2>';
		if ( empty( $cases ) ) {
			echo '<p class="sw-empty">' . esc_html__( 'No open cases. Problems that keep happening are grouped into cases in Session Witness.', 'session-witness' ) . '</p></div>';
			return;
		}
		$colours = array(
			'critical' => '#ffdfe5',
			'high'     => '#ffe8dc',
			'medium'   => '#fff3cf',
			'low'      => '#e8f8f2',
		);
		echo '<ul class="sw-rows">';
		foreach ( array_slice( $cases, 0, 8 ) as $c ) {
			$sev = isset( $c['severity'] ) ? strtolower( (string) $c['severity'] ) : '';
			printf(
				'<li><span class="l"><a href="%s"%s>%s</a></span><span class="n">%s <span class="pill" style="background:%s">%s</span></span></li>',
				esc_url( self::link( isset( $c['url'] ) ? $c['url'] : $endpoint . '/cases' ) ),
				( self::external( self::link( isset( $c['url'] ) ? $c['url'] : $endpoint . '/cases' ) ) ? ' target="_blank" rel="noopener"' : '' ), // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- fixed attribute text.
				esc_html( isset( $c['title'] ) ? $c['title'] : '' ),
				esc_html(
					sprintf(
						/* translators: %s: number of people */
						_n( '%s person', '%s people', (int) ( isset( $c['impacted_users'] ) ? $c['impacted_users'] : 0 ), 'session-witness' ),
						number_format_i18n( (int) ( isset( $c['impacted_users'] ) ? $c['impacted_users'] : 0 ) )
					)
				),
				esc_attr( isset( $colours[ $sev ] ) ? $colours[ $sev ] : '#f1ecfa' ),
				esc_html( ucfirst( $sev ) )
			);
		}
		echo '</ul></div>';
	}

	private static function visits( $visits, $link ) {
		echo '<div class="sw-card" style="margin-top:16px"><h2>' . esc_html__( 'Most frustrating visits', 'session-witness' ) . ' <a href="' . esc_url( self::link( $link ) ) . '"' . ( self::external( self::link( $link ) ) ? ' target="_blank" rel="noopener"' : '' ) . '>' . esc_html__( 'See all ↗', 'session-witness' ) . '</a></h2>';
		if ( empty( $visits ) ) {
			echo '<p class="sw-empty">' . esc_html__( 'No frustrated visits in this period.', 'session-witness' ) . '</p></div>';
			return;
		}
		echo '<div style="overflow-x:auto"><table class="sw-visits"><thead><tr><th>' . esc_html__( 'When', 'session-witness' ) . '</th><th>' . esc_html__( 'Visitor', 'session-witness' ) . '</th><th>' . esc_html__( 'Device', 'session-witness' ) . '</th><th>' . esc_html__( 'Pages', 'session-witness' ) . '</th><th>' . esc_html__( 'Length', 'session-witness' ) . '</th><th>' . esc_html__( 'Frustration', 'session-witness' ) . '</th><th></th></tr></thead><tbody>';
		foreach ( $visits as $v ) {
			$score  = (int) $v['frustration_score'];
			$dur    = (int) $v['duration_seconds'];
			$device = trim( implode( ' · ', array_filter( array( isset( $v['device_type'] ) ? ucfirst( $v['device_type'] ) : '', isset( $v['browser'] ) ? $v['browser'] : '', isset( $v['country'] ) ? $v['country'] : '' ) ) ) );
			$user   = isset( $v['user'] ) ? (string) $v['user'] : '';
			if ( 0 === strpos( $user, 'wp-' ) ) {
				$wp_user = get_user_by( 'id', (int) substr( $user, 3 ) );
				$user    = $wp_user ? $wp_user->display_name : $user;
			} elseif ( strlen( $user ) > 14 ) {
				$user = __( 'Anonymous', 'session-witness' );
			}
			printf(
				'<tr><td>%s</td><td>%s</td><td>%s</td><td>%s</td><td>%s</td><td><span class="pill" style="background:%s">%s</span>%s</td><td><a class="button button-small" href="%s"%s>%s</a></td></tr>',
				esc_html( human_time_diff( strtotime( $v['start_time'] ) ) . ' ' . __( 'ago', 'session-witness' ) ),
				esc_html( $user ),
				esc_html( $device ),
				esc_html( number_format_i18n( (int) $v['page_views'] ) ),
				esc_html( sprintf( '%d:%02d', intdiv( $dur, 60 ), $dur % 60 ) ),
				esc_attr( $score >= 75 ? '#ffdfe5' : '#fff3cf' ),
				esc_html( $score ),
				(int) $v['error_count'] > 0 ? ' <span class="pill" style="background:#ffeef1">' . esc_html(
					sprintf(
						/* translators: %s: number of errors */
						_n( '%s error', '%s errors', (int) $v['error_count'], 'session-witness' ),
						number_format_i18n( (int) $v['error_count'] )
					)
				) . '</span>' : '',
				esc_url( self::link( $v['replay_url'] ) ),
				( self::external( self::link( $v['replay_url'] ) ) ? ' target="_blank" rel="noopener"' : '' ), // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- fixed attribute text.
				esc_html__( 'Watch', 'session-witness' )
			);
		}
		echo '</tbody></table></div></div>';
	}
}
