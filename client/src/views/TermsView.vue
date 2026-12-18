<script setup lang="ts">
import { RouterLink } from "vue-router";

defineProps({
  windowHeight: String,
});

const LAST_UPDATED = "December 18, 2026";
const ISSUES_URL = "https://github.com/devanhurst/hackbox/issues";
</script>

<template>
  <div class="terms-wrapper">
    <nav class="terms-nav--wrapper">
      <div class="terms-nav">
        <RouterLink to="/" class="terms-nav--back" aria-label="Back to the lobby">‹</RouterLink>
        <RouterLink to="/" class="terms-nav--center">hackbox</RouterLink>
        <div class="terms-nav--right"></div>
      </div>
    </nav>
    <section class="terms-main--wrapper">
      <article class="terms-main">
        <h1>Terms of Service</h1>
        <p class="terms-updated">Last updated: {{ LAST_UPDATED }}</p>

        <p>
          These Terms of Service ("Terms") govern your use of Hackbox, including the player site at
          hackbox.ca, its documentation, its developer tools and SDKs, and the services that connect
          players to games (together, the "Service"). By clicking Play, joining a room or otherwise
          using the Service, you agree to these Terms. If you don't agree, please don't use the
          Service.
        </p>

        <h2>1. What Hackbox is</h2>
        <p>
          Hackbox lets a game running on one screen (the "host") send controls to players' phones
          and receive their input in real time. Most games played through Hackbox are made and run
          by independent developers and streamers ("Hosts"), not by us. Each Host is responsible for
          their own game, its content and how they use what players send them.
        </p>

        <h2>2. Who can use the Service</h2>
        <p>
          You must be at least 13 years old, or the minimum age required in your country to use an
          online service without parental consent, whichever is higher. If you are under 18, a
          parent or guardian should review these Terms with you. You may only use the Service where
          doing so is lawful.
        </p>

        <h2>3. No accounts</h2>
        <p>
          Hackbox doesn't have user accounts. To play, you enter a room code and a display name.
          Your browser stores a random player identifier, your last room code and your name so you
          can rejoin a game after a disconnect. Clearing your browser's site data removes them.
        </p>

        <h2>4. Twitch login</h2>
        <p>
          Some Hosts require players to log in with Twitch, for example so a streamer can see who in
          their audience is playing. When you log in with Twitch, we use Twitch's sign-in to confirm
          your identity and receive your public Twitch profile information: your Twitch user ID,
          display name and profile picture. We do not receive your Twitch password or email address.
        </p>
        <p>
          That public profile information is shared with the Host of any room you join while logged
          in, and may be shown on the Host's screen or stream. Your use of Twitch is governed by
          Twitch's own terms and privacy policy. You can log out of Twitch on the Hackbox lobby at
          any time, and you can revoke Hackbox's access from your Twitch account's connection
          settings.
        </p>

        <h2>5. What we collect and how long we keep it</h2>
        <p>To run games and troubleshoot problems, we record:</p>
        <ul>
          <li>
            <strong>Room activity (kept for 90 days):</strong> for each player who joins a room,
            their player identifier, display name, the time they joined and, if they logged in with
            Twitch, their public Twitch profile information; and the gameplay messages in the room,
            meaning the screens a Host sends to players and the inputs players send back (button
            presses, text answers and the like). We keep these for up to 90 days to help us diagnose
            bugs and abuse, then delete them automatically.
          </li>
          <li>
            <strong>Room summaries (kept indefinitely):</strong> that a room existed, its room code,
            when it was created and ended, an identifier for the game that hosted it, and totals
            such as how many players joined, how many were online at once and how many messages were
            sent. Summaries don't include player names, player identifiers, Twitch information or
            what anyone sent.
          </li>
          <li>
            <strong>Technical data:</strong> our hosting provider, Cloudflare, processes standard
            network information such as IP addresses to deliver and protect the Service.
          </li>
        </ul>
        <p>
          We don't sell this information or use it for advertising. We access it only to operate,
          secure and troubleshoot the Service. Remember that the Host of a game sees what you send
          in their room and may record it themselves; we don't control what Hosts do with it.
        </p>

        <h2>6. Your content</h2>
        <p>
          Anything you submit in a game, such as your display name, answers and drawings ("Your
          Content"), remains yours. You give us and the Host of the room a non-exclusive, worldwide,
          royalty-free license to transmit, display and store Your Content as needed to run the
          game, including showing it on the Host's screen or live stream. You are responsible for
          Your Content and must have the right to share it.
        </p>

        <h2>7. Rules of conduct</h2>
        <p>When using the Service, you agree not to:</p>
        <ul>
          <li>harass, threaten, bully or demean other players, Hosts or audiences;</li>
          <li>
            submit content that is illegal, hateful, sexually explicit involving minors, or that
            infringes someone else's rights;
          </li>
          <li>impersonate another person or misrepresent your Twitch identity;</li>
          <li>
            use bots, scripts or automation to flood rooms, or otherwise interfere with or disrupt
            games, the Service or its infrastructure;
          </li>
          <li>
            attempt to access rooms, data or systems you aren't authorized to access, or probe, scan
            or test the Service's vulnerabilities without permission.
          </li>
        </ul>
        <p>
          We may remove content, close rooms or block access to the Service for anyone who breaks
          these rules, without notice.
        </p>

        <h2>8. Hosts and developers</h2>
        <p>
          If you build or run a game on Hackbox, you're also responsible for: following these Terms
          and all applicable laws, including privacy laws, in how you collect and use player data;
          not requiring players to share more than your game needs; and moderating your game and
          stream. We may limit or revoke access for games that abuse the Service or its players.
        </p>

        <h2>9. Third-party games and services</h2>
        <p>
          Games, links and promotions shown through Hackbox may be provided by third parties. We
          don't endorse and aren't responsible for third-party games, websites or services, and you
          use them at your own risk and under their own terms.
        </p>

        <h2>10. Intellectual property</h2>
        <p>
          The Hackbox name and logo belong to us. The Hackbox source code is published under its own
          open-source license, which governs your use of that code. Games played through Hackbox
          belong to their respective creators.
        </p>

        <h2>11. Disclaimer of warranties</h2>
        <p class="terms-caps">
          The Service is provided "as is" and "as available", free of charge and without warranties
          of any kind, express or implied, including warranties of merchantability, fitness for a
          particular purpose and non-infringement. We don't guarantee that the Service will be
          uninterrupted, secure or error-free, or that rooms, game progress or data will be
          preserved. Points, scores and prizes awarded in games have no monetary value unless a Host
          separately and expressly promises otherwise, in which case the Host alone is responsible
          for that promise.
        </p>

        <h2>12. Limitation of liability</h2>
        <p class="terms-caps">
          To the maximum extent permitted by law, we will not be liable for any indirect,
          incidental, special, consequential or punitive damages, or for any loss of data, profits
          or goodwill, arising out of or related to your use of the Service, the conduct or content
          of Hosts, players or other third parties, or any unauthorized access to the Service.
          Because the Service is free, our total liability for any claim relating to it is limited
          to CAD $50.
        </p>

        <h2>13. Indemnification</h2>
        <p>
          You agree to indemnify and hold us harmless from claims, damages and expenses, including
          reasonable legal fees, arising from your breach of these Terms, Your Content or your
          misuse of the Service.
        </p>

        <h2>14. Termination</h2>
        <p>
          You can stop using the Service at any time. We may suspend or end the Service, or your
          access to it, at any time and for any reason. Sections 6 and 10 to 16 survive termination.
        </p>

        <h2>15. Changes to these Terms</h2>
        <p>
          We may update these Terms from time to time. When we do, we'll change the "Last updated"
          date above. Continuing to use the Service after a change means you accept the updated
          Terms.
        </p>

        <h2>16. General</h2>
        <p>
          These Terms are the entire agreement between you and us about the Service. If any part is
          found unenforceable, the rest stays in effect. Our failure to enforce a provision isn't a
          waiver of it. You may not transfer these Terms; we may transfer them in connection with a
          transfer of the Service.
        </p>

        <h2>17. Contact</h2>
        <p>
          Questions about these Terms or your data? Open an issue on
          <a :href="ISSUES_URL" target="_blank" rel="noopener">GitHub</a>.
        </p>

        <RouterLink to="/" class="terms-back">Back to the lobby</RouterLink>
      </article>
    </section>
  </div>
</template>

<style scoped>
@import url("https://fonts.googleapis.com/css2?family=Fredoka+One&family=Nunito:wght@400;600;800&display=swap");

.terms-wrapper {
  display: flex;
  flex-direction: column;
  background-color: #1b0f33;
  color: #e4dcf2;
  font-family: "Nunito", "Helvetica", "sans-serif";
  height: v-bind("windowHeight");
  /* body disables selection for the game UI; legal text should be copyable. */
  user-select: text;
  -webkit-user-select: text;
}

.terms-nav--wrapper {
  flex-shrink: 0;
  display: flex;
  justify-content: center;
  min-height: 50px;
  max-height: 50px;
  background: #7c2fec;
}

.terms-nav {
  display: flex;
  align-items: center;
  width: 100%;
  min-width: 300px;
  max-width: 350px;
  font-size: 28px;
}

.terms-nav a {
  color: white;
  text-decoration: none;
}

.terms-nav--back,
.terms-nav--right {
  flex: 1;
}

.terms-nav--back {
  font-size: 36px;
  line-height: 1;
}

.terms-nav--center {
  font-family: "Fredoka One", "Helvetica", "sans-serif";
}

.terms-main--wrapper {
  flex: 1;
  min-height: 0;
  display: flex;
  justify-content: center;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.terms-main {
  width: 100%;
  max-width: 680px;
  padding: 20px 24px 48px;
  box-sizing: border-box;
  font-size: 15px;
  line-height: 1.6;
}

h1,
h2 {
  font-family: "Fredoka One", "Helvetica", "sans-serif";
  font-weight: normal;
  color: #ffffff;
}

h1 {
  font-size: 28px;
  margin-bottom: 4px;
}

h2 {
  font-size: 19px;
  margin-top: 28px;
  margin-bottom: 4px;
}

.terms-updated {
  margin-top: 0;
  color: #a99cc4;
  font-size: 13px;
}

.terms-caps {
  text-transform: uppercase;
  font-size: 13px;
}

ul {
  padding-left: 20px;
}

li {
  margin-block: 6px;
}

a {
  color: #ffd23f;
}

.terms-back {
  display: inline-block;
  margin-top: 32px;
}
</style>
