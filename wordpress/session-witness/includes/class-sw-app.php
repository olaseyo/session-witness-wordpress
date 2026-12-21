<?php
/**
 * Session Witness inside WordPress: the onboarding screen (create an account
 * or sign in), and the full Session Witness app (recordings, heatmaps,
 * funnels, cases, AI insights, surveys, settings), shipped with the plugin
 * in assets/app and talking to the Session Witness API through Session_Witness_Proxy.
 *
 * @package SessionWitness
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Session_Witness_App {

	/** Admin pages that open the app, by page slug: menu title and path. */
	public static function pages() {
		return array(
			Session_Witness_Admin::APP                   => array( __( 'Dashboard', 'session-witness' ), '/' ),
			Session_Witness_Admin::APP . '-recordings'   => array( __( 'Recordings', 'session-witness' ), '/sessions' ),
			Session_Witness_Admin::APP . '-heatmaps'     => array( __( 'Heatmaps & funnels', 'session-witness' ), '/analytics' ),
			Session_Witness_Admin::APP . '-cases'        => array( __( 'Cases', 'session-witness' ), '/cases' ),
			Session_Witness_Admin::APP . '-insights'     => array( __( 'AI insights', 'session-witness' ), '/insights' ),
			Session_Witness_Admin::APP . '-surveys'      => array( __( 'Surveys', 'session-witness' ), '/surveys' ),
			Session_Witness_Admin::APP . '-app-settings' => array( __( 'Project settings', 'session-witness' ), '/settings' ),
		);
	}

	public static function init() {
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'enqueue' ) );
	}

	/** The open admin page's slug, when it is one of the app's. */
	private static function current_page() {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only navigation.
		$page = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : '';
		return isset( self::pages()[ $page ] ) ? $page : '';
	}

	/** The app page to open first: ?sw_path= (a deep link) or the menu item's. */
	private static function start_path( $page ) {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only navigation.
		$path = isset( $_GET['sw_path'] ) ? sanitize_text_field( wp_unslash( $_GET['sw_path'] ) ) : '';
		if ( '' === $path || 0 !== strpos( $path, '/' ) || 0 === strpos( $path, '//' ) ) {
			$path = self::pages()[ $page ][1];
		}
		$project = (string) Session_Witness_Options::value( 'insights_project' );
		if ( '' !== $project && false === strpos( $path, 'project=' ) ) {
			$path .= ( false === strpos( $path, '?' ) ? '?' : '&' ) . 'project=' . rawurlencode( $project );
		}
		return $path;
	}

	/** Loads the app on its admin pages. */
	public static function enqueue() {
		$page = self::current_page();
		if ( '' === $page || ! Session_Witness_Connect::connected() || ! current_user_can( Session_Witness_Admin::app_capability() ) ) {
			return;
		}
		$ver = SESSION_WITNESS_VERSION . '-' . (string) @filemtime( SESSION_WITNESS_DIR . 'assets/app/app.js' ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged -- missing file just means no version suffix.
		wp_enqueue_style( 'session-witness-app', SESSION_WITNESS_URL . 'assets/app/app.css', array(), $ver );
		wp_enqueue_script( 'session-witness-app', SESSION_WITNESS_URL . 'assets/app/app.js', array( 'react', 'react-dom', 'react-jsx-runtime' ), $ver, true );
		$config = array(
			'apiBase'   => Session_Witness_Proxy::base(),
			'nonce'     => wp_create_nonce( 'wp_rest' ),
			'swUrl'     => Session_Witness_Options::endpoint(),
			'projectId' => (string) Session_Witness_Options::value( 'insights_project' ),
		);
		$route  = self::start_path( $page );
		wp_add_inline_script(
			'session-witness-app',
			'window.SessionWitnessWP = ' . Session_Witness_Tracker::js( $config ) . ';'
			// Each menu item opens its page, unless the address already names one.
			. 'if (!location.hash || location.hash === "#" || location.hash === "#/") { history.replaceState(null, "", "#" + ' . Session_Witness_Tracker::js( $route ) . '); }',
			'before'
		);
	}

	/** Renders whichever app page is open. */
	public static function render() {
		if ( ! current_user_can( Session_Witness_Admin::app_capability() ) ) {
			return;
		}
		if ( ! Session_Witness_Connect::connected() ) {
			self::onboarding();
			return;
		}
		echo '<div class="sw-app">';
		self::app_styles();
		self::notice();
		if ( ! file_exists( SESSION_WITNESS_DIR . 'assets/app/app.js' ) ) {
			echo '<div class="sw-app-error"><h2>' . esc_html__( 'Session Witness is incomplete', 'session-witness' ) . '</h2><p>' . esc_html__( 'The app files are missing from the plugin. Reinstall Session Witness.', 'session-witness' ) . '</p></div></div>';
			return;
		}
		echo '<div id="sw-app"><noscript>' . esc_html__( 'Session Witness needs JavaScript.', 'session-witness' ) . '</noscript></div></div>';
	}

	private static function app_styles() {
		?>
		<style>
			#wpbody-content{padding-bottom:0}
			#wpfooter{display:none}
			.sw-app{margin:0 0 0 -20px}
			.sw-app .notice{margin:10px 20px}
			.sw-app-error{max-width:560px;margin:60px auto;background:#fff;border:1px solid #e6e0ea;border-radius:14px;padding:24px 28px;text-align:center}
			@media screen and (max-width:782px){.sw-app{margin-left:-10px}}
		</style>
		<?php
	}

	/** One-off message after a form posts back. */
	private static function notice() {
		$key = 'session_witness_notice_' . get_current_user_id();
		$n   = get_transient( $key );
		if ( ! is_array( $n ) ) {
			return;
		}
		delete_transient( $key );
		printf(
			'<div class="notice notice-%s is-dismissible"><p>%s</p></div>',
			'success' === $n['type'] ? 'success' : 'error',
			esc_html( $n['text'] )
		);
	}

	/** Create an account, sign in, or wait for the email to be confirmed. */
	private static function onboarding() {
		$user  = wp_get_current_user();
		$claim = Session_Witness_Connect::claim();
		$site  = wp_parse_url( home_url(), PHP_URL_HOST );
		$base  = Session_Witness_Options::endpoint();
		?>
		<div class="wrap sw-onboard">
			<style>
				.sw-onboard{max-width:1040px}
				.sw-onboard .hero{background:#1a0f1f;color:#fff;border-radius:18px;padding:30px 34px 34px;margin:16px 0 22px;position:relative;overflow:hidden}
				.sw-onboard .hero h1{color:#fff;font-weight:300;font-size:30px;line-height:1.2;margin:0 0 8px;padding:0}
				.sw-onboard .hero p{color:#cbbfd3;font-size:15px;margin:0;max-width:680px}
				.sw-onboard .hero ul{display:flex;flex-wrap:wrap;gap:8px 22px;margin:18px 0 0;padding:0;list-style:none;color:#e9e2ee}
				.sw-onboard .hero li:before{content:"✓";color:#7fd8be;margin-right:7px;font-weight:700}
				.sw-onboard .band{position:absolute;left:0;right:0;bottom:0;height:6px;background:linear-gradient(90deg,#ff8fa3 0 20%,#ffb38a 20% 40%,#ffd36e 40% 60%,#7fd8be 60% 80%,#b9a3e3 80%)}
				.sw-onboard .cols{display:grid;grid-template-columns:1.25fr 1fr;gap:20px}
				@media (max-width:900px){.sw-onboard .cols{grid-template-columns:1fr}}
				.sw-onboard .card{background:#fff;border:1px solid #e6e0ea;border-radius:16px;padding:22px 26px}
				.sw-onboard .card h2{margin:0 0 4px;font-size:18px}
				.sw-onboard .card .sub{color:#6e5d78;margin:0 0 16px}
				.sw-onboard label{display:block;font-weight:600;margin:12px 0 4px}
				.sw-onboard input[type=text],.sw-onboard input[type=email],.sw-onboard input[type=password]{width:100%;max-width:none;padding:6px 10px}
				.sw-onboard .terms{font-weight:400;display:flex;gap:8px;align-items:flex-start;margin-top:14px}
				.sw-onboard .terms input{margin-top:3px}
				.sw-onboard .go{margin-top:16px}
				.sw-onboard .muted{color:#8a7b93;font-size:12px}
				.sw-onboard .wait{max-width:620px;margin:30px auto;text-align:center}
				.sw-onboard .spin{width:34px;height:34px;border:3px solid #e6e0ea;border-top-color:#7b4fc4;border-radius:50%;animation:swspin .9s linear infinite;margin:6px auto 16px}
				@keyframes swspin{to{transform:rotate(360deg)}}
			</style>
			<?php self::notice(); ?>

			<?php if ( $claim ) : ?>
				<div class="card wait">
					<div class="spin" aria-hidden="true"></div>
					<h2><?php esc_html_e( 'Check your inbox', 'session-witness' ); ?></h2>
					<p>
						<?php
						printf(
							/* translators: %s: email address */
							esc_html__( 'We sent a confirmation link to %s. Open it, and this page finishes setting up by itself: your project key is created and recording starts.', 'session-witness' ),
							'<strong>' . esc_html( $claim['email'] ) . '</strong>'
						);
						?>
					</p>
					<p id="sw-wait-msg" class="muted" role="status"><?php esc_html_e( 'Waiting for confirmation…', 'session-witness' ); ?></p>
					<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:inline">
						<?php wp_nonce_field( 'session_witness_resend' ); ?>
						<input type="hidden" name="action" value="session_witness_resend" />
						<button class="button"><?php esc_html_e( 'Send the email again', 'session-witness' ); ?></button>
					</form>
					<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="display:inline">
						<?php wp_nonce_field( 'session_witness_cancel_signup' ); ?>
						<input type="hidden" name="action" value="session_witness_cancel_signup" />
						<button class="button-link"><?php esc_html_e( 'Start over', 'session-witness' ); ?></button>
					</form>
				</div>
				<script>
				( function () {
					var msg = document.getElementById( 'sw-wait-msg' );
					var body = new URLSearchParams( { action: 'session_witness_claim', nonce: <?php echo Session_Witness_Tracker::js( wp_create_nonce( 'session_witness_claim' ) ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- JSON. ?> } );
					var tries = 0;
					function poll() {
						tries++;
						fetch( <?php echo Session_Witness_Tracker::js( admin_url( 'admin-ajax.php' ) ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- JSON. ?>, { method: 'POST', credentials: 'same-origin', body: body } )
							.then( function ( r ) { return r.json(); } )
							.then( function ( r ) {
								if ( r.success && r.data.status === 'connected' ) {
									msg.textContent = <?php echo Session_Witness_Tracker::js( __( 'Confirmed. Opening Session Witness…', 'session-witness' ) ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- JSON. ?>;
									window.location.reload();
									return;
								}
								if ( ! r.success ) {
									msg.textContent = r.data && r.data.message ? r.data.message : '';
									return;
								}
								setTimeout( poll, tries < 60 ? 4000 : 15000 );
							} )
							.catch( function () { setTimeout( poll, 10000 ); } );
					}
					setTimeout( poll, 3000 );
				} )();
				</script>
			<?php else : ?>
				<div class="hero">
					<h1><?php esc_html_e( 'See what your visitors see', 'session-witness' ); ?></h1>
					<p>
						<?php
						printf(
							/* translators: %s: site domain */
							esc_html__( 'Create a free Session Witness account and %s starts recording right away. Watch visits, find where people get stuck and what it costs you, all here in WordPress.', 'session-witness' ),
							'<strong style="color:#fff">' . esc_html( $site ) . '</strong>'
						);
						?>
					</p>
					<ul>
						<li><?php esc_html_e( 'Session replays', 'session-witness' ); ?></li>
						<li><?php esc_html_e( 'Heatmaps & funnels', 'session-witness' ); ?></li>
						<li><?php esc_html_e( 'Revenue at risk for WooCommerce', 'session-witness' ); ?></li>
						<li><?php esc_html_e( 'AI summaries', 'session-witness' ); ?></li>
						<li><?php esc_html_e( 'Free for 100 recorded visits a month', 'session-witness' ); ?></li>
					</ul>
					<div class="band"></div>
				</div>

				<div class="cols">
					<div class="card">
						<h2><?php esc_html_e( 'Create your free account', 'session-witness' ); ?></h2>
						<p class="sub"><?php esc_html_e( 'No card needed. We’ll email you a link to confirm your address.', 'session-witness' ); ?></p>
						<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
							<?php wp_nonce_field( 'session_witness_signup' ); ?>
							<input type="hidden" name="action" value="session_witness_signup" />
							<label for="sw-name"><?php esc_html_e( 'Your name', 'session-witness' ); ?></label>
							<input id="sw-name" type="text" name="sw_name" required autocomplete="name" value="<?php echo esc_attr( $user->display_name ); ?>" />
							<label for="sw-email"><?php esc_html_e( 'Email', 'session-witness' ); ?></label>
							<input id="sw-email" type="email" name="sw_email" required autocomplete="email" value="<?php echo esc_attr( $user->user_email ); ?>" />
							<label for="sw-pass"><?php esc_html_e( 'Choose a password', 'session-witness' ); ?></label>
							<input id="sw-pass" type="password" name="sw_password" required minlength="8" autocomplete="new-password" />
							<label for="sw-org"><?php esc_html_e( 'Business name', 'session-witness' ); ?> <span class="muted"><?php esc_html_e( '(optional)', 'session-witness' ); ?></span></label>
							<input id="sw-org" type="text" name="sw_org" autocomplete="organization" value="<?php echo esc_attr( wp_specialchars_decode( get_bloginfo( 'name' ), ENT_QUOTES ) ); ?>" />
							<label class="terms"><input type="checkbox" name="sw_terms" value="1" required />
								<span>
								<?php
								printf(
									/* translators: 1: terms link, 2: privacy policy link */
									esc_html__( 'I agree to the Session Witness %1$s and %2$s.', 'session-witness' ),
									'<a href="' . esc_url( $base . '/terms' ) . '" target="_blank" rel="noopener">' . esc_html__( 'terms', 'session-witness' ) . '</a>',
									'<a href="' . esc_url( $base . '/privacy' ) . '" target="_blank" rel="noopener">' . esc_html__( 'privacy policy', 'session-witness' ) . '</a>'
								);
								?>
								</span>
							</label>
							<p class="go"><button class="button button-primary button-hero"><?php esc_html_e( 'Create account and start recording', 'session-witness' ); ?></button></p>
							<p class="muted"><?php esc_html_e( 'Your name, email and password are sent to Session Witness to create the account. The password isn’t stored in WordPress.', 'session-witness' ); ?></p>
						</form>
					</div>

					<div class="card">
						<h2><?php esc_html_e( 'Already have an account?', 'session-witness' ); ?></h2>
						<p class="sub">
							<?php
							printf(
								/* translators: %s: site domain */
								esc_html__( 'Sign in to connect %s. We use your project for this domain, or create one.', 'session-witness' ),
								esc_html( $site )
							);
							?>
						</p>
						<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
							<?php wp_nonce_field( 'session_witness_signin' ); ?>
							<input type="hidden" name="action" value="session_witness_signin" />
							<label for="sw-in-email"><?php esc_html_e( 'Email', 'session-witness' ); ?></label>
							<input id="sw-in-email" type="email" name="sw_email" required autocomplete="username" />
							<label for="sw-in-pass"><?php esc_html_e( 'Password', 'session-witness' ); ?></label>
							<input id="sw-in-pass" type="password" name="sw_password" required autocomplete="current-password" />
							<p class="go"><button class="button button-primary"><?php esc_html_e( 'Sign in and connect', 'session-witness' ); ?></button></p>
						</form>
						<p class="muted">
							<?php esc_html_e( 'Your organisation uses single sign-on, or you prefer to paste a key?', 'session-witness' ); ?>
							<a href="<?php echo esc_url( Session_Witness_Admin::settings_url() ); ?>"><?php esc_html_e( 'Enter a project key manually', 'session-witness' ); ?></a>
						</p>
					</div>
				</div>
			<?php endif; ?>
		</div>
		<?php
	}
}
